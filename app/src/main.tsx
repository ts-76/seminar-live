import "./style.css";
import { render } from "preact";
import { roomId } from "../shared";
import { Session } from "./session";

const main = document.querySelector("main")!;
const params = new URLSearchParams(location.search);
const screen = params.get("screen");
const join = params.get("join");

// Each screen is loaded on demand: a participant's phone skips the host's code.
if (location.pathname.startsWith("/admin")) {
  const { Admin } = await import("./screens/Admin");
  main.className = "admin";
  render(<Admin />, main);
} else if (params.has("relay")) {
  const { startRelay } = await import("./relay");
  await startRelay(main, screen ?? (await currentRoom()));
} else if (screen !== null) {
  const { Stage } = await import("./screens/Stage");
  document.title = "投影";
  document.body.className = "stage";
  render(<Stage session={new Session(screen)} />, main);
} else if (join !== null) {
  const { Guest } = await import("./screens/Guest");
  const user = (localStorage["user:" + join] ??= crypto.randomUUID());
  main.className = "guest";
  render(<Guest session={new Session(join, { user })} />, main);
} else {
  const { Host } = await import("./screens/Host");
  const hostKey: string = (localStorage.hostKey ??= crypto.randomUUID());
  const session = new Session(await roomId(hostKey), { hostKey });
  render(<Host session={session} />, main);
}

// The bookmark names no seminar, so one registration follows the latest one made
// in this browser. The token keeps other sites from opening this popup to read it.
async function currentRoom() {
  const { hostKey, relayToken } = localStorage;
  return hostKey && relayToken && params.get("relay") === relayToken
    ? roomId(hostKey)
    : "none";
}
