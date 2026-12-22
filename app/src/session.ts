import { connect } from "void/ws";
import { useEffect, useState } from "preact/hooks";
import type {
  ClientMessage,
  HostMessage,
  Library,
  Room,
  StopReason,
} from "../messages";

export type SessionState = {
  online: boolean;
  // undefined: not received yet. null: no such seminar.
  room?: (Room & { ended?: boolean }) | null;
  library?: Library;
  guests?: number;
  stopped?: StopReason;
};
export type HostAction = HostMessage["action"];
export type HostValues = Partial<Omit<HostMessage, "type" | "key" | "action">>;
type Role = { hostKey?: string; user?: string };

/** One live connection and everything the server has said on it. */
export class Session {
  state: SessionState = { online: false };
  readonly id: string;
  readonly #role: Role;
  readonly #socket;
  readonly #listeners = new Set<(state: SessionState) => void>();
  readonly #reactions = new Set<(emoji: string) => void>();

  constructor(id: string, role: Role = {}) {
    this.id = id;
    this.#role = role;
    this.#socket = connect(
      // The query only lets a host wait on an ended seminar. The key decides.
      ("/live/[id]" + (role.hostKey ? "?host" : "")) as "/live/[id]",
      { params: { id } },
    );
    this.#socket.on("status", ({ state }) => {
      if (this.state.stopped) return;
      const online = state === "open";
      this.#set(online ? { online } : { online, guests: undefined });
      if (!online) return;
      if (role.hostKey) this.host("init");
      else if (role.user) this.send({ type: "join", user: role.user });
    });
    this.#socket.on("message", (message) => {
      switch (message.type) {
        case "room":
          return this.#set({ room: message.data });
        case "library":
          return this.#set({ library: message.data });
        case "presence":
          return this.#set({ guests: message.data });
        case "react":
          return this.#reactions.forEach((listener) => listener(message.data));
        case "accepted":
          localStorage["vote:" + message.data.id] = message.data.index;
          return this.#set({});
        case "stopped":
          // The server refuses this session, so do not reconnect.
          this.#set({ stopped: message.data, online: false });
          return this.#socket.close();
      }
    });
  }
  #set(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change };
    this.#listeners.forEach((listener) => listener(this.state));
  }
  send(message: ClientMessage) {
    if (this.#socket.status.state === "open") this.#socket.send(message);
  }
  host(action: HostAction, values: HostValues = {}) {
    this.send({ type: "admin", key: this.#role.hostKey!, action, ...values });
  }
  /** Calls back now and on every change. */
  subscribe(listener: (state: SessionState) => void) {
    this.#listeners.add(listener);
    listener(this.state);
    return () => void this.#listeners.delete(listener);
  }
  onReaction(listener: (emoji: string) => void) {
    this.#reactions.add(listener);
    return () => void this.#reactions.delete(listener);
  }
}
export function useSession(session: Session) {
  const [state, setState] = useState(session.state);
  useEffect(() => session.subscribe(setState), [session]);
  return state;
}
export const joinUrl = (id: string) => location.origin + "/?join=" + id;
