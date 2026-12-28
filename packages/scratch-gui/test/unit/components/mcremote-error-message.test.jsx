import React from 'react';
import {fireEvent, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import {IntlProvider} from 'react-intl';
import {renderWithIntl} from '../../helpers/intl-helpers.jsx';
import messages from '../../../src/lib/mcremote-l10n';
import ErrorMessage from '../../../src/components/wire-scope-panel/mcremote-error-message';

const renderError = error => renderWithIntl(<ErrorMessage
    error={error}
    server={{name: 'mc-remote-unity-sandbox', version: '2321.3.0'}}
/>, {locale: 'ja', messages: messages.ja});

test.each([
    'mc-remote-unity-sandbox',
    'mc-remote-dotnet-sandbox'
])('explains unsupported methods for %s without guessing unrelated server names', serverName => {
    renderWithIntl(<ErrorMessage
        error={{code: -32601, method: 'player.setPos', message: 'Method not found'}}
        server={{name: serverName, version: '2321.3.0'}}
    />, {locale: 'ja', messages: messages.ja});
    expect(screen.getByText(/\.NET箱庭.*使えません/)).toBeInTheDocument();
    expect(screen.getByText(/プレイヤーを移動する/)).toBeInTheDocument();
    expect(screen.getByText('player.setPos')).toBeInTheDocument();
});

test('keeps non-dotnet server names verbatim on unsupported methods', () => {
    renderWithIntl(<ErrorMessage
        error={{code: -32601, method: 'events.poll', message: 'Method not found'}}
        server={{name: 'mini-sandbox-prototype', version: '0.1.0'}}
    />, {locale: 'ja', messages: messages.ja});
    expect(screen.getByText(/mini-sandbox-prototype.*使えません/)).toBeInTheDocument();
});

test.each([
    ['en', 'mc-remote-unity-sandbox', /\.NET sandbox/],
    ['en', 'mc-remote-dotnet-sandbox', /\.NET sandbox/],
    ['ja-Hira', 'mc-remote-unity-sandbox', /\.NET はこにわ/],
    ['ja-Hira', 'mc-remote-dotnet-sandbox', /\.NET はこにわ/]
])('uses the .NET sandbox label for %s on %s unsupported method errors',
    (locale, serverName, expected) => {
        renderWithIntl(<ErrorMessage
            error={{code: -32601, method: 'player.setPos', message: 'Method not found'}}
            server={{name: serverName, version: '2321.3.0'}}
        />, {locale, messages: messages[locale]});
        expect(screen.getByText(expected)).toBeInTheDocument();
    });

test('shows requested and maximum block counts', () => {
    renderError({reason: 'block_count_limit_exceeded', data: {limit: 32768, requested: 40000}});
    expect(screen.getByText(/40,000.*32,768/)).toBeInTheDocument();
});

test('explains height bounds with the offending absolute point', () => {
    renderError({reason: 'out_of_bounds',
        data: {bounds: {y_min: -64, y_max: 319},
            violating: {x: 10, y: 320, z: 10}}});
    expect(screen.getByText(/320.*−?64.*319/)).toBeInTheDocument();
    expect(screen.getByText(/絶対座標/)).toBeInTheDocument();
});

test('keeps fractional build-range coordinates', () => {
    renderError({reason: 'build_range_exceeded',
        data: {bounds: {center: {x: 200, z: 200}, build_range: 50},
            violating: {x: 251.5, y: 64, z: 200}}});
    expect(screen.getByText(/251.5/, {selector: 'p'})).toBeInTheDocument();
    expect(screen.getByText(/±50/)).toBeInTheDocument();
});

test.each([
    ['invalid_build_mode', '建築モードは DEBUG、TRACE、FAST から選んでください。'],
    ['invalid_trace_delay', 'TRACEの待ち時間は0秒から2秒の数値にしてください。'],
    ['height_not_found', '地面が見つかりません。'],
    ['catalog_unavailable', 'カタログを取得できません。接続先への接続を確認して、もう一度実行してください。']
])('explains %s in the mini', (reason, explanation) => {
    renderError({reason});
    expect(screen.getByText(explanation)).toBeInTheDocument();
});

test('copies the cause, server info, target, and JSON together', async () => {
    const clipboard = {writeText: jest.fn().mockResolvedValue(null)};
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: clipboard});
    try {
        renderWithIntl(
            <ErrorMessage
                error={{
                    method: 'player.setDirection',
                    origin: 'server',
                    code: -32602,
                    reason: 'zero_direction',
                    data: {violating: {x: 0, y: 0, z: 0}}
                }}
                hello={{
                    protocol: '24.0.0',
                    mc_version: '26.3',
                    server: {name: 'McRemote', version: '2400.0.0'}
                }}
                target="Minecraft - minecraft"
            />,
            {locale: 'ja', messages: messages.ja}
        );
        fireEvent.click(screen.getByText('エラーの詳細'));
        fireEvent.click(screen.getByRole('button', {name: 'コピー'}));
        await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledTimes(1));
        const copied = clipboard.writeText.mock.calls[0][0];
        expect(copied).toContain('向きの x・y・z のうち、少なくとも1つを0以外にしてください。');
        expect(copied).toContain('外れた地点（世界の絶対座標）：x=0、y=0、z=0。');
        expect(copied).toContain('method: player.setDirection');
        expect(copied).toContain('origin: server');
        expect(copied).toContain('server: McRemote / 2400.0.0 (protocol 24.0.0, mc 26.3)');
        expect(copied).toContain('target: Minecraft - minecraft');
        expect(JSON.parse(copied.slice(copied.indexOf('\n\n') + 2))).toEqual({
            code: -32602,
            reason: 'zero_direction',
            data: {violating: {x: 0, y: 0, z: 0}}
        });
    } finally {
        delete navigator.clipboard;
    }
});

