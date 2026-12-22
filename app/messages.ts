import * as v from "valibot";
import { emojis, limits } from "./shared";

const str = (max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
const choices = v.pipe(v.array(str(60)), v.minLength(2), v.maxLength(6));

export const hostMessage = v.object({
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
});
export const clientMessage = v.variant("type", [
  v.object({ type: v.literal("join"), user: str(64) }),
  v.object({ type: v.literal("react"), emoji: v.picklist(emojis) }),
  v.object({
    type: v.literal("vote"),
    poll: str(40),
    user: str(64),
    index: v.pipe(v.number(), v.integer()),
  }),
  hostMessage,
]);
export type HostMessage = v.InferOutput<typeof hostMessage>;
export type ClientMessage = v.InferInput<typeof clientMessage>;

export type Question = { question: string; options: string[] };
export type Draft = Question & { id: string };
export type Poll = Draft & {
  // Empty for participants while the results are hidden.
  counts: number[];
  open: boolean;
  visible: boolean;
};
export type Room = {
  name?: string;
  url: string;
  reactions: boolean;
  qr: boolean;
  poll?: Poll;
};
// Host only. Stored apart from Room so that votes do not rewrite it and it
// cannot slip into what participants receive.
export type Library = { queue: Draft[]; history: Poll[] };
export type StopReason = "ended" | "operator" | "deleted";
export type ServerMessage =
  // Only the host receives "ended". null: no such seminar.
  | { type: "room"; data: (Room & { ended?: boolean }) | null }
  | { type: "library"; data: Library }
  | { type: "presence"; data: number }
  | { type: "react"; data: string }
  | { type: "accepted"; data: { id: string; index: number } }
  | { type: "stopped"; data: StopReason };
// The server is the only sender, so this is a type rather than a check.
export const serverMessage = v.custom<ServerMessage>(() => true);
