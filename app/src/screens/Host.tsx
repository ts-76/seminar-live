import { useEffect, useState } from "preact/hooks";
import { Confirm } from "../components/Confirm";
import { Status } from "../components/Status";
import { type Session, useSession } from "../session";
import { stopTexts } from "../stop-texts";
import { Closed } from "./host/Closed";
import { Invite } from "./host/Invite";
import { Naming } from "./host/Naming";
import { Projection } from "./host/Projection";
import { Survey } from "./host/Survey";
import { useCarriedQuestions } from "./host/carry";

export function Host({ session }: { session: Session }) {
  const state = useSession(session);
  const { room, library, guests, online, stopped } = state;
  const ended = !!room?.ended;
  const live = !ended && !stopped;
  useCarriedQuestions(session, state);
  useEffect(() => {
    document.title = (room?.name ? room.name + " - " : "") + "セミナー設定";
  }, [room?.name]);
  return (
    <>
      <header>
        <h1>セミナー設定</h1>
        {live && (
          <strong id="presence">
            {guests === undefined ? "参加者 —" : `参加者 ${guests}人`}
          </strong>
        )}
        {!stopped && <Status online={online} started={!!room} />}
        {live && room && <EndButton session={session} />}
      </header>
      {stopped ? (
        <Closed {...stopTexts[stopped]} state={state} />
      ) : (
        <div inert={!online}>
          {ended && (
            <Closed
              title="セミナーは終了しました"
              body="参加者の受付と投影を止めています。再開したら、投影画面と参加者のページを開き直してください。設定と結果は、この画面を最後に閉じてから30日後に自動で削除されます。"
              state={state}
              onResume={() => session.host("resume")}
            />
          )}
          <div class={live ? "layout" : ""}>
            <div>
              {live && (
                <>
                  <Naming session={session} room={room} />
                  <Projection session={session} room={room} />
                </>
              )}
              {(live || room?.poll) && (
                <Survey
                  session={session}
                  poll={room?.poll}
                  library={library}
                  live={live}
                />
              )}
            </div>
            {live && <Invite session={session} room={room} />}
          </div>
        </div>
      )}
    </>
  );
}
function EndButton({ session }: { session: Session }) {
  const { guests, online } = useSession(session);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        id="end"
        class="danger"
        disabled={!online}
        onClick={() => setAsking(true)}
      >
        セミナーを終了
      </button>
      {asking && (
        <Confirm
          title="セミナーを終了しますか？"
          action="終了する"
          danger
          onClose={(confirmed) => {
            setAsking(false);
            if (confirmed) session.host("end");
          }}
        >
          <p>
            {guests ? `参加者${guests}人の接続と` : "参加者の受付と"}
            投影を止め、受付中の投票を締め切ります。設定と結果は残り、あとで再開できます。
          </p>
        </Confirm>
      )}
    </>
  );
}
