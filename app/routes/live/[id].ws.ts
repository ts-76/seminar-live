import { defineRoom } from "void/ws";
import { presence, type Peer, retention } from "../../presence";
import * as v from "valibot";
import { roomId, emojis, limits } from "../../shared";
const str = (max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
const choices = v.pipe(v.array(str(60)), v.minLength(2), v.maxLength(6));
const client = v.variant("type", [
  v.object({ type: v.literal("join"), user: str(64) }),
  v.object({ type: v.literal("react"), emoji: v.picklist(emojis) }),
  v.object({
    type: v.literal("vote"),
    poll: str(40),
    user: str(64),
    index: v.pipe(v.number(), v.integer()),
  }),
  v.object({
    type: v.literal("admin"),
    key: str(64),
    action: v.picklist([
      "init",
      "page",
      "start",
      "close",
      "toggle",
      "reactions",
      "qr",
      "end",
      "resume",
      "name",
      "save",
      "remove",
      "import",
    ]),
    name: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(60))),
    item: v.optional(str(40)),
    url: v.optional(str(4096)),
    question: v.optional(str(120)),
    options: v.optional(choices),
    drafts: v.optional(
      v.pipe(
        v.array(v.object({ question: str(120), options: choices })),
        v.maxLength(limits.queue),
      ),
    ),
  }),
]);
type Poll = {
  id: string;
  question: string;
  options: string[];
  counts: number[];
  open: boolean;
  visible: boolean;
};
// Host only. Stored apart from Room so that votes do not rewrite it and it
// cannot slip into what participants receive.
type Library = {
  queue: { id: string; question: string; options: string[] }[];
  history: Poll[];
};
type Room = {
  name?: string;
  url: string;
  reactions: boolean;
  qr: boolean;
  poll?: Poll;
};
function publicRoom(data: Room) {
  const p = data.poll;
  return p && !p.visible ? { ...data, poll: { ...p, counts: [] } } : data;
}
type Connection = {
  id: string;
  state: unknown;
  send: (event: { type: string; data: unknown }) => Promise<void>;
  close: (code?: number, reason?: string) => void;
};
// One host tab closing must not fail the event for everyone else.
async function deliver(connection: Connection, type: string, data: unknown) {
  try {
    await connection.send({ type, data });
  } catch {
    // The peer is already closing.
  }
}
async function dismiss(connection: Connection, reason: string) {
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
      .map((c) => deliver(c, "presence", data)),
  );
}
declare const WebSocketPair: new () => [WebSocket, WebSocket];
// Closing a socket the room has accepted is lost before the 101 is sent, so
// answer with a separate one. It carries the reason, which a 4xx could not.
function refuse(reason: string) {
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
    client,
    server: v.object({ type: v.string(), data: v.unknown() }),
  },
  // "stopped" is set by the operator in worker.js, "ended" by the host here.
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
    let ended = !!(await storage.get("ended"));
    if (ended && (e.type !== "admin" || !["init", "resume"].includes(e.action)))
      return;
    let data = await storage.get<Room>("room");
    if (!data) {
      if (e.type !== "admin" || e.action !== "init") return;
      data = { url: "", qr: false, reactions: true };
    }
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
    if (e.type === "vote") {
      if (
        !poll?.open ||
        e.poll !== poll.id ||
        e.index < 0 ||
        e.index >= poll.options.length
      )
        return;
      const key = "vote:" + poll.id + ":" + e.user;
      const prev = await storage.get<number>(key);
      if (prev !== undefined)
        return connection.send({
          type: "accepted",
          data: { id: poll.id, index: prev },
        });
      poll.counts[e.index]++;
      await storage.put({ last: Date.now(), room: data, [key]: e.index });
      await connection.send({
        type: "accepted",
        data: { id: poll.id, index: e.index },
      });
    } else {
      const library: Library = (await storage.get<Library>("library")) ?? {
        queue: [],
        history: [],
      };
      switch (e.action) {
        case "name":
          data.name = e.name ?? "";
          break;
        case "save": {
          const { item, question, options } = e;
          if (
            !item ||
            !question ||
            !options ||
            new Set(options).size !== options.length
          )
            return;
          const draft = { id: item, question, options };
          const index = library.queue.findIndex((q) => q.id === item);
          if (index >= 0) library.queue[index] = draft;
          else if (library.queue.length < limits.queue)
            library.queue.push(draft);
          else return;
          break;
        }
        case "import":
          // Only into an untouched seminar, so a resend adds nothing.
          if (
            !e.drafts ||
            poll ||
            library.queue.length ||
            library.history.length ||
            e.drafts.some((d) => new Set(d.options).size !== d.options.length)
          )
            return;
          library.queue = e.drafts.map((d) => ({
            id: crypto.randomUUID(),
            ...d,
          }));
          break;
        case "remove":
          library.queue = library.queue.filter((q) => q.id !== e.item);
          break;
        case "page": {
          if (!e.url || !URL.canParse(e.url)) return;
          const u = new URL(e.url);
          if (u.protocol !== "https:" || u.username || u.password) return;
          data.url = u.href;
          break;
        }
        case "start": {
          const next = library.queue.find((q) => q.id === e.item);
          if (!next || poll?.open || library.history.length >= limits.history)
            return;
          if (poll) library.history.push(poll);
          library.queue = library.queue.filter((q) => q !== next);
          data.poll = {
            id: crypto.randomUUID(),
            question: next.question,
            options: next.options,
            counts: next.options.map(() => 0),
            open: true,
            visible: false,
          };
          break;
        }
        case "close":
          if (poll) poll.open = false;
          break;
        case "toggle":
          if (poll) poll.visible = !poll.visible;
          break;
        case "reactions":
          data.reactions = !data.reactions;
          break;
        case "qr":
          data.qr = !data.qr;
          break;
        case "end":
          if (poll) poll.open = false;
          ended = true;
          break;
        case "resume":
          ended = false;
          break;
      }
      const drafting = ["save", "remove", "import"].includes(e.action);
      const changed = drafting || e.action === "start";
      await storage.put({
        room: data,
        last: Date.now(),
        ended,
        ...(changed ? { library } : {}),
      });
      if (e.action === "init") await deliver(connection, "library", library);
      if (changed)
        await Promise.all(
          Array.from(room.getConnections())
            .filter((c) => c.state === "admin")
            .map((c) => deliver(c, "library", library)),
        );
      if (drafting) return;
      if (e.action === "end") {
        await Promise.all(
          Array.from(room.getConnections())
            .filter((c) => c.state !== "admin")
            .map((c) => dismiss(c, "ended")),
        );
      }
      if (e.action === "init" || e.action === "resume") {
        await notify(room.getConnections());
      }
    }
    const admins = Array.from(room.getConnections()).filter(
      (c) => c.state === "admin",
    );
    await Promise.all([
      ended
        ? null
        : room.broadcast(
            { type: "room", data: publicRoom(data) },
            admins.map((c) => c.id),
          ),
      ...admins.map((c) => deliver(c, "room", { ...data, ended })),
    ]);
  },
});
