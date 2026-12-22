import App, {
  LiveIdWs as VoidRoom,
} from "./app/.cloudflare/output/v1/workers/default/bundle/index.js";
import { presence, retention } from "./app/presence.ts";

// Void addresses rooms as "id=<value>". This key is outside that namespace.
const directory = (env) => env.LiveIdWs.getByName("directory");
const getRoom = (env, id) => env.LiveIdWs.get(env.LiveIdWs.idFromString(id));
export class LiveIdWs extends VoidRoom {
  async register(id) {
    await this.ctx.storage.put("entry:" + id, true);
  }
  async forget(id) {
    await this.ctx.storage.delete("entry:" + id);
  }
  async entries(after) {
    const keys = await this.ctx.storage.list({
      prefix: "entry:",
      limit: 26,
      ...(after ? { startAfter: "entry:" + after } : {}),
    });
    return Array.from(keys.keys(), (key) => key.slice(6));
  }
  async enroll() {
    const db = this.ctx.storage;
    if ((await db.get("indexed")) || !(await db.get("room"))) return;
    const last = (await db.get("last")) ?? Date.now();
    await directory(this.env).register(this.ctx.id.toString());
    await db.put({ indexed: true, last });
    await db.setAlarm(last + retention);
  }
  async webSocketMessage(ws, message) {
    await super.webSocketMessage(ws, message);
    if (
      typeof message === "string" &&
      ws.deserializeAttachment()?.state === "admin"
    )
      await this.enroll();
  }
  async snapshot() {
    const last = await this.ctx.storage.get("last");
    if (!last) return null;
    const sockets = this.ctx.getWebSockets().filter((s) => s.readyState === 1);
    const states = sockets.map((s) => s.deserializeAttachment()?.state);
    return {
      id: this.ctx.id.toString().slice(0, 12),
      connections: sockets.length,
      guests: presence(states),
      last,
      expires: last + retention,
    };
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      const db = this.ctx.storage;
      const last = await db.get("last");
      if (!last) return;
      const now = Date.now();
      if (this.ctx.getWebSockets().length) {
        await db.setAlarm(now + retention);
      } else if (now < last + retention) {
        await db.setAlarm(last + retention);
      } else {
        await directory(this.env).forget(this.ctx.id.toString());
        await db.deleteAll();
      }
    });
  }
}

export default class extends App {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/sessions") return super.fetch(request);
    const secret = this.env.SESSION_ADMIN_KEY;
    const auth = request.headers.get("authorization") ?? "";
    const bytes = new TextEncoder();
    if (
      !secret ||
      bytes.encode(auth).length !== bytes.encode(secret).length + 7 ||
      !crypto.subtle.timingSafeEqual(
        bytes.encode(auth),
        bytes.encode("Bearer " + secret),
      )
    )
      return new Response(null, { status: 401 });
    const valid = (id) => typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
    const after = url.searchParams.get("after");
    if (after && !valid(after)) return new Response(null, { status: 400 });
    // One-time migration for rooms that predate the index.
    if (request.method === "POST") {
      const ids = await request.json().catch(() => null);
      if (!Array.isArray(ids) || ids.length > 25 || !ids.every(valid))
        return new Response(null, { status: 400 });
      await Promise.all(ids.map((id) => getRoom(this.env, id).enroll()));
    } else if (request.method !== "GET")
      return new Response(null, { status: 405 });
    const ids = await directory(this.env).entries(after);
    const rows = await Promise.all(
      ids.slice(0, 25).map((id) => getRoom(this.env, id).snapshot()),
    );
    return Response.json(
      { rows: rows.filter(Boolean), next: ids.length > 25 ? ids[24] : null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
