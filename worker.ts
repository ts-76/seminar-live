import App, {
  LiveIdWs as VoidRoom,
} from "./app/.cloudflare/output/v1/workers/default/bundle/index.js";
import type { StopReason } from "./app/messages";
import { presence, retention } from "./app/presence";
import type { SessionRow } from "./app/session-row";

export type Env = {
  LiveIdWs: DurableObjectNamespace<LiveIdWs>;
  SESSION_ADMIN_KEY?: string;
};

// Void addresses rooms as "id=<value>". This key is outside that namespace.
const directory = (env: Env) => env.LiveIdWs.getByName("directory");
const getRoom = (env: Env, id: string) =>
  env.LiveIdWs.get(env.LiveIdWs.idFromString(id));
export class LiveIdWs extends VoidRoom {
  async register(id: string) {
    await this.ctx.storage.put("entry:" + id, true);
  }
  async forget(id: string) {
    await this.ctx.storage.delete("entry:" + id);
  }
  async entries(after?: string | null) {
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
    const last = (await db.get<number>("last")) ?? Date.now();
    await directory(this.env).register(this.ctx.id.toString());
    await db.put({ indexed: true, last });
    await db.setAlarm(last + retention);
  }
  override async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ) {
    await super.webSocketMessage(ws, message);
    if (
      typeof message === "string" &&
      ws.deserializeAttachment()?.state === "admin"
    )
      await this.enroll();
  }
  async snapshot(): Promise<SessionRow | null> {
    const last = await this.ctx.storage.get<number>("last");
    if (!last) return null;
    const sockets = this.ctx.getWebSockets().filter((s) => s.readyState === 1);
    const states = sockets.map((s) => s.deserializeAttachment()?.state);
    const db = this.ctx.storage;
    const room = await db.get<{ name?: string }>("room");
    return {
      id: this.ctx.id.toString(),
      name: room?.name ?? "",
      status: (await db.get("stopped"))
        ? "stopped"
        : (await db.get("ended"))
          ? "ended"
          : sockets.length
            ? "active"
            : "idle",
      connections: sockets.length,
      guests: presence(states),
      last,
      expires: last + retention,
    };
  }
  disconnect(reason: StopReason) {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(JSON.stringify({ type: "stopped", data: reason }));
        ws.close(4001, reason);
      } catch {
        // The peer is already closing.
      }
    }
  }
  async stop() {
    const db = this.ctx.storage;
    if (!(await db.get("last"))) return null;
    const connected = this.ctx.getWebSockets().some((s) => s.readyState === 1);
    await db.put({
      stopped: true,
      ...(connected ? { last: Date.now() } : {}),
    });
    this.disconnect("operator");
    return this.snapshot();
  }
  async resume() {
    await this.ctx.storage.delete("stopped");
    return this.snapshot();
  }
  async purge() {
    // Forget first: if clearing fails, the alarm is still set and retries it.
    await directory(this.env).forget(this.ctx.id.toString());
    await this.ctx.storage.deleteAll();
  }
  async remove() {
    return this.ctx.blockConcurrencyWhile(async () => {
      if (!(await this.ctx.storage.get("last"))) return false;
      this.disconnect("deleted");
      await this.purge();
      return true;
    });
  }
  override async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      const db = this.ctx.storage;
      const last = await db.get<number>("last");
      if (!last) return;
      const now = Date.now();
      if (this.ctx.getWebSockets().some((s) => s.readyState === 1)) {
        await db.setAlarm(now + retention);
      } else if (now < last + retention) {
        await db.setAlarm(last + retention);
      } else {
        await this.purge();
      }
    });
  }
}

export default class extends App {
  override async fetch(request: Request) {
    const url = new URL(request.url);
    const [, target, action] =
      url.pathname.match(
        /^\/api\/sessions(?:\/([a-f0-9]{64})(?:\/(stop|resume))?)?$/,
      ) ?? [];
    if (!target && url.pathname !== "/api/sessions")
      return super.fetch(request);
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
    if (target) {
      if (request.method !== (action ? "POST" : "DELETE"))
        return new Response(null, { status: 405 });
      let room;
      try {
        room = getRoom(this.env, target);
      } catch {
        return new Response(null, { status: 404 });
      }
      const result = await (action === "stop"
        ? room.stop()
        : action === "resume"
          ? room.resume()
          : room.remove());
      if (!result) return new Response(null, { status: 404 });
      return Response.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    }
    const valid = (id: unknown) =>
      typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
    const after = url.searchParams.get("after");
    if (after && !valid(after)) return new Response(null, { status: 400 });
    // One-time migration for rooms that predate the index.
    if (request.method === "POST") {
      const ids = await request.json<string[]>().catch(() => null);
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