test.each([
    ['ja', messages.ja, /保存したペアリングを消す.*接続する/],
    ['ja-Hira', messages['ja-Hira'], /ほぞんした ペアリングを けす.*せつぞくする/],
    ['de', messages.de, /Gespeicherte Kopplung vergessen.*Verbinden/],
    ['zh-tw', messages['zh-tw'], /清除已儲存的配對.*連線/],
    ['en', messages.en, /Forget saved pairing.*Connect/]
])('explains how to forget a previous player token on permission_denied (%s)', (locale, localeMessages, expected) => {
    renderWithIntl(<ErrorMessage
        error={{code: -32000, method: 'world.setBlock', reason: 'permission_denied'}}
    />, {locale, messages: localeMessages});
    expect(screen.getByText(expected)).toBeInTheDocument();
});

test('redacts private endpoints while keeping public hostnames when copying errors', async () => {
    const clipboard = {writeText: jest.fn().mockResolvedValue(null)};
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: clipboard});
    try {
        const {rerender} = renderWithIntl(
            <ErrorMessage
                error={{method: 'world.setBlock', origin: 'server', code: -32000, reason: 'out_of_bounds'}}
                hello={{protocol: '24.0.0', mc_version: '26.3', server: {name: 'McRemote', version: '2400.2.0'}}}
                target="192.168.1.50:25575 (configured: localhost:25575)"
            />,
            {locale: 'ja', messages: messages.ja}
        );
        fireEvent.click(screen.getByText('エラーの詳細'));
        fireEvent.click(screen.getByRole('button', {name: 'コピー'}));
        await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledTimes(1));
        const privateCopy = clipboard.writeText.mock.calls[0][0];
        expect(privateCopy).toContain('target: [REDACTED] (configured: [REDACTED])');
        expect(privateCopy).not.toContain('192.168.1.50');
        expect(privateCopy).not.toContain('localhost');
        expect(privateCopy).not.toContain('25575');

        rerender(
            <IntlProvider
                locale="ja"
                messages={messages.ja}
            >
                <ErrorMessage
                    error={{method: 'world.setBlock', origin: 'server', code: -32000, reason: 'out_of_bounds'}}
                    hello={{protocol: '24.0.0', mc_version: '26.3', server: {name: 'McRemote', version: '2400.2.0'}}}
                    target="dotnet-sb.mc-remote.com"
                />
            </IntlProvider>
        );
        fireEvent.click(screen.getByRole('button', {name: 'コピー'}));
        await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledTimes(2));
        expect(clipboard.writeText.mock.calls[1][0]).toContain('target: dotnet-sb.mc-remote.com');
    } finally {
        delete navigator.clipboard;
    }
});
