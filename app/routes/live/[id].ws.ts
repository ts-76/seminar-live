import { defineRoom } from "void/ws";
import * as v from "valibot";
import { roomId, emojis } from "../../shared";
const str = (max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
const client = v.variant("type", [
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
export default defineRoom({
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
    const poll = data.poll;
    if (e.type === "react") {
      const now = Date.now();
      if (!data.reactions || now - Number(connection.state ?? 0) < 350) return;
      await connection.setState(now);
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
      await storage.put({ room: data, [key]: e.index });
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
      await storage.put("room", data);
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
