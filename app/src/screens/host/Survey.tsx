import { useState } from "preact/hooks";
import type { Draft, Library, Poll } from "../../../messages";
import { limits } from "../../../shared";
import { Confirm } from "../../components/Confirm";
import { Tally } from "../../components/Tally";
import type { Session } from "../../session";
import { QuestionForm } from "./QuestionForm";

type Props = {
  session: Session;
  poll?: Poll;
  library?: Library;
  live: boolean;
};

export function Survey({ session, poll, library, live }: Props) {
  const history = library?.history ?? [];
  return (
    <section id="survey">
      <h2>アンケート</h2>
      {poll && (
        <div id="results">
          <Tally poll={poll} title={poll.question} />
        </div>
      )}
      {poll && live && (
        <div class="actions">
          <button
            id="toggle"
            class={poll.visible ? "" : "primary"}
            onClick={() => session.host("toggle")}
          >
            {poll.visible ? "投影の結果を隠す" : "結果を投影"}
          </button>
          {poll.open && (
            <button id="close" onClick={() => session.host("close")}>
              投票を締め切る
            </button>
          )}
        </div>
      )}
      {live && library && (
        <Questions session={session} library={library} busy={!!poll?.open} />
      )}
      {history.length > 0 && (
        <details id="history">
          <summary>{`これまでの結果（${history.length}件）`}</summary>
          {history.toReversed().map((past) => (
            <Tally key={past.id} poll={past} title={past.question} as="h3" />
          ))}
        </details>
      )}
    </section>
  );
}
type QuestionsProps = { session: Session; library: Library; busy: boolean };

function Questions({ session, library, busy }: QuestionsProps) {
  const [editing, setEditing] = useState<Draft>();
  const [removing, setRemoving] = useState<Draft>();
  const { queue } = library;
  const historyFull = library.history.length >= limits.history;
  const queueFull = queue.length >= limits.queue;
  const note = historyFull
    ? `結果の保存は${limits.history}件までです。続けるには新しいセミナーを作成してください。`
    : queueFull
      ? `用意できる質問は${limits.queue}件までです。`
      : !queue.length
        ? "先に質問を追加しておくと、当日は「開始」を押すだけで投票を始められます。"
        : busy
          ? "受付中の投票を締め切ると、次の質問を開始できます。"
          : "";
  return (
    <>
      <h3>用意した質問</h3>
      <p class="note" role="status">
        {note}
      </p>
      <ul id="queue">
        {queue.map((draft) => (
          <li key={draft.id}>
            <div>
              <strong>{draft.question}</strong>
              <small>{draft.options.join(" / ")}</small>
            </div>
            <div class="actions">
              <button
                class="primary"
                aria-label={"開始：" + draft.question}
                disabled={busy || historyFull}
                onClick={() => session.host("start", { item: draft.id })}
              >
                開始
              </button>
              <button
                class="quiet"
                aria-label={"編集：" + draft.question}
                onClick={() => setEditing(draft)}
              >
                編集
              </button>
              <button
                class="quiet danger"
                aria-label={"削除：" + draft.question}
                onClick={() => setRemoving(draft)}
              >
                削除
              </button>
            </div>
          </li>
        ))}
      </ul>
      <QuestionForm
        key={editing?.id ?? "new"}
        session={session}
        queue={queue}
        editing={editing}
        full={queueFull}
        onDone={() => setEditing(undefined)}
      />
      {removing && (
        <Confirm
          title="質問を削除しますか？"
          action="削除する"
          danger
          onClose={(confirmed) => {
            setRemoving(undefined);
            if (!confirmed) return;
            if (editing?.id === removing.id) setEditing(undefined);
            session.host("remove", { item: removing.id });
          }}
        >
          <p>{removing.question}</p>
        </Confirm>
      )}
    </>
  );
}
