# Scratch LANパッケージの配布と検証

[Scratch LANパッケージの案内](https://mc-remote.com/lan/scratch/)から公開b10のOS別ZIPを取得できます。ScratchとBridgeを各PCのlocalhostで動かします。利用者の操作は[ZIP内の案内](USER_GUIDE_ja.md)を参照してください。rc1の候補ZIPは検証中です。

箱庭からLANでの制作へつなぐ目的と導入・再開の設計は、knowledgeの[Scratch LANパッケージの設計](https://github.com/Naohiro2g/mc-remote-knowledge/blob/main/13-scratch-client/scratch-lan-package-design_ja.md)を正本とします。教材まで含めた対話の記録は[ローカル設計記録](LAN_EXPERIENCE_DESIGN_ja.md)にあります。

## 配布物を作る

開発用Linux環境で、Python 3、Git、npmとNode.js、依存のインストール済みcheckoutを使います。利用者のPCには同梱Node.jsだけが必要で、Python、npm、Dockerは要求しません。

リポジトリのルートから実行します。

```sh
npm ci
npm run tooling:artifacts
npm run tooling:release-manifest
npm run build
npm run local:test
npm run local:lint
npm run release-manifest:test
npm run release-manifest:lint
npm run local:build -- --os windows --arch x64 --commit <40桁のHEAD>
npm run local:build -- --os macos --arch arm64 --commit <40桁のHEAD>
npm run local:build -- --os linux --arch x64 --commit <40桁のHEAD>
```

出力先は`candidate/`です。未コミットの状態を手元で試す場合だけ`--allow-dirty`を追加します。このZIPはidentityにその状態を記録し、公開用の収集では拒否します。

Node.jsの版と公式archiveのSHA-256は[`local-runtime-lock.json`](../local-runtime-lock.json)で固定し、取得先は`mc-remote/local-inputs/`です。Bridgeは[`tooling-lock.json`](../tooling-lock.json)のOCIから`/app`のJavaScriptとwsを変更せず取り出します。x64／arm64の内容が一致し、ネイティブ依存が無いことを生成時に確認します。利用者はOCIを扱いません。

OS別ZIPは`mc-remote-scratch-LAN-<version>-<os>-<arch>.zip`です。内部は`mc-remote-scratch-LAN/<version>/`で、その直下には`start-mc-remote.*`、`README_ja.md`、`はじめに.html`、`NOTICE_ja.md`を置きます。`はじめに.html`はREADMEと同じ原稿から生成します。実行に必要なファイルは`data/`へまとめ、設定保存後の`settings.json`は1階層上の`mc-remote-scratch-LAN/settings.json`（親フォルダー名が一致せず`../settings.json`も無い直展開時は起動ファイルの隣）に保存します。ソースの所在と再構築方法はREADMEに含め、独立したSOURCE文書は置きません。Scratch、Bridge、WireScope、Node.js実行ファイル、identity、ライセンス本文と対応sourceは`data/`にあります。Node.jsのnpmなど、この構成に不要な実行物は同梱しません。Scratchのbuild入力のライセンスも収集します。

OS標準の展開でZIP名の外側フォルダーが増えても、初回は内側の`mc-remote-scratch-LAN`を`HOME/mc-remote/tools/`へコピーします（`2026-12-14-01`）。次版は新しい`<version>`フォルダーだけを同じ場所へ追加し、旧版は残します。親フォルダー名が`mc-remote-scratch-LAN`に一致するか既に`../settings.json`が存在する場合のみ`../settings.json`を使い（`Downloads/`等への直展開時は`./settings.json`へフォールバック）、`../settings.json`未作成時に兄弟の旧`<version>/settings.json`があれば初回起動時に引き継ぎます（`2026-12-27-02`、未知キーで停止しない互換を維持し、`lan_open`は非永続化）。

Windowsでは、ZIPを展開する前にファイルのプロパティの「許可する」にチェックしてから展開します。その後は`start-mc-remote.cmd`をダブルクリックします。ターミナルで起動する場合は、同じフォルダーをGit Bashで開いて`./start-mc-remote.cmd`を実行します。Smart App Controlをオフにする操作や管理者権限での起動は案内しません。配布物を取得する前にも分かるよう、この一手はRelease本文にも記載します（`2026-10-14-01`）。

WireScopeは同じtooling lockのZIPとdetached manifestを保持し、`data/wirescope/`へ配信用の各fileを収めます。両artifactのbytes／SHA-256、source commitと各assetのidentityを照合し、内容を変更せず同梱します。`data/wirescope/LICENSE`と`data/wirescope/NOTICE`も保持します。

生成済みsource mapとコピーされた素材から、配布に入るcodeとbuildだけの入力を分け、`data/licenses/review.json`へ記録します。本文不足のruntime依存は`license-overrides.json`で固定した本文・noticeを補います。取得元、commit、bytes、SHA-256を照合し、不足や破損があればZIP生成を止めます。buildだけの依存には本文未収容を明記します。ZIP内のbuild入力ライセンス本文は短い識別子のフォルダーに置き、元のnpm上の場所と保存先の対応は`data/licenses/build-inputs.json`に残します。元の135件と現在の入力の照合は[`LICENSE_REVIEW_ja.md`](LICENSE_REVIEW_ja.md)を参照してください。ライセンスの公開前確認事項はcandidateの固定だけで閉じません。

## 接続設定と終了

初回は設定ページを開き、接続先を保存して別タブでScratchを開きます。設定済みならランチャーが設定ページとScratchを順に開きます。ScratchのURLは`http://127.0.0.1:8601/editor/?extension=mcremote`です。設定ページは同じoriginのBroadcastChannelで開いているScratchを把握し、ボタンの連打でタブを追加せず、接続先を再保存してBridgeを再起動することもありません。前面への切り替えはブラウザの制御に従います。

localhostの設定ページは`http://127.0.0.1:8601/`、Bridgeは`ws://127.0.0.1:8602`、独立WireScopeは`http://127.0.0.1:8603/`です。既定ではすべて`127.0.0.1`だけにbindします。ホストPCの設定画面から「LANに公開する」をONにした場合のみ、Scratch配信（`8601`）と独立WireScope（`8603`）を`0.0.0.0`へホット切替し、オフラインSVG QRコードと物理LAN IPv4 URLを表示します。Bridge（`8602`）は常に`127.0.0.1`に留め、`8601`の`/ws?sandbox=<id>` Upgradeを内部Bridgeへ中継します（same-origin WS）。設定画面（`/`）と設定変更API（`/target`、`/lan-mode`等）はホストPCのloopbackアクセスのみに限定し、非loopbackからの`/`は`/editor/?extension=mcremote`へ誘導し、管理APIは`403`で拒否します。LAN公開時のruntime config（`schema_version: 2`）は`lan_http_mode: true`を付与し、別ポートの`wirescope_url`を返します。Scratchのruntime configへ別originの`wirescope_url`を渡し、接続後のminiから開きます。既存の開発配信とは別ポートです。

接続先を保存すると、Bridgeの接続先allowlist／既定値／TCPポートと、Scratchのruntime configが揃います。設定は`mc-remote-scratch-LAN/settings.json`（親フォルダー名が一致しない直展開時は起動ファイルの隣）へ接続先一覧だけ保存します。認証とペアリングは従来どおりMcRemoteが扱い、ブラウザに保存するtokenをランチャーへ移しません。接続先を変更する際はScratchのタブを閉じてから設定します。

HTTPのHost確認、設定POSTのOrigin確認、JSONの境界検証、公開する静的ファイルのdirectory制限を設けています。Ctrl+CはScratch／WireScopeの配信とBridgeを終了します。使用中ポートは起動エラーとして返し、既存サービスを停止しません。開発・模擬サーバー試験では`MCREMOTE_LOCAL_WEB_PORT`／`MCREMOTE_LOCAL_BRIDGE_PORT`／`MCREMOTE_LOCAL_WIRESCOPE_PORT`で別のlocalhostポートを指定できます。

## 最終ZIPを検証して、そのまま公開する

candidate workflowは、同じsourceから3 ZIPとsidecar identity、candidate manifestをActions artifactへ収容します。Windows 11 x64、macOS arm64、Linux x64で、取得・展開・初回起動・再起動・1台構成・LAN構成・警告・firewall・接続先・ペアリングを観察します。署名・公証の要否は結果で判断します。ライセンス確認はDECISION `2026-08-11-01`に従います。

公開workflowはZIPを再ビルドせず、coordinatorが凍結したActions artifact ID／digestから同じbytesを収集します。source commit、ownerの成功したcandidate workflow、外側artifact digest、candidate manifestと各ZIPのbytes／SHA-256を照合してからReleaseへ添付します。公開manifestは`mc-remote.release-manifest` v2、kind `https-file`、role `scratch-local`と`os`／`arch`です。既存のWireScope ZIP、detached manifest、contractsを含む全https-fileに、生のbytesとSHA-256を載せます。candidate側はkind `file`を維持します。

workflow dispatchでは`local_candidate_artifact_id`と`local_candidate_artifact_digest`を指定します。Release publishedイベントでの自動実行では、公開前に同じ値をrepository variables `SCRATCH_LOCAL_CANDIDATE_ARTIFACT_ID`／`SCRATCH_LOCAL_CANDIDATE_ARTIFACT_DIGEST`へ設定する必要があります。未指定・不一致なら、OCI公開前に収集で停止します。これらの値の設定、tag／Release操作はcoordinatorの公開許可後の作業です。

manifestの契約は[`release-manifest-lock.json`](../release-manifest-lock.json)で、Bridge／WireScopeのlockとは別に固定します。取得したschema、fixture、reference実装はGit管理外の`mc-remote/release-manifest/`へ置き、実行時にもbytesとSHA-256を照合します。schema versionでv1／v2を選んで文書全体を検査し、未知version、不正なv2、鍵の重複やrole内の混在を拒否します。baselineのScratch OCIは、roleが1件でkindが`oci`のものだけを利用します。変種の選択は明示したos／archが一致する1件に限り、別のOSへfallbackしません。

v2の形はDECISION `2026-10-07-09`で確定しています。共有fixtureのconsumer照合は`npm run release-manifest:test`で行います。McRemote／Stackの取り込みと公開の可否は、横断gateで確認します。

## 複数接続先（次版の実装案）

初回設定には、同じPCの「Minecraft」（127.0.0.1:25575）、「.NET箱庭」（127.0.0.1:25585）、「Python箱庭」（127.0.0.1:25525）を表示します。
設定画面で接続先の追加・削除、表示名・host・port・既定の変更ができ、Scratchの接続先メニューで選びます。
接続先が起動していなくても設定は保存できます。一覧の編集時はScratchのタブを閉じます。

各接続先には作成時のIDを持たせ、表示名やhost・portの編集では変更しません。画面で追加した接続先には新しいIDを発行します。
`settings.json`はtoolingの接続先一覧契約案（schema_version 1、default_target_id、targets）で保存します。
同じ一覧からScratch runtime config v2と、Bridgeの`BRIDGE_TARGETS_FILE`へ渡すファイルを生成します。
入力、query、移行の案は`CONNECTION_TARGETS_PROPOSAL_ja.md`を参照してください。

旧`{host, port}`の設定は、起動時にID=`local`、表示名=`Minecraft`の一件へ読み替えます。
既存の接続先に新しい接続先を勝手に追加せず、元のファイルも保存操作までは書き換えません。
新しいID方式では旧host単位のtokenをコピーせず、初回に接続先ごとの再ペアリングが必要です。
