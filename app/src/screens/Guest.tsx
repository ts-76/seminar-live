import { useEffect, useState } from "preact/hooks";
import type { Poll } from "../../messages";
import { emojis } from "../../shared";
import { Status } from "../components/Status";
import { Tally } from "../components/Tally";
import { type Session, useSession } from "../session";
import { stopTexts } from "../stop-texts";

const emojiNames = ["拍手", "いいね", "ハート", "笑顔", "ひらめき", "ばんざい"];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export function Guest({ session }: { session: Session }) {
  const { room, online, stopped } = useSession(session);
  const title = room?.name || "セミナーに参加";
  useEffect(() => {
    document.title = title;
  }, [title]);
  if (stopped) {
    const text = stopTexts[stopped];
    return (
      <>
        <header>
          <h1>{title}</h1>
        </header>
        <section>
          <h2>{text.title}</h2>
          <p>{text.body}</p>
          {stopped !== "deleted" && (
            <div class="actions">
              <button
                id="reload"
                class="light"
                onClick={() => location.reload()}
              >
                開き直す
              </button>
            </div>
          )}
        </section>
      </>
    );
  }
  return (
    <>
      <header>
        <h1>{title}</h1>
        <Status online={online} started={room !== undefined} />
      </header>
      {room !== null && room?.reactions !== false && (
        <section id="emoji" inert={!online}>
          <h2>リアクション</h2>
          <div>
            {emojis.map((emoji, i) => (
              <button
                key={emoji}
                aria-label={emojiNames[i]}
                onClick={(e) => {
                  session.send({ type: "react", emoji });
                  if (!calm.matches)
                    e.currentTarget.animate(
                      [{ transform: "translateY(-8px)" }, {}],
                      250,
                    );
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        </section>
      )}
      <section id="ballot" aria-live="polite" inert={!online}>
        {room === null ? (
          <>
            <h2>セミナーが見つかりません</h2>
            <p>参加用URLが正しいか、主催者に確認してください。</p>
          </>
        ) : room?.poll ? (
          <Ballot key={room.poll.id} poll={room.poll} session={session} />
        ) : (
          room && (
            <>
              <h2>アンケート</h2>
              <p>主催者がアンケートを始めると、ここに表示されます。</p>
            </>
          )
        )}
      </section>
      {room?.poll?.visible && (
        <section id="results">
          <Tally poll={room.poll} title="アンケートの結果" />
        </section>
      )}
    </>
  );
}
function Ballot({ poll, session }: { poll: Poll; session: Session }) {
  const [sent, setSent] = useState<number>();
  const choice: string | undefined = localStorage["vote:" + poll.id];
  return (
    <>
      <h2>{poll.question}</h2>
      {choice !== undefined ? (
        <p>{`回答済み：${poll.options[Number(choice)]}`}</p>
      ) : poll.open ? (
        poll.options.map((option, index) => (
          <button
            key={option}
            class={sent === index ? "chosen" : ""}
            onClick={() => {
              const user: string = localStorage["user:" + session.id];
              session.send({ type: "vote", user, index, poll: poll.id });
              setSent(index);
            }}
          >
            {option}
          </button>
        ))
      ) : (
        <p>投票は締め切られました</p>
      )}
    </>
  );
}
