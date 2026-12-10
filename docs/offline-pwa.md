# オフライン版の組み立てと検証

公開先には、従来の URL 移行用 overlay と不要なモーションの削除を反映した後で `node game/scripts/build-pwa.mjs site` を実行する。公開先ワークフローの変更例を同じフォルダの `offline-pwa-pages.patch` に置いた。生成対象は配布ディレクトリだけで、開発用台本・検証用データベースは入らない。固定した npm パッケージからライセンスとフォントを配布する。アイコンの差し替え先は `images/pwa/`。

## ブラウザ検証

開発用リポジトリのルートで実行する。公開用のリポジトリは別ディレクトリに取得する。

```sh
npm ci
npm install --no-save --package-lock=false playwright
git clone https://github.com/pactforge-studio/monster-rpg-ver8 ../pwa-deployment
node scripts/assemble-pwa-preview.mjs ../pwa-deployment ../pwa-test-site
node scripts/test-pwa-browser.mjs ../pwa-test-site
node scripts/test-pwa-update-title-browser.mjs ../pwa-test-site
```

`test-pwa-update-title-browser.mjs` は、診断の「最新の状態へ更新」の結果表示と、更新待ちのまま再起動した直後にタイトルを素早く押しても約3秒で進めることを確かめる。

全国配布前の受信側は Sites v16・マイグレーション 0007。旧アプリ用の送信形式も受理する。移行順は受信側を先にする。受信側の保存・公開は別操作。実機で使うテスト用サーバーは同一端末内で送信IDの種類別件数だけを数え、本番の受信サービスに送信しない。

## Galaxy 実機

作業報告と同じフォルダの実機用 ZIP を展開する。Python 3 が動く Chromebook では `python3 pwa-device-server.py` を実行し、USB 接続と `adb reverse tcp:8765 tcp:8765` で Galaxy の Chrome から `http://localhost:8765/monster-rpg-ver8/` を開く。Android 側で Python を使う場合はサーバーを端末上で起動して同じ URL を開く。既存の本番セーブはこのテストに使われない。

1. 新規プロフィールで開く。設定で合計容量が表示されれば初回保存完了。Chrome のインストールを選ぶ。
2. 「すべてダウンロード」を一度中断し、続きから「保存済み」まで進める。機内モードにしてアプリを完全に終了し、ホームのアイコンから起動する。PC 経由なら通信断テスト中は USB も外す。端末内でサーバーを起動した場合は、保存後にサーバーを停止してから再起動を試す。
3. 圏外で設定と診断、漂流記録（解放済みの場合）、BGM、ホームのモーションと戦闘を確認する。シークはhttp://localhost:8765/monster-rpg-ver8/js/pwa-device-media.html で再生位置を前後に変える。
4. 意見箱に10文字以上のテスト文を送ってお礼を確認する。通信を戻し（USB 経由なら再接続、端末内ならサーバーも再開）、前面に戻して設定の未送信が消えること、`http://localhost:8765/device-results` で feedback が1増えることを確認する。

自動テストが通っても、この実機確認を済ませるまで公開PRを作成しない。
