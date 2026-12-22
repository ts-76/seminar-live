import { useEffect, useState } from "preact/hooks";
import { QrCode } from "../components/QrCode";
import { Tally } from "../components/Tally";
import { joinUrl, type Session, useSession } from "../session";
import { stopTexts } from "../stop-texts";

export function Stage({ session }: { session: Session }) {
  const { room, stopped } = useSession(session);
  // Once stopped the slides stay up and only what is drawn over them goes away.
  const live = !stopped && room;
  const message = room?.url
    ? ""
    : stopped
      ? stopTexts[stopped].title
      : room === null
        ? "セミナーが見つかりません"
        : room
          ? "設定画面で資料のURLを指定すると、ここに表示されます。"
          : "";
  return (
    <>
      {room?.url && (
        <iframe
          key="slides"
          title="セミナー資料"
          src={room.url}
          sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
          referrerpolicy="no-referrer"
        />
      )}
      {message && <p id="blank">{message}</p>}
      {live && live.qr && <QrCode text={joinUrl(session.id)} />}
      {live && live.poll?.visible && (
        <section id="results">
          <Tally poll={live.poll} title={live.poll.question} />
        </section>
      )}
      <Reactions session={session} />
    </>
  );
}
function Reactions({ session }: { session: Session }) {
  const [icons, setIcons] = useState<
    { id: string; emoji: string; left: string }[]
  >([]);
  useEffect(
    () =>
      session.onReaction((emoji) => {
        const left = 4 + Math.random() * 88 + "%";
        setIcons((all) => [...all, { id: crypto.randomUUID(), emoji, left }]);
      }),
    [session],
  );
  return (
    <>
      {icons.map(({ id, emoji, left }) => (
        <span
          key={id}
          style={{ left }}
          onAnimationEnd={() =>
            setIcons((all) => all.filter((icon) => icon.id !== id))
          }
        >
          {emoji}
        </span>
      ))}
    </>
  );
}
