# セミナー投影

資料を iframe で投影し、その上に参加者のリアクションや投票結果を表示できます。Void と Cloudflare Workers、SQLite ベースの Durable Objects で動作します。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/ts-76/seminar-live)

Cloudflare のセットアップ画面でビルドに `pnpm build`、デプロイに `pnpm run deploy` を指定してください。外部 API キーは不要です。公開すると URL を知る人は誰でも自分のセミナーを作れます。利用量はデプロイ先のアカウントに計上されます。

## 使い方

1. 次のどちらかで投影し、資料のタブだけを共有する。
   - **URL で投影** — 資料の HTTPS 埋め込み URL を反映し、投影画面を別タブで開く。
   - **開いているページに重ねる** — 設定画面の「セミナー投影」を PC のブックマークバーにドラッグする。資料のページでこのブックマークを選ぶと投影が始まり、もう一度選ぶと終了する。通信に使う小窓は開いたまま資料に戻る。小窓を閉じても終了できる。ページを再読み込みしたら再実行する。新しいセミナーを作成した場合は再登録する。
2. 参加用 URL を配布するか、QR コードを投影する。localhost は同じパソコンでのみ利用可能。スマホ参加には外部から開ける HTTPS 環境が必要。
3. 質問と選択肢を入力して投票を開始。受付中でも締め切り後でも結果を表示できる。次の投票で前の集計は画面から消える。

Void の WebSocket ルートがセミナー単位の Durable Object を生成する。接続中のリアクションは保存せず、設定・最新の集計・投票識別子と回答番号は保存する。自動削除は未実装。

管理キーは設定を開いたブラウザのローカルストレージに保存する。データ消去や新規セミナー作成で以前の管理権限を失う。参加リンクを知る人は資料 URL も取得できるので機密情報や認証情報を含めない。URL 投影は資料側が iframe 埋め込みを許可している場合に使える。ブックマークレットはブラウザがスクリプトやポップアップを制限している場合に動作しないことがある。投影先のサイトには参加用 ID が伝わるため、信頼できるサイトでのみ実行する。投票はブラウザごとの匿名回答で、本人確認や厳密な重複排除は行わない。

## ローカル開発

Node.js 24 と pnpm 12.21.0 を使います。

```sh
pnpm install --frozen-lockfile
pnpm dev --port 5179 --strictPort
```

http://localhost:5179/ を開きます。開発サーバー起動中に別のターミナルで `pnpm test` を実行すると、インストール済みの Google Chrome でテストできます。

## 検証と手動デプロイ

```sh
pnpm check
pnpm audit
pnpm build
pnpm run deploy --dry-run
pnpm run deploy
```

Void アプリは `app/` にあります。ルートの `wrangler.jsonc` からビルド済みの Worker と静的ファイルを配信します。WebSocket ルートを変更する際は `app/void.lock.json` とルートの Durable Objects 設定・マイグレーションの整合性を確認してください。

依存は公開後72時間を経たバージョンに限定し、直接依存を固定しています。依存パッケージのビルドスクリプトは許可していません。更新時は `pnpm-workspace.yaml` の設定とロックファイルの差分を確認してください。
