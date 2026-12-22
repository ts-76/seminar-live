import { useMemo, useState } from "preact/hooks";
import type { Room } from "../../../messages";
import { bookmark } from "../../bookmark";
import { CopyButton } from "../../components/CopyButton";
import type { Session } from "../../session";
import { useField, useSaving } from "./useSaved";

type Props = { session: Session; room?: Room | null };
const modes = { url: "URLを指定", overlay: "ページに重ねる" };
type Mode = keyof typeof modes;

export function Projection(props: Props) {
  const [mode, setMode] = useState<Mode>(
    localStorage.projection === "overlay" ? "overlay" : "url",
  );
  return (
    <section>
      <h2>資料の投影</h2>
      <fieldset class="modes">
        <legend>投影方法</legend>
        {(Object.keys(modes) as Mode[]).map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="mode"
              value={value}
              checked={mode === value}
              onChange={() => {
                localStorage.projection = value;
                setMode(value);
              }}
            />
            {modes[value]}
          </label>
        ))}
      </fieldset>
      <div hidden={mode !== "url"}>
        <ByUrl {...props} />
      </div>
      <div hidden={mode !== "overlay"}>
        <ByBookmark />
      </div>
    </section>
  );
}
function ByUrl({ session, room }: Props) {
  const url = useField(room?.url ?? "");
  const [status, setStatus] = useSaving(room);
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const parsed = URL.parse(url.value);
    const ok =
      parsed?.protocol === "https:" &&
      parsed.origin !== location.origin &&
      !parsed.username &&
      !parsed.password;
    setInvalid(!ok);
    if (!ok) return setStatus("idle");
    setStatus("saving");
    session.host("page", { url: parsed.href });
  };
  return (
    <>
      <form
        id="page"
        class="line"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label>
          資料のURL
          <input
            id="url"
            type="url"
            ref={url.ref}
            value={url.value}
            maxLength={4096}
            placeholder="https://"
            aria-describedby="page-note"
            aria-invalid={invalid}
            onInput={(e) => {
              url.setValue(e.currentTarget.value);
              setInvalid(false);
              setStatus("idle");
            }}
          />
        </label>
        <button>反映</button>
      </form>
      <p id="page-note" class={invalid ? "note error" : "note"} role="status">
        {invalid
          ? "https:// で始まる外部ページのURLを入力してください。"
          : { idle: "", saving: "反映中…", saved: "投影画面に反映しました。" }[
              status
            ]}
      </p>
      <a
        class="button primary"
        target="_blank"
        rel="noopener"
        href={"/?screen=" + session.id}
      >
        投影画面を開く
      </a>
      <Embedding />
    </>
  );
}
function Embedding() {
  const header = `Content-Security-Policy: frame-ancestors 'self' ${location.origin}`;
  return (
    <details id="embedding">
      <summary>資料側の設定が必要です</summary>
      <p>
        資料のサイトで、この画面への埋め込みを許可してください。レスポンスヘッダーに次の設定を入れます。
      </p>
      <code>{header}</code>
      <CopyButton text={header} label="設定をコピー" />
      <p class="note">
        すでにContent-Security-Policyがある場合は、ヘッダーを増やさず、その中のframe-ancestorsに
        {location.origin}
        を追記します。埋め込みを制限していないサイトでは不要です。設定を変更できない資料は、「ページに重ねる」を使ってください。
      </p>
    </details>
  );
}
function ByBookmark() {
  const [clicked, setClicked] = useState(false);
  const href = useMemo(() => {
    const token: string = (localStorage.relayToken ??= crypto.randomUUID());
    return bookmark(location.origin + "/?relay=" + token);
  }, []);
  return (
    <>
      <ol>
        <li>
          PCのブラウザで、下のボタンをブックマークバーにドラッグして登録します。
        </li>
        <li>
          資料のページを開き、登録したブックマークを選ぶと投影が始まります。もう一度選ぶと終わります。
        </li>
      </ol>
      <a
        id="bookmark"
        draggable
        href={href}
        onClick={(e) => {
          e.preventDefault();
          setClicked(true);
        }}
      >
        セミナー投影
      </a>
      <p class="note" role="status">
        {clicked
          ? "ここではクリックせず、ブックマークバーにドラッグして登録してください。"
          : "登録は初回だけです。このブラウザで最後に作成したセミナーが投影されます。投影中に開く小窓は、閉じずにそのままにしてください。"}
      </p>
    </>
  );
}
