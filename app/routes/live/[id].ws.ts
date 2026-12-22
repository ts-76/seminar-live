import { defineRoom } from "void/ws";
import { presence, type Peer, retention } from "../../presence";
import * as v from "valibot";
import { roomId, emojis } from "../../shared";
const str = (max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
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
    ]),
    url: v.optional(str(4096)),
    question: v.optional(str(120)),
    options: v.optional(
      v.pipe(v.array(str(60)), v.minLength(2), v.maxLength(6)),
    ),
  }),
]);
type Room = {
  url: string;
  reactions: boolean;
  qr: boolean;
  poll?: {
    id: string;
    question: string;
    options: string[];
    counts: number[];
    open: boolean;
    visible: boolean;
  };
};
function publicRoom(data: Room) {
  const p = data.poll;
  return p && !p.visible ? { ...data, poll: { ...p, counts: [] } } : data;
}
type Connection = {
  id: string;
  state: unknown;
  send: (event: { type: string; data: unknown }) => Promise<void>;
};
async function notify(connections: Iterable<Connection>) {
  const peers = Array.from(connections);
  const data = presence(peers.map((c) => c.state));
  await Promise.all(
    peers
      .filter((c) => c.state === "admin")
      .map((c) => c.send({ type: "presence", data })),
  );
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
    if ((connection.state as Peer | null)?.guest) await notify(rest);
  },
  messages: {
    client,
    server: v.object({ type: v.string(), data: v.unknown() }),
  },
  async onConnect({ connection, storage }) {
    const data = await storage.get<Room>("room");
    await connection.send({
      type: "room",
      data: data ? publicRoom(data) : null,
    });
  },
  async onMessage({ connection, room, storage, params }, e) {
    if (e.type === "admin" && (await roomId(e.key)) !== params.id) return;
    if (e.type === "admin") connection.setState("admin");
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
      return room.broadcast({ type: "react", data: e.emoji });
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
      switch (e.action) {
        case "page": {
          if (!e.url || !URL.canParse(e.url)) return;
          const u = new URL(e.url);
          if (u.protocol !== "https:" || u.username || u.password) return;
          data.url = u.href;
          break;
        }
        case "start":
          if (
            poll?.open ||
            !e.question ||
            !e.options ||
            new Set(e.options).size !== e.options.length
          )
            return;
          data.poll = {
            id: crypto.randomUUID(),
            question: e.question,
            options: e.options,
            counts: e.options.map(() => 0),
            open: true,
            visible: false,
          };
          break;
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
      }
      await storage.put({ room: data, last: Date.now() });
      if (e.action === "init") {
        await notify(room.getConnections());
      }
    }
    const admins = Array.from(room.getConnections()).filter(
      (c) => c.state === "admin",
    );
    await Promise.all([
      room.broadcast(
        { type: "room", data: publicRoom(data) },
        admins.map((c) => c.id),
      ),
      ...admins.map((c) => c.send({ type: "room", data })),
    ]);
  },
});
