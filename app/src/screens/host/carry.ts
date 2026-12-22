import { useEffect } from "preact/hooks";
import type { Question } from "../../../messages";
import type { Session, SessionState } from "../../session";

/** Every question of a seminar, asked ones first, without its results. */
export function reusableQuestions({ room, library }: SessionState) {
  const questions: Question[] = [
    ...(library?.history ?? []),
    ...(room?.poll ? [room.poll] : []),
    ...(library?.queue ?? []),
  ].map(({ question, options }) => ({ question, options }));
  return [...new Map(questions.map((q) => [JSON.stringify(q), q])).values()];
}
export function startNewSeminar(carry: Question[]) {
  if (carry.length) localStorage.carry = JSON.stringify(carry);
  else localStorage.removeItem("carry");
  localStorage.removeItem("hostKey");
  location.replace("/");
}
/** Sends the questions left by startNewSeminar to the new seminar. */
export function useCarriedQuestions(session: Session, state: SessionState) {
  const { library, room } = state;
  useEffect(() => {
    if (!library || !localStorage.carry) return;
    // Kept until the server has the questions, in case the connection drops.
    if (library.queue.length || library.history.length || room?.poll)
      localStorage.removeItem("carry");
    else session.host("import", { drafts: JSON.parse(localStorage.carry) });
  }, [library]);
}
