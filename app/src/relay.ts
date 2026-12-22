import QRCode from "qrcode";
import { joinUrl, Session } from "./session";
import { stopTexts } from "./stop-texts";

/** The popup that receives for a bookmarked page, which draws the overlay. */
export async function startRelay(main: HTMLElement, id: string) {
  document.title = "セミナー投影";
  const title = document.createElement("h2");
  const hint = document.createElement("p");
  title.textContent = "投影に接続中…";
  hint.textContent =
    "このウィンドウは開いたまま資料に戻ってください。閉じると投影が終了します。";
  main.append(title, hint);

  const canvas = document.createElement("canvas");
  await QRCode.toCanvas(canvas, joinUrl(id), { width: 176, margin: 3 });
  const code = canvas
    .getContext("2d")!
    .getImageData(0, 0, canvas.width, canvas.height);
  const project = (payload: object) =>
    window.opener?.postMessage({ type: "seminar-live", ...payload }, "*");

  const session = new Session(id);
  session.onReaction((emoji) => project({ emoji }));
  session.subscribe(({ online, room, stopped }) => {
    if (stopped) {
      project({ poll: null, code: null });
      title.textContent = stopTexts[stopped].title;
      hint.textContent = "このウィンドウは閉じてかまいません。";
      // Closing the popup also removes the overlay from the page.
      if (room && window.opener) window.close();
    } else if (!online) {
      title.textContent = room ? "再接続中…" : "投影に接続中…";
    } else if (room === null) {
      title.textContent = "セミナーが見つかりません";
      hint.textContent =
        "ブックマークを登録したブラウザで設定画面を開いてください。直らないときは、ブックマークを登録し直してください。";
    } else if (room) {
      title.textContent = window.opener
        ? "投影中"
        : "資料のページから起動してください";
      project({
        poll: room.poll?.visible ? room.poll : null,
        code: room.qr ? code : null,
      });
    }
  });
}
