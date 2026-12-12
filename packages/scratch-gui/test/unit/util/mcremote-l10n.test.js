import fs from 'fs';
import path from 'path';

import mcremoteMessages from '../../../src/lib/mcremote-l10n';
import {initLocale, localesInitialState} from '../../../src/reducers/locales';

describe('McRemote Japanese localization', () => {
    test('covers the extension, connection, blocks, picker, and WireScope mini', () => {
        expect(mcremoteMessages.ja).toMatchObject({
            'gui.extension.mcremote.description':
                'Minecraft世界と双方向でつながり、自動建築や自動演奏をしたり、イベントを感知する。',
            'gui.menuBar.mcremoteConnection': '接続先',
            'gui.mcremote.blockPicker.statusCurrent': '取得済み — {version} · {source} · {hash}',
            'gui.mcremote.blockPicker.statusNotAcquired':
                '未取得 — 接続先につなぐとブロックを選べます。',
            'gui.mcremote.blockPicker.statusUnavailable':
                '利用不可 — 接続先からカタログを取得できませんでした。',
            'gui.mcremote.wireScope.statusPairing': 'ペア待ち',
            'gui.mcremote.wireScope.connectButton': '接続する',
            'gui.mcremote.wireScope.switchButton': '切り替える',
            'gui.mcremote.wireScope.forgetButton': '保存したペアリングを消す',
            'mcremote.connect': '接続する',
            'mcremote.particleReceiver.self': '自分だけ',
            'mcremote.soundReceiver.self': '自分だけ',
            'mcremote.connectionDisabled': 'このページでは 接続先への接続が無効です。',
            'mcremote.setBuildMode': '建築モードを [MODE] にする（TRACEの待ち時間 [TRACE_DELAY] 秒）',
            'mcremote.flushBuildCommands': '送ったブロック設置が終わるまで待つ',
            'mcremote.setBuildOrigin': '建築原点 (x, y, z) を[X],  0,  [Z]にする',
            'mcremote.setBlock': 'x :[X]  y :[Y]  z :[Z] に ブロックID [BLOCK] 状態 [STATE] を置く [PICKER]',
            'mcremote.getSign': '看板 x :[X]  y :[Y]  z :[Z] の情報',
            'mcremote.setSign': '看板 x :[X]  y :[Y]  z :[Z] の[FACE]を [LINE0] [LINE1] [LINE2] [LINE3] にする',
            'mcremote.playerDirection': 'プレイヤーの向き [AXIS]',
            'mcremote.setPlayerDirection': 'プレイヤーの向きを x[X]  y[Y]  z[Z] にする',
            'mcremote.entityDirection': 'エンティティ [HANDLE] の向き [AXIS]',
            'mcremote.setEntityDirection': 'エンティティ [HANDLE] の向きを x[X]  y[Y]  z[Z] にする',
            'mcremote.strikeLightning': '雷を x :[X]  y :[Y]  z :[Z] に落とす',
            'mcremote.buildMode.trace': 'TRACE（過程）',
            'gui.mcremote.error.invalidTraceDelay': 'TRACEの待ち時間は0秒から2秒の数値にしてください。',
            'gui.alerts.mcremoteBuildCompletionUnknown':
                '送信した建築コマンドの結果を確認できません。やり直す前にワールドを確認してください。',
            'gui.alerts.mcremoteServerBackpressure':
                'mc-remoteサーバーが混み合い、この操作を受け付けませんでした。少し待って、もう一度試してください。'
        });
    });

    test('covers every learner-facing message declared by the McRemote VM extension', () => {
        const extensionSource = fs.readFileSync(path.resolve(
            __dirname,
            '../../../../scratch-vm/src/extensions/scratch3_mcremote/index.js'
        ), 'utf8');
        const messageIds = Array.from(extensionSource.matchAll(/id: '(mcremote[^']+)'/g), (...[match]) => match[1])
            .filter((...[id]) => id !== 'mcremote.categoryName');

        expect(messageIds.length).toBeGreaterThan(0);
        for (const locale of ['ja', 'ja-Hira']) {
            for (const id of messageIds) {
                expect(Object.prototype.hasOwnProperty.call(mcremoteMessages[locale], id)).toBe(true);
            }
        }
    });

    test('formats coordinate axes with a spaced colon directly before their inputs in Japanese', () => {
        const coordinateMessageIds = [
            'mcremote.setBlock',
            'mcremote.setBlocks',
            'mcremote.getBlock',
            'mcremote.getBlocks',
            'mcremote.getHeight',
            'mcremote.getHeightBelow',
            'mcremote.getSign',
            'mcremote.setSign',
            'mcremote.updateSignLine',
            'mcremote.spawnParticle',
            'mcremote.spawnEntity',
            'mcremote.playSound',
            'mcremote.playBlockSound',
            'mcremote.strikeLightning',
            'mcremote.setPlayerPos',
            'mcremote.setPlayerPose',
            'mcremote.setPlayerXYZ'
        ];
        for (const locale of ['ja', 'ja-Hira']) {
            for (const id of coordinateMessageIds) {
                expect(mcremoteMessages[locale][id]).toMatch(/\bx :\[X(?:1)?\]/);
            }
        }
    });

    test('provides kanji-free translations for the Japanese Hiragana locale', () => {
        expect(mcremoteMessages['ja-Hira']).toMatchObject({
            'gui.extension.mcremote.description':
                'まいんくらふとのせかいと、そうほうこうでつながり、じどうけんちくや、じどうえんそうをしたり、イベントをかんじとる。',
            'gui.menuBar.mcremoteConnection': 'せつぞくさき',
            'gui.mcremote.wireScope.statusDisconnected': 'まだ、せつぞくまえ',
            'gui.mcremote.wireScope.statusPairing': 'ペアリングまち',
            'gui.mcremote.wireScope.connectButton': 'せつぞくする',
            'gui.mcremote.wireScope.switchButton': 'きりかえる',
            'gui.mcremote.wireScope.forgetButton': 'ほぞんしたペアリングをけす',
            'mcremote.connect': 'せつぞくする',
            'mcremote.particleReceiver.self': 'じぶんだけ',
            'mcremote.soundReceiver.self': 'じぶんだけ',
            'mcremote.setDimension': 'けんちくするじげんを [DIMENSION] にする',
            'mcremote.setBuildMode':
                'けんちくモードを [MODE] にする（TRACEのまちじかん [TRACE_DELAY] びょう）',
            'mcremote.flushBuildCommands': 'おくったブロックせっちがおわるまでまつ',
            'mcremote.playerDirection': 'プレイヤーのむき [AXIS]',
            'mcremote.setPlayerDirection': 'プレイヤーのむきを x[X]  y[Y]  z[Z] にする',
            'mcremote.entityDirection': 'エンティティ [HANDLE] のむき [AXIS]',
            'mcremote.setEntityDirection': 'エンティティ [HANDLE] のむきを x[X]  y[Y]  z[Z] にする',
            'mcremote.strikeLightning': 'かみなりを x :[X]  y :[Y]  z :[Z] におとす'
        });
        for (const message of Object.values(mcremoteMessages['ja-Hira'])) {
            expect(message).not.toMatch(/[\u3400-\u9fff]/u);
        }
    });

    test('merges Scratch and McRemote messages into the Japanese Hiragana locale', () => {
        const localeState = initLocale(localesInitialState, 'ja-Hira');

        expect(localeState.locale).toBe('ja-Hira');
        expect(localeState.messages['gui.menuBar.edit']).toBe('へんしゅう');
        expect(localeState.messages['gui.extensionLibrary.chooseAnExtension']).toBe('かくちょうきのうをえらぶ');
        expect(localeState.messages['mcremote.connect']).toBe('せつぞくする');
    });
});
