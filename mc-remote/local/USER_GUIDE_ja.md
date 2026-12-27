# mc-remote Scratchを自分のワールドで使う

最新版の案内とOS別ZIPは[Scratch LANパッケージの案内](https://mc-remote.com/lan/scratch/)をご覧ください。

ZIPを展開して起動し、接続先を設定します。ScratchのWireScope miniにある「接続する」ボタンを押して接続先でペアリングしたら、「チャットに [こんにちは] と言う」ブロックで動作を確かめます。展開と起動は、下のOS別の手順に従ってください。

## OS別の展開と起動

### Windows

1. **展開する前に**ZIPを右クリックして「プロパティ」を開き、「全般」タブの「許可する」にチェックして「適用」を押します。
2. ZIPを展開し、内側の`mc-remote-scratch-LAN`フォルダーをホームフォルダーの`mc-remote/tools`へコピーします（`mc-remote`と`tools`が無ければ作ります）。
3. 版番号のフォルダーで`はじめに.html`を開き、`start-mc-remote.cmd`をダブルクリックします。Git Bashを使う場合は同じフォルダーで`./start-mc-remote.cmd`を実行します。

### macOS

1. ZIPを展開し、`mc-remote-scratch-LAN`フォルダーをホームフォルダーの`mc-remote/tools`へコピーします（`mc-remote`と`tools`が無ければ作ります）。
2. 版番号のフォルダーで`はじめに.html`を開き、`start-mc-remote.command`をダブルクリックします。
3. 開発元を確認できないという警告が出たら警告の窓を閉じ、「システム設定」→「プライバシーとセキュリティ」で「このまま開く」を押します。確認の窓でもう一度「このまま開く」を押し、管理者のパスワードを入力します。[Appleの案内](https://support.apple.com/ja-jp/102445)も参照してください。

### Linux

1. ZIPを展開し、`mc-remote-scratch-LAN`フォルダーをホームフォルダーの`mc-remote/tools`へコピーします（`mc-remote`と`tools`が無ければ作ります）。
2. 版番号のフォルダーで`はじめに.html`を開きます。Ubuntuのファイルマネージャーでは`start-mc-remote.sh`を右クリックして「プログラムとして実行」を選びます。端末からは`./start-mc-remote.sh`でも起動できます。権限不足のエラーが出た場合は、`chmod u+x start-mc-remote.sh data/runtime/bin/node`を実行してから再度起動してください。

## 最初の接続

1. 初回は[設定ページ](http://127.0.0.1:8601/)で接続先の一覧を確認し、「設定を保存する」→「改造版のScratchを開く」を押します。初期の一覧は「Minecraft」（127.0.0.1:25575）、「.NET箱庭」（127.0.0.1:25585）、「Python箱庭」（127.0.0.1:25525）です。別のPCを使う場合はhostを変更します。
2. Scratchの接続先メニューで使うサーバーを選び、WireScope miniの「接続する」ボタンを押します。WireScope miniにペアリングコマンドが表示されたら、接続先のチャットで実行します。
3. 接続できたら「チャットに [こんにちは] と言う」ブロックをクリックし、接続先のチャットに文字が出ることを確かめます。

ダウンロードしたScratch作品（`.sb3`）は、開いているScratchの画面へドラッグ＆ドロップして読み込めます。今の作品をブラウザへ保存してから切り替わります。ファイルをダブルクリックして開く方式には対応していません。

Minecraftサーバーの準備は[McRemoteのクイックスタート](https://github.com/Naohiro2g/McRemote#readme)を参照してください。サーバーを起動して、そのワールドに参加してからペアリングします。

## 展開後の置き場所と更新

WindowsでZIPをそのまま展開すると、ZIPと同じ名前のフォルダーができ、その中に`mc-remote-scratch-LAN`があります。初回は**内側の`mc-remote-scratch-LAN`**をホームフォルダーの`mc-remote/tools`へコピーします（`mc-remote`と`tools`が無ければ作ります）。次の版では、その中の**新しい版番号のフォルダー**だけを、既存の`mc-remote/tools/mc-remote-scratch-LAN`へコピーします。

```text
ダウンロードフォルダー/
└─ mc-remote-scratch-LAN-<version>-windows-x64/  ← 展開でできた外側のフォルダー
   └─ mc-remote-scratch-LAN/                     ← 初回はこれをコピー
      └─ <version>/                              ← 更新時はこれをコピー

ホームフォルダー/
└─ mc-remote/
   └─ tools/
      └─ mc-remote-scratch-LAN/
         ├─ settings.json  ← 接続先の設定（版をまたいで引き継ぐ）
         ├─ <旧版>/
         └─ <新版>/
```

前の版を`HOME/mc-remote/mc-remote-scratch-LAN/`（`tools`の無い位置）に置いている場合でもそのまま動きます。今後増える箱庭ツールと自分の作品（`mc-remote/projects`）を分けて整理しやすいよう、旧版の起動画面を終了してから`mc-remote-scratch-LAN`ごと`mc-remote/tools/`へ移す形をおすすめします。

更新するときは旧版の起動画面を終了してから新版を起動します。動作を確かめるまでは旧版を残してください。接続先の設定（`settings.json`）は`mc-remote-scratch-LAN`フォルダー直下に保存され、新版でも自動で引き継がれます。旧版のフォルダー内に`settings.json`がある場合も、新版の初回起動時に自動で読み込んで引き継ぐため、動作確認後は旧版のフォルダーを丸ごと削除できます。`<version>`フォルダーだけを`Downloads/`等へ直接展開した場合は、親フォルダーを汚さないよう起動ファイルの隣の`settings.json`を使います。Scratchの作品は、同じブラウザで同じ`127.0.0.1:8601`を使う限り、そのブラウザに残ります。単一接続先方式の旧版から更新した場合は、接続先ごとにもう一度ペアリングしてください。旧形式（`host`・`port`のみ）の`settings.json`は一件の接続先として読み込み、親フォルダー直下へ引き継ぐ場合以外は設定を保存するまで元のファイルを書き換えません。

## このPCだけで使う

ScratchとMinecraftサーバーを同じPCで動かします。接続先は`127.0.0.1`、McRemoteのポートは通常`25575`です。

## Minecraft・.NET箱庭・Python箱庭を同じPCで使い分ける

各サーバーを別々に起動します。MinecraftのMcRemoteは通常25575、.NET箱庭は通常25585、Python箱庭は通常25525を使い、同じポートにしません。Scratchの接続先メニューで選んだ先だけへ接続します。それぞれでペアリングが必要です。

## LANに公開する（iPad・Chromebook・別PCのブラウザから使う）

1台のホストPCで`Scratch LAN`を起動し、設定ページ（`http://127.0.0.1:8601/`）の「LANに公開する」をONにすると、同じLAN内のiPad・Chromebook・別PCのブラウザからQRコードまたは`http://<ホストPCのIP>:8601/`で開けます（インターネット接続なしでも利用可。`.NET箱庭 LAN`のUnity Webアプリは別入口`http://<ホストPCのIP>:8701/`）。

- 生徒・参加者端末が`http://<ホストPCのIP>:8601/`を開くと、設定画面は出ず直接Scratchのエディターへ入ります。接続先の変更やLAN公開の切替は、ホストPC自身の`http://127.0.0.1:8601/`からのみ操作できます。
- 初めてONにするとき、OSのファイアウォール確認が出る場合があります（Windowsで「パブリック ネットワーク」と判定された場合も受信許可が必要です）。校内Wi-Fiで端末間通信が遮断されている場合（AP isolation等）は、授業用のWi-Fiルーター／APを持ち込んで同じLANへ接続します。
- 生徒のブラウザ端末から使うポートはTCP `8601`（Scratch＋`/ws`中継）と`8603`（独立WireScope）です（`.NET箱庭 LAN`併用時は`8701`も使用）。
- 複数回使う場合はホストPCのIP固定またはDHCP固定割当と、各端末でのURLブックマークを推奨します。
- 平文HTTP（`http://<ホストPCのIP>:8601`）ではブラウザ仕様上、カメラ・マイク・音声認識・`navigator.clipboard`（コピーボタン等は代替方式または手入力）・`storage.persist()`・File System Access APIは利用できません。共有端末や授業での作品保存・提出には、通常の`.sb3`ダウンロード保存と各校のファイル共有・LMS等を使ってください。

## LANの別のPCにあるサーバーへ接続する

Scratchを使う各PCでZIPを展開し、起動します。接続先にはサーバー役PCのIPアドレスまたはホスト名を入力します。サーバー役PCではMcRemoteのTCPポート（通常25575）へLANから接続できるようにします。Minecraftへ参加するためのポートとは別です。

## 次回の起動と終了

- 版番号のフォルダーにあるOS用の起動ファイルを実行します。Linuxではダブルクリックするとテキストエディターが開く場合があるため、上の方法で起動してください。
- 起動したターミナル画面は閉じてはいけません。終了するには、その画面でCtrl+Cを押します。
- 次回からは保存した接続先を使い、mc-remote拡張機能入りのScratchを直接開きます。設定ページも別タブで開きます。どのタブが前面に出るかはブラウザの設定によります。
- [設定ページ](http://127.0.0.1:8601/)の「Scratchに戻る」は開いているタブへ戻り、Scratchを再読み込みしません。ブラウザがタブの切り替えを許可しない場合は、タブを選んでください。
- 一覧から別の接続先へつなぐときはScratchの接続先メニューで選びます。一覧そのものを編集するときは、作業中の作品を必要に応じて保存し、Scratchのタブを閉じます。設定ページで表示名・host・port・既定の編集、追加・削除を行い、「設定を保存する」を押してから「改造版のScratchを開く」を押してください。
- 起動ファイルだけを移動せず、`data/`と同じフォルダーに置いたまま使ってください。Windowsでは起動ファイルへのショートカットを作れます。フォルダー全体は移動できます。フォルダーをエクスプローラーの「クイックアクセス」にピン留めすると、次回見つけやすくなります。
- 「アドレスが使用中」などのエラーが出たら、すでに起動している同じセットを確認してください。

認証情報はScratchを開いたブラウザに保存されます。同じブラウザで次回使う場合は、ペアリング済みの接続を再利用できます。共用のPCなどで別のプレイヤーに切り替えるときは、WireScope miniの「保存したペアリングを消す」を押してから「接続する」でペアリングし直せます。

ランチャーが動いている間は、`http://127.0.0.1:8601/editor/?extension=mcremote`をブックマークして直接開けます。接続先は保存済みの設定を使います。

## 通信を見る

WireScope miniの「接続する」ボタンを押してペアリングまたは接続が始まると、WireScope miniが自動で開きます。接続後は「WireScopeを開く」を押すと、独立した画面に通信が表示されます。WireScopeもこのセットに含まれ、ランチャーと一緒に起動・終了します。

## 初回のOS警告

- macOSの開発元確認の警告: 上の「macOS」の手順3に従います。
- WindowsのSmartScreenで未認識のアプリと表示された場合: 「詳細情報 → 実行」を選べる場合があります。組織の管理設定によっては選べません。[Microsoftの案内](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)を参照してください。
- WindowsのSmart App Controlによるブロックは、SmartScreenとは別です。試作では、ダウンロードしたZIPをそのまま展開した場合はダブルクリックがブロックされ、**展開前にZIPのプロパティで「許可する」にチェック**した場合は通常権限で起動できました。Smart App Controlをオフにする操作や「管理者として実行」は、この案内の手順に含めません。ブロックが続く場合は警告の文面を記録して報告してください。[Smart App Controlの案内](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions)を参照してください。

2026年10月の試作ZIPでは、macOSで「このまま開く」を選んだ後、2回目からダブルクリックだけで起動し、接続、最初のチャット命令、再起動後の再接続まで確認しました。Windowsでは上記の「許可する」を展開前に選ぶ経路で、Smart App Controlをオンのままダブルクリック起動を確認しました。公開するZIPでの取得から接続までの確認はpre-releaseで行います。

## 配布物の情報

このZIPはScratch、Bridge、WireScope、Node.js実行環境を含みます。Docker、Node.jsの別途インストール、証明書の設定は不要です。Minecraft本体、Paper、McRemoteプラグインは含みません。

版番号のフォルダーには起動ファイル、この案内、ブラウザで読める`はじめに.html`、`NOTICE_ja.md`があります。実行に必要なファイルは`data/`にまとめています。

版と入力は`data/identity.json`、ライセンスは`NOTICE_ja.md`と`data/licenses/`、対応するソースは以下を参照してください。

## ソースとライセンス

Scratchとランチャーの対応ソースは`data/source/scratch-source.tar.gz`に同梱しています。`npm ci`、`npm run build`で再構築できます。Bridge、WireScope、Node.jsの固定ソースは続くリンクを参照してください。ライセンスと著作権表示は`NOTICE_ja.md`から確認できます。
