# 霧の灯台（Vercel版）

ブラウザで遊べる短いRPG。URLを開くだけで遊べて、アカウントは不要です。
「自分の敵をつくる」で作った敵は、サーバー（Upstash Redis）に保存され、ほかのプレイヤーのゲームにも出てきます。

## ファイル
- `index.html` … ゲーム本体
- `api/enemies.js` … みんなの敵を保存・配信するAPI（GET で一覧、POST で登録。1台につき1体）

## 公開手順
1. Vercel の「Add New → Project」でこのリポジトリを Import し、そのまま Deploy
2. プロジェクトの Storage タブ → Upstash（Redis）を作成して、このプロジェクトに Connect
3. Deployments から Redeploy（環境変数 `KV_REST_API_URL` / `KV_REST_API_TOKEN` が反映される）
4. `〇〇.vercel.app` のURLを共有

Storage をつなぐ前でもゲームは遊べます（敵の共有だけオフ扱いになります）。
