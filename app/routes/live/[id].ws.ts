import { defineRoom } from "void/ws";
import { applyHostAction } from "../../host-actions";
import {
  clientMessage,
  type Library,
  type Room,
  type ServerMessage,
  serverMessage,
  type StopReason,
} from "../../messages";
import { presence, type Peer, retention } from "../../presence";
import { roomId } from "../../shared";

function publicRoom(data: Room) {
  const p = data.poll;
  return p && !p.visible ? { ...data, poll: { ...p, counts: [] } } : data;
}
type Connection = {
  id: string;
  state: unknown;
  send: (event: ServerMessage) => Promise<void>;
  close: (code?: number, reason?: string) => void;
};
// One host tab closing must not fail the event for everyone else.
async function deliver(connection: Connection, event: ServerMessage) {
  try {
    await connection.send(event);
  } catch {
    // The peer is already closing.
  }
}
async function dismiss(connection: Connection, reason: StopReason) {
  try {
    await connection.send({ type: "stopped", data: reason });
    connection.close(4001, reason);
  } catch {
    // The peer is already closing.
  }
}
async function notify(connections: Iterable<Connection>) {
  const peers = Array.from(connections);
  const data = presence(peers.map((c) => c.state));
  await Promise.all(
    peers
      .filter((c) => c.state === "admin")
      .map((c) => deliver(c, { type: "presence", data })),
  );
}
async function publish(
  room: {
    broadcast(event: ServerMessage, excludeIds?: string[]): Promise<void>;
    getConnections(): Iterable<Connection>;
  },
  data: Room,
  ended: boolean,
) {
  const hosts = Array.from(room.getConnections()).filter(
    (c) => c.state === "admin",
  );
  await Promise.all([
    ended
      ? null
      : room.broadcast(
          { type: "room", data: publicRoom(data) },
          hosts.map((c) => c.id),
        ),
    ...hosts.map((c) => deliver(c, { type: "room", data: { ...data, ended } })),
  ]);
}
declare const WebSocketPair: new () => [WebSocket, WebSocket];
// Closing a socket the room has accepted is lost before the 101 is sent, so
// answer with a separate one. It carries the reason, which a 4xx could not.
function refuse(reason: StopReason) {
  const [client, server] = Object.values(new WebSocketPair());
  (server as WebSocket & { accept(): void }).accept();
  server.send(JSON.stringify({ type: "stopped", data: reason }));
  server.close(4001, reason);
  return new Response(null, {
    status: 101,
    webSocket: client,
  } as ResponseInit);
}
export default defineRoom({
  async onClose({ connection, room, storage }) {
    const rest = Array.from(room.getConnections()).filter(
      (c) => c.id !== connection.id,
    );
    if (!rest.length && (await storage.get("room"))) {
      const now = Date.now();
      await storage.put("last", now);
      await storage.setAlarm(now + retention);
    }
    if (
      (connection.state as Peer | null)?.guest &&
      !(await storage.get("ended"))
    )
      await notify(rest);
  },
  messages: {
    client: clientMessage,
    server: serverMessage,
  },
  // "stopped" is set by the operator in worker.ts, "ended" by the host here.
  async onBeforeConnect({ storage, request }) {
    if (await storage.get("stopped")) return refuse("operator");
    // A host may wait for its key to be checked. It gets no data until then.
    if (
      (await storage.get("ended")) &&
      !new URL(request.url).searchParams.has("host")
    )
      return refuse("ended");
  },
  async onConnect({ connection, storage }) {
    if (await storage.get("ended")) return;
    const data = await storage.get<Room>("room");
    await connection.send({
      type: "room",
      data: data ? publicRoom(data) : null,
    });
  },
  async onMessage({ connection, room, storage, params }, e) {
    if (e.type === "admin" && (await roomId(e.key)) !== params.id) return;
    if (e.type === "admin") connection.setState("admin");
    if (await storage.get("stopped")) return;
    const ended = !!(await storage.get("ended"));
    if (ended && (e.type !== "admin" || !["init", "resume"].includes(e.action)))
      return;
    const data = await storage.get<Room>("room");
    if (e.type === "admin") {
      if (!data && e.action !== "init") return;
      const seminar = {
        room: data ?? { url: "", qr: false, reactions: true },
        library: (await storage.get<Library>("library")) ?? {
          queue: [],
          history: [],
        },
        ended,
      };
      if (!applyHostAction(seminar, e)) return;
      const drafting = ["save", "remove", "import"].includes(e.action);
      const changed = drafting || e.action === "start";
      await storage.put({
        room: seminar.room,
        last: Date.now(),
        ended: seminar.ended,
        ...(changed ? { library: seminar.library } : {}),
      });
      const library = { type: "library", data: seminar.library } as const;
      const connections = Array.from(room.getConnections());
      if (e.action === "init") await deliver(connection, library);
      if (changed)
        await Promise.all(
          connections
            .filter((c) => c.state === "admin")
            .map((c) => deliver(c, library)),
        );
      if (drafting) return;
      if (e.action === "end")
        await Promise.all(
          connections
            .filter((c) => c.state !== "admin")
            .map((c) => dismiss(c, "ended")),
        );
      if (e.action === "init" || e.action === "resume")
        await notify(connections);
      return publish(room, seminar.room, seminar.ended);
    }
    if (!data) return;
    if (e.type === "join") {
      if (connection.state === "admin") return;
      connection.setState({
        guest: e.user,
        last: (connection.state as Peer | null)?.last,
      });
      return notify(room.getConnections());
    }
    const poll = data.poll;
    if (e.type === "react") {
      const now = Date.now();
      if (
        !data.reactions ||
        now - ((connection.state as Peer | null)?.last ?? 0) < 350
      )
        return;
      if (connection.state === "admin") return;
      connection.setState({
        guest: (connection.state as Peer | null)?.guest,
        last: now,
      });
      // Only projections draw reactions.
      return room.broadcast(
        { type: "react", data: e.emoji },
        Array.from(room.getConnections())
          .filter((c) => c.state === "admin" || (c.state as Peer | null)?.guest)
          .map((c) => c.id),
      );
    }
    if (
      !poll?.open ||
      e.poll !== poll.id ||
      e.index < 0 ||
      e.index >= poll.options.length
    )
      return;
    const key = "vote:" + poll.id + ":" + e.user;
    const previous = await storage.get<number>(key);
    const accept = (index: number) =>
      connection.send({ type: "accepted", data: { id: poll.id, index } });
    if (previous !== undefined) return accept(previous);
    poll.counts[e.index]++;
    await storage.put({ last: Date.now(), room: data, [key]: e.index });
    await accept(e.index);
    await publish(room, data, ended);
  },
});
