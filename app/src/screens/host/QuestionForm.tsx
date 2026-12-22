import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Draft } from "../../../messages";
import type { Session } from "../../session";

type Props = {
  session: Session;
  queue: Draft[];
  editing?: Draft;
  full: boolean;
  onDone: () => void;
};

/** Give it a new key for each question, so that it starts from that one. */
export function QuestionForm(props: Props) {
  const { session, queue, editing, full, onDone } = props;
  const [question, setQuestion] = useState(editing?.question ?? "");
  const [choices, setChoices] = useState(editing?.options.join("\n") ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string>();
  const first = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (editing) first.current?.focus();
  }, []);
  // Clear only once the server has the question.
  useLayoutEffect(() => {
    if (!saving || !queue.some((draft) => draft.id === saving)) return;
    setSaving(undefined);
    setQuestion("");
    setChoices("");
    onDone();
  }, [queue]);

  const submit = () => {
    const text = question.trim();
    const options = choices
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      !text ||
      options.length < 2 ||
      options.length > 6 ||
      options.some((o) => o.length > 60) ||
      new Set(options).size !== options.length
    )
      return setError(
        "質問と、重複しない選択肢を2〜6件（各60文字以内）入力してください。",
      );
    setError("");
    // Reuse the ID until the server confirms, so a double click adds one item.
    const item = editing?.id ?? saving ?? crypto.randomUUID();
    setSaving(item);
    session.host("save", { item, question: text, options });
  };
  return (
    <form
      id="poll"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3>{editing ? "質問を編集" : "質問を追加"}</h3>
      <label>
        質問
        <input
          id="question"
          ref={first}
          value={question}
          maxLength={120}
          placeholder="今日の内容はいかがでしたか？"
          onInput={(e) => setQuestion(e.currentTarget.value)}
        />
      </label>
      <label>
        選択肢（1行に1つ、2〜6件）
        <textarea
          rows={4}
          value={choices}
          placeholder={"よく理解できた\nもう少し聞きたい"}
          onInput={(e) => setChoices(e.currentTarget.value)}
        />
      </label>
      <p class="note error" role="alert">
        {error}
      </p>
      <div class="actions">
        <button id="save" disabled={!editing && full}>
          {editing ? "変更を保存" : "質問を追加"}
        </button>
        {editing && (
          <button type="button" class="light" onClick={onDone}>
            編集をやめる
          </button>
        )}
      </div>
    </form>
  );
}
