import type { Room } from "../../../messages";
import type { Session } from "../../session";
import { useField, useSaving } from "./useSaved";

type Props = { session: Session; room?: Room | null };

export function Naming({ session, room }: Props) {
  const name = useField(room?.name ?? "");
  const [status, setStatus] = useSaving(room);
  return (
    <section>
      <form
        id="naming"
        class="line"
        onSubmit={(e) => {
          e.preventDefault();
          setStatus("saving");
          session.host("name", { name: name.value });
        }}
      >
        <label>
          セミナー名
          <input
            id="name"
            ref={name.ref}
            value={name.value}
            maxLength={60}
            placeholder="例：第3回 使い方説明会"
            aria-describedby="name-note"
            onInput={(e) => name.setValue(e.currentTarget.value)}
          />
        </label>
        <button>保存</button>
      </form>
      <p id="name-note" class="note" role="status">
        {
          {
            idle: "参加者の画面にも表示されます。",
            saving: "保存中…",
            saved: "保存しました。",
          }[status]
        }
      </p>
    </section>
  );
}
