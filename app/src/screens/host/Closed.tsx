import { useState } from "preact/hooks";
import { limits } from "../../../shared";
import { Confirm } from "../../components/Confirm";
import type { SessionState } from "../../session";
import { reusableQuestions, startNewSeminar } from "./carry";

type Props = {
  title: string;
  body: string;
  state: SessionState;
  onResume?: () => void;
};

export function Closed({ title, body, state, onResume }: Props) {
  const [asking, setAsking] = useState(false);
  return (
    <section id="closed">
      <h2>{title}</h2>
      <p>{body}</p>
      <div class="actions">
        {onResume && (
          <button id="resume" class="primary" onClick={onResume}>
            セミナーを再開
          </button>
        )}
        <button id="new" onClick={() => setAsking(true)}>
          新しいセミナーを作成
        </button>
      </div>
      {asking && <NewSeminar state={state} onCancel={() => setAsking(false)} />}
    </section>
  );
}
function NewSeminar(props: { state: SessionState; onCancel: () => void }) {
  const [carry, setCarry] = useState(true);
  const all = reusableQuestions(props.state);
  const kept = all.slice(0, limits.queue);
  return (
    <Confirm
      title="新しいセミナーを作成しますか？"
      action="作成する"
      onClose={(confirmed) =>
        confirmed ? startNewSeminar(carry ? kept : []) : props.onCancel()
      }
    >
      <p>
        参加用URLが新しくなります。このセミナーの設定と結果は、この画面から開けなくなります。
      </p>
      {kept.length > 0 && (
        <label id="carry" class="check">
          <input
            type="checkbox"
            checked={carry}
            onChange={(e) => setCarry(e.currentTarget.checked)}
          />
          <span>{`質問を引き継ぐ（${all.length > kept.length ? "最初の" : ""}${kept.length}件）`}</span>
        </label>
      )}
    </Confirm>
  );
}
