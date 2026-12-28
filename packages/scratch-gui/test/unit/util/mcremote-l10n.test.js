import fs from 'fs';
import path from 'path';

import mcremoteMessages from '../../../src/lib/mcremote-l10n';
import {initLocale, localesInitialState} from '../../../src/reducers/locales';

const SUPPORTED_LOCALES = [
    'ja', 'ja-Hira', 'it', 'es', 'fr', 'de',
    'nl', 'sv', 'pt-br', 'hi', 'zh-tw', 'zh-cn'
];

const extractBracketTokens = function (message) {
    return Array.from(
        message.matchAll(/\[([A-Z0-9_]+)\]/g),
        (...[match]) => match[1]
    ).sort();
};

const extractIcuTokens = function (message) {
    return Array.from(new Set(Array.from(
        message.matchAll(/\{([a-zA-Z0-9_]+)(?:\s*,|\})/g),
        (...[match]) => match[1]
    ))).sort();
};

describe('McRemote localization', () => {
    test('defines the same non-empty message keys across all 12 non-English target locales', () => {
        expect(Object.keys(mcremoteMessages)).toEqual(SUPPORTED_LOCALES);
        const jaKeys = Object.keys(mcremoteMessages.ja).sort();
        expect(jaKeys.length).toBe(268);

        for (const locale of SUPPORTED_LOCALES) {
            expect(Object.keys(mcremoteMessages[locale]).sort()).toEqual(jaKeys);
            for (const id of jaKeys) {
                const value = mcremoteMessages[locale][id];
                expect(typeof value).toBe('string');
                expect(value.trim().length).toBeGreaterThan(0);
            }
        }
    });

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

    test('covers every learner-facing message and preserves placeholders across all locales', () => {
        const extensionSource = fs.readFileSync(path.resolve(
            __dirname,
            '../../../../scratch-vm/src/extensions/scratch3_mcremote/index.js'
        ), 'utf8');
        const messageIds = Array.from(extensionSource.matchAll(/id: '(mcremote[^']+)'/g), (...[match]) => match[1])
            .filter((...[id]) => id !== 'mcremote.categoryName');
        const jaKeys = Object.keys(mcremoteMessages.ja);

        expect(messageIds.length).toBeGreaterThan(0);
        for (const locale of SUPPORTED_LOCALES) {
            for (const id of messageIds) {
                expect(Object.prototype.hasOwnProperty.call(mcremoteMessages[locale], id)).toBe(true);
            }
            for (const id of jaKeys) {
                if (id.startsWith('mcremote.')) {
                    expect(extractBracketTokens(mcremoteMessages[locale][id]))
                        .toEqual(extractBracketTokens(mcremoteMessages.ja[id]));
                } else {
                    expect(extractIcuTokens(mcremoteMessages[locale][id]))
                        .toEqual(extractIcuTokens(mcremoteMessages.ja[id]));
                }
            }
        }
    });

    test('formats coordinate axes with a spaced colon directly before their inputs in all locales', () => {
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
        for (const locale of SUPPORTED_LOCALES) {
            for (const id of coordinateMessageIds) {
                expect(mcremoteMessages[locale][id]).toMatch(/\bx :\[X(?:1)?\]/);
            }
        }
    });

    test('provides Easy Japanese kanji-free spaced translations for the Japanese Hiragana locale', () => {
        expect(mcremoteMessages['ja-Hira']).toMatchObject({
            'gui.extension.mcremote.description':
                'Minecraft の せかいと おたがいに つながり、' +
                'じどうで たてものを つくったり おんがくを ならしたり、イベントを うけとる。',
            'gui.menuBar.mcremoteConnection': 'せつぞくさき',
            'gui.mcremote.wireScope.statusDisconnected': 'まだ つながって いません',
            'gui.mcremote.wireScope.statusPairing': 'ペアリング まち',
            'gui.mcremote.wireScope.connectButton': 'せつぞくする',
            'gui.mcremote.wireScope.switchButton': 'きりかえる',
            'gui.mcremote.wireScope.forgetButton': 'ほぞんした ペアリングを けす',
            'gui.mcremote.server.unity': '.NET はこにわ',
            'mcremote.connect': 'せつぞくする',
            'mcremote.particleReceiver.self': 'じぶんだけ',
            'mcremote.soundReceiver.self': 'じぶんだけ',
            'mcremote.setDimension': 'たてものを つくる せかいを [DIMENSION] にする',
            'mcremote.setBuildMode':
                'たてもの モードを [MODE] にする（TRACE の まちじかん [TRACE_DELAY] びょう）',
            'mcremote.flushBuildCommands': 'おくった ブロック おきが おわるまで まつ',
            'mcremote.playerDirection': 'プレイヤーの むき [AXIS]',
            'mcremote.setPlayerDirection': 'プレイヤーの むきを x[X]  y[Y]  z[Z] にする',
            'mcremote.entityDirection': 'エンティティ [HANDLE] の むき [AXIS]',
            'mcremote.setEntityDirection': 'エンティティ [HANDLE] の むきを x[X]  y[Y]  z[Z] にする',
            'mcremote.strikeLightning': 'かみなりを x :[X]  y :[Y]  z :[Z] に おとす'
        });
        expect(mcremoteMessages['ja-Hira']['gui.extension.mcremote.description']).toContain('Minecraft');
        for (const message of Object.values(mcremoteMessages['ja-Hira'])) {
            expect(message).not.toMatch(/[\u3400-\u9fff]/u);
        }
    });

    test('merges Scratch and McRemote messages into every supported non-English locale', () => {
        for (const locale of SUPPORTED_LOCALES) {
            const localeState = initLocale(localesInitialState, locale);

            expect(localeState.locale).toBe(locale);
            expect(localeState.messages['mcremote.connect']).toBe(mcremoteMessages[locale]['mcremote.connect']);
        }
        const jaHiraState = initLocale(localesInitialState, 'ja-Hira');
        expect(jaHiraState.messages['gui.menuBar.edit']).toBe('へんしゅう');
        expect(jaHiraState.messages['gui.extensionLibrary.chooseAnExtension']).toBe('かくちょうきのうをえらぶ');
    });
});
