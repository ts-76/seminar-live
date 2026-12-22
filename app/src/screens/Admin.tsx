import { useEffect, useRef, useState } from "preact/hooks";
import "./admin.css";
import type { SessionRow } from "../../session-row";
import { Confirm } from "../components/Confirm";

type Action = "stop" | "resume" | "delete";
type Notice = { text: string; error?: boolean };

const states = {
  active: "接続中",
  idle: "接続なし",
  ended: "主催者が終了",
  stopped: "停止中",
};
const questions = {
  stop: {
    title: "セッションを停止しますか？",
    body: "すべての接続を切り、再開するまで主催者も参加者も接続できなくします。設定と結果は残ります。",
    action: "停止する",
  },
  delete: {
    title: "セッションを削除しますか？",
    body: "すべての接続を切り、設定と投票結果を削除します。元に戻せません。今後の接続を防ぐには、削除ではなく停止を選んでください。",
    action: "削除する",
  },
};
const done = {
  stop: "停止しました。",
  resume: "再開しました。",
  delete: "削除しました。",
};
const format = (time: number) =>
  new Date(time).toLocaleString("ja-JP", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const shortId = (id: string) => id.slice(0, 12);
const label = ({ name, id }: SessionRow) =>
  (name ? `「${name}」` : "名称なし") + `（${shortId(id)}）`;

class Denied extends Error {}
async function call(key: string, path: string, method = "GET") {
  const response = await fetch("/api/sessions" + path, {
    method,
    headers: { Authorization: "Bearer " + key },
    cache: "no-store",
    redirect: "error",
  });
  if (response.status === 401) throw new Denied();
  return response;
}
async function fetchRows(key: string) {
  const rows: SessionRow[] = [];
  let next = "";
  do {
    const response = await call(key, "?after=" + next);
    if (!response.ok) throw new Error();
    const page: { rows: SessionRow[]; next: string } = await response.json();
    rows.push(...page.rows);
    next = page.next;
  } while (next);
  return rows.sort(
    (a, b) =>
      Number(!!b.connections) - Number(!!a.connections) || b.last - a.last,
  );
}

export function Admin() {
  // The key lives only in this page's memory.
  const [key, setKey] = useState("");
  const [rows, setRows] = useState<SessionRow[]>();
  const [notice, setNotice] = useState<Notice>({ text: "" });
  const [asking, setAsking] = useState<{
    row: SessionRow;
    action: "stop" | "delete";
  }>();
  const [busy, setBusy] = useState<string>();
  // Answers to a request made before a logout or a newer load are dropped.
  const generation = useRef(0);

  const reset = (text = "") => {
    generation.current++;
    setKey("");
    setRows(undefined);
    setAsking(undefined);
    setBusy(undefined);
    setNotice({ text, error: !!text });
  };
  useEffect(() => {
    const leave = () => reset();
    addEventListener("pagehide", leave);
    return () => removeEventListener("pagehide", leave);
  }, []);
  const attempt = async (failure: string, run: () => Promise<() => void>) => {
    const current = generation.current;
    try {
      const apply = await run();
      if (current === generation.current) apply();
    } catch (error) {
      if (current !== generation.current) return;
      if (error instanceof Denied) reset("管理キーを確認してください。");
      else setNotice({ text: failure, error: true });
    }
  };
  const load = (key: string) => {
    generation.current++;
    setNotice({ text: "取得中…" });
    return attempt(
      "取得できませんでした。時間をおいて、もう一度お試しください。",
      async () => {
        const found = await fetchRows(key);
        return () => {
          const connected = found.filter((row) => row.connections).length;
          setKey(key);
          setRows(found);
          setNotice({
            text: found.length
              ? `${found.length}件中 ${connected}件が接続中（${format(Date.now())} 時点）`
              : "セッションはまだありません。設定画面を開くと作成されます。",
          });
        };
      },
    );
  };
  const act = async (row: SessionRow, action: Action) => {
    setBusy(row.id);
    await attempt(
      "操作を完了できませんでした。「更新」で状態を確認してください。",
      async () => {
        const response = await (action === "delete"
          ? call(key, "/" + row.id, "DELETE")
          : call(key, `/${row.id}/${action}`, "POST"));
        // 404: it expired or was deleted elsewhere.
        if (!response.ok && response.status !== 404) throw new Error();
        const next: SessionRow | undefined =
          response.ok && action !== "delete"
            ? await response.json()
            : undefined;
        return () => {
          setRows((all) =>
            all?.flatMap((r) => (r.id !== row.id ? [r] : next ? [next] : [])),
          );
          setNotice({
            text: response.ok
              ? `${label(row)}を${done[action]}`
              : "このセッションはすでに削除されています。",
          });
        };
      },
    );
    setBusy(undefined);
  };
  return (
    <>
      <header>
        <h1>セッション管理</h1>
        {rows && (
          <>
            <button id="refresh" class="light" onClick={() => load(key)}>
              更新
            </button>
            <button id="out" class="light" onClick={() => reset()}>
              ログアウト
            </button>
          </>
        )}
      </header>
      <p id="notice" class={notice.error ? "error" : ""} role="status">
        {notice.text}
      </p>
      {!rows && <Login onSubmit={load} />}
      {rows && rows.length > 0 && (
        <Table
          rows={rows}
          busy={busy}
          onAction={(row, action) =>
            action === "resume"
              ? void act(row, action)
              : setAsking({ row, action })
          }
        />
      )}
      {asking && (
        <Confirm
          title={questions[asking.action].title}
          action={questions[asking.action].action}
          onClose={(confirmed) => {
            setAsking(undefined);
            if (confirmed) void act(asking.row, asking.action);
          }}
        >
          <p>{`対象：${label(asking.row)}　${questions[asking.action].body}`}</p>
        </Confirm>
      )}
    </>
  );
}
function Login({ onSubmit }: { onSubmit: (key: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      id="login"
      onSubmit={(e) => {
        e.preventDefault();
        setValue("");
        onSubmit(value.trim());
      }}
    >
      <input
        type="password"
        value={value}
        placeholder="管理キー"
        aria-label="管理キー"
        required
        autocomplete="off"
        onInput={(e) => setValue(e.currentTarget.value)}
      />
      <button>一覧を表示</button>
    </form>
  );
}
type TableProps = {
  rows: SessionRow[];
  busy?: string;
  onAction: (row: SessionRow, action: Action) => void;
};
const columns = [
  "セッション",
  "状態",
  "参加者",
  "全接続",
  "最終利用",
  "自動削除予定",
  "操作",
];

function Table({ rows, busy, onAction }: TableProps) {
  return (
    <table>
      <thead>
        <tr>
          {columns.map((name) => (
            <th key={name}>{name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const online = row.connections > 0;
          const toggle = row.status === "stopped" ? "resume" : "stop";
          const toggleText = toggle === "resume" ? "再開" : "停止";
          const cells = [
            <div>
              {row.name || "（名称なし）"}
              <span class="id">{shortId(row.id)}</span>
            </div>,
            <span class={"state " + row.status}>{states[row.status]}</span>,
            row.guests + "人",
            row.connections,
            online ? "利用中" : format(row.last),
            online ? "—" : format(row.expires),
            <div class="actions">
              <button
                class="light"
                disabled={busy === row.id}
                aria-label={`${label(row)}を${toggleText}`}
                onClick={() => onAction(row, toggle)}
              >
                {toggleText}
              </button>
              <button
                class="danger"
                disabled={busy === row.id}
                aria-label={`${label(row)}を削除`}
                onClick={() => onAction(row, "delete")}
              >
                削除
              </button>
            </div>,
          ];
          return (
            <tr key={row.id} data-id={row.id}>
              {cells.map((cell, i) => (
                <td
                  key={columns[i]}
                  class={i === 0 ? "name" : ""}
                  data-label={columns[i]}
                >
                  {cell}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
