import { useState } from "preact/hooks";
import {
  beyondFree,
  listPrice,
  type Meter,
  overage,
  times,
  usageOf,
} from "../../cost";

const yenPerDollar = 150;
const fields = {
  people: { label: "参加人数", unit: "人", max: 100_000, step: 1 },
  hours: { label: "開催時間", unit: "時間", max: 24, step: 0.5 },
  events: { label: "月の開催回数", unit: "回", max: 1000, step: 1 },
  reactions: {
    label: "リアクション",
    unit: "回/時",
    max: 1000,
    step: 1,
  },
  polls: { label: "アンケート", unit: "問", max: 50, step: 1 },
};
type Field = keyof typeof fields;
const names: Record<Meter, string> = {
  connections: "接続",
  requests: "DOリクエスト",
  duration: "稼働時間",
  rowsRead: "読み込み",
  rowsWritten: "書き込み",
};
const count = (n: number) => Math.round(n).toLocaleString("ja-JP");
const money = (dollars: number) => {
  const yen = dollars * yenPerDollar;
  return `$${dollars.toFixed(dollars && dollars < 1 ? 4 : 2)}（約${yen && yen < 10 ? yen.toFixed(1) : count(yen)}円）`;
};

export function CostEstimate() {
  // Kept as typed, so that "1." survives on the way to "1.5".
  const [values, setValues] = useState<Record<Field, string>>({
    people: "100",
    hours: "2",
    events: "4",
    reactions: "20",
    polls: "3",
  });
  const read = (name: Field) =>
    Math.min(fields[name].max, Math.max(0, Number(values[name]) || 0));
  const people = read("people");
  const hours = read("hours");
  const once = usageOf({
    people,
    hours,
    reactions: read("reactions"),
    polls: read("polls"),
  });
  const month = times(once, read("events"));
  const personHours = people * hours;
  const exceeded = beyondFree(once);
  const extra = overage(month);
  return (
    <section>
      <details id="cost">
        <summary>費用の目安</summary>
        {(Object.keys(fields) as Field[]).map((name) => {
          const { label, unit, max, step } = fields[name];
          return (
            <label key={name} class="number">
              {label}
              <span>
                <input
                  type="number"
                  name={name}
                  min={0}
                  max={max}
                  step={step}
                  value={values[name]}
                  onInput={(e) => {
                    const { value } = e.currentTarget;
                    setValues((all) => ({ ...all, [name]: value }));
                  }}
                />
                {unit}
              </span>
            </label>
          );
        })}
        <dl>
          <dt>人数時間（1回）</dt>
          <dd>{`${personHours.toLocaleString("ja-JP")}人時`}</dd>
          <dt>無料プラン</dt>
          <dd>
            {exceeded.length
              ? `1日の無料枠を超過（${exceeded.map((m) => names[m]).join("、")}）`
              : "1日の無料枠内"}
          </dd>
          <dt>有料プランの追加費用（月）</dt>
          <dd>{extra ? money(extra) : "$0（基本料金の範囲内）"}</dd>
          <dt>無料枠を使わない場合（1回）</dt>
          <dd>{money(listPrice(once))}</dd>
        </dl>
        <details>
          <summary>内訳と前提</summary>
          <dl>
            <dt>接続</dt>
            <dd>{count(once.connections)}</dd>
            <dt>DOリクエスト</dt>
            <dd>{count(once.requests)}</dd>
            <dt>稼働時間</dt>
            <dd>{count(once.duration)} GB秒</dd>
            <dt>読み込み / 書き込み</dt>
            <dd>
              {count(once.rowsRead)} / {count(once.rowsWritten)}行
            </dd>
          </dl>
          <p class="note">
            1回あたりの概算です。リアクションは1人が1時間に送る回数です。稼働時間は開催中ずっと動き続けた場合の上限で、人数では変わりません。有料プランの基本料金（月$5）、保存容量、CPU時間は含みません。無料枠はCloudflareアカウント全体で共有します。料金は2026年12月22日時点、1ドル
            {yenPerDollar}
            円換算です。
          </p>
        </details>
      </details>
    </section>
  );
}
