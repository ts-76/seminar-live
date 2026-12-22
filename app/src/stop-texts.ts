import type { StopReason } from "../messages";

export const stopTexts: Record<StopReason, { title: string; body: string }> = {
  ended: {
    title: "セミナーは終了しました",
    body: "ご参加ありがとうございました。再開の案内があったら、開き直してください。",
  },
  operator: {
    title: "このセミナーは停止されています",
    body: "運営者が接続を停止しました。設定と結果は残っています。再開されたら、このページを開き直してください。",
  },
  deleted: {
    title: "このセミナーは削除されました",
    body: "運営者が設定と結果を削除しました。",
  },
};
