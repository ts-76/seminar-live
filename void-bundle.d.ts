// The Worker that `pnpm build` writes for app/.
declare module "*/bundle/index.js" {
  import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";

  type Env = import("./worker").Env;
  export class LiveIdWs extends DurableObject<Env> {
    webSocketMessage(
      ws: WebSocket,
      message: string | ArrayBuffer,
    ): Promise<void>;
  }
  export default class extends WorkerEntrypoint<Env> {
    fetch(request: Request): Promise<Response>;
  }
}
