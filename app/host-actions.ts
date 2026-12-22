import type { HostMessage, Library, Room } from "./messages";
import { limits } from "./shared";

export type Seminar = { room: Room; library: Library; ended: boolean };

const distinct = (options: string[]) =>
  new Set(options).size === options.length;

/** Applies a host's request in place. Returns false to ignore it. */
export function applyHostAction(seminar: Seminar, e: HostMessage): boolean {
  const { room, library } = seminar;
  const { poll } = room;
  switch (e.action) {
    case "init":
      return true;
    case "name":
      room.name = e.name ?? "";
      return true;
    case "page": {
      if (!e.url || !URL.canParse(e.url)) return false;
      const url = new URL(e.url);
      if (url.protocol !== "https:" || url.username || url.password)
        return false;
      room.url = url.href;
      return true;
    }
    case "reactions":
      room.reactions = !room.reactions;
      return true;
    case "qr":
      room.qr = !room.qr;
      return true;
    case "save": {
      const { item, question, options } = e;
      if (!item || !question || !options || !distinct(options)) return false;
      const draft = { id: item, question, options };
      const index = library.queue.findIndex((q) => q.id === item);
      if (index >= 0) library.queue[index] = draft;
      else if (library.queue.length < limits.queue) library.queue.push(draft);
      else return false;
      return true;
    }
    case "remove":
      library.queue = library.queue.filter((q) => q.id !== e.item);
      return true;
    case "import":
      // Only into an untouched seminar, so a resend adds nothing.
      if (
        !e.drafts ||
        poll ||
        library.queue.length ||
        library.history.length ||
        !e.drafts.every((d) => distinct(d.options))
      )
        return false;
      library.queue = e.drafts.map((d) => ({ id: crypto.randomUUID(), ...d }));
      return true;
    case "start": {
      const next = library.queue.find((q) => q.id === e.item);
      if (!next || poll?.open || library.history.length >= limits.history)
        return false;
      if (poll) library.history.push(poll);
      library.queue = library.queue.filter((q) => q !== next);
      room.poll = {
        id: crypto.randomUUID(),
        question: next.question,
        options: next.options,
        counts: next.options.map(() => 0),
        open: true,
        visible: false,
      };
      return true;
    }
    case "close":
      if (poll) poll.open = false;
      return true;
    case "toggle":
      if (poll) poll.visible = !poll.visible;
      return true;
    case "end":
      if (poll) poll.open = false;
      seminar.ended = true;
      return true;
    case "resume":
      seminar.ended = false;
      return true;
  }
}
