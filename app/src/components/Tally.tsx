import type { Poll } from "../../messages";

type Props = { poll: Poll; title: string; as?: "h2" | "h3" };

export function Tally({ poll, title, as: Heading = "h2" }: Props) {
  const total = poll.counts.reduce((a, b) => a + b, 0);
  return (
    <div class="tally">
      <Heading>{title}</Heading>
      <small>{`${poll.open ? "受付中" : "受付終了"} ・ ${total}票`}</small>
      {poll.options.map((option, i) => {
        const count = poll.counts[i] ?? 0;
        const rate = total ? Math.round((count * 100) / total) : 0;
        return (
          <div key={option}>
            <p>
              {option}
              <strong>{`${count}票　${rate}%`}</strong>
            </p>
            <progress max={100} value={rate} />
          </div>
        );
      })}
    </div>
  );
}
