import { useRef } from "preact/hooks";
import type { Room } from "../../../messages";
import { CopyButton } from "../../components/CopyButton";
import { QrCode } from "../../components/QrCode";
import { joinUrl, type Session } from "../../session";
import { CostEstimate } from "./CostEstimate";

type Props = { session: Session; room?: Room | null };

export function Invite({ session, room }: Props) {
  const link = useRef<HTMLInputElement>(null);
  const url = joinUrl(session.id);
  return (
    <aside>
      <section>
        <h2>参加者の招待</h2>
        <QrCode text={url} />
        <input
          id="link"
          ref={link}
          readOnly
          aria-label="参加用URL"
          value={url}
        />
        <CopyButton
          id="copy"
          text={url}
          label="URLをコピー"
          onBlocked={() => link.current?.select()}
        />
      </section>
      <section>
        <h2>投影の表示</h2>
        <label class="check">
          <input
            id="qr"
            type="checkbox"
            checked={!!room?.qr}
            onClick={() => session.host("qr")}
          />
          参加用QRコードを表示
        </label>
        <label class="check">
          <input
            id="reactions"
            type="checkbox"
            checked={!!room?.reactions}
            onClick={() => session.host("reactions")}
          />
          リアクションを受け付ける
        </label>
      </section>
      <CostEstimate />
    </aside>
  );
}
