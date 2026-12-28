import React from 'react';
import '@testing-library/jest-dom';
import {act, screen, fireEvent, waitFor} from '@testing-library/react';
import {IntlProvider} from 'react-intl';

import {renderWithIntl} from '../../helpers/intl-helpers.jsx';
import WireScopePanel from '../../../src/components/wire-scope-panel/wire-scope-panel';
import mcremoteMessages from '../../../src/lib/mcremote-l10n';
import {HIGH_CONTRAST_MODE} from '../../../src/lib/settings/color-mode/index.js';
import {launchWireScope} from '../../../src/lib/mcremote-wirescope-source';

jest.mock('../../../src/lib/mcremote-connection-targets.js', () => ({
    getMcRemoteConnectionTargetByRoute: route => (route === 'unity' ? {sandboxRoute: 'unity', label: 'Unity箱庭'} : null)
}));

jest.mock('../../../src/lib/mcremote-wirescope-source', () => ({
    launchWireScope: jest.fn()
}));

describe('WireScopePanel', () => {
    const renderPanel = function (snapshot, props = {}, locale = 'ja') {
        const messages = {
            ...mcremoteMessages[locale],
            'gui.mcremote.wireScope.title': 'WireScope mini'
        };
        const wrapped = function (nextSnapshot) {
            return (
                <IntlProvider
                    locale={locale}
                    messages={messages}
                >
                    <WireScopePanel
                        snapshot={nextSnapshot}
                        {...props}
                    />
                </IntlProvider>
            );
        };
        const result = renderWithIntl(
            <WireScopePanel
                snapshot={snapshot}
                {...props}
            />,
            {locale, messages}
        );
        return {
            ...result,
            rerenderPanel (nextSnapshot) {
                result.rerender(wrapped(nextSnapshot));
            }
        };
    };

    test('renders the mini in the Japanese Hiragana locale', () => {
        const {rerenderPanel} = renderPanel({
            status: 'disconnected',
            sourceKind: 'scratch'
        }, {}, 'ja-Hira');

        expect(screen.getByRole('status', {name: 'じょうたい: まだ つながって いません'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'せつぞくする'})).toBeInTheDocument();

        rerenderPanel({
            status: 'pairing',
            sourceKind: 'scratch',
            displayAlias: 'MOSS-ORBIT-27'
        });

        expect(screen.getByRole('status', {name: 'じょうたい: ペアリング まち'})).toBeInTheDocument();
    });

    test('renders English labels and inline button chip guidance', () => {
        const {rerenderPanel} = renderPanel({
            status: 'pairing',
            sourceKind: 'scratch'
        }, {connectionTarget: {sandboxRoute: 'minecraft'}}, 'en');

        expect(screen.getByRole('status', {name: 'Status: Pairing'})).toBeInTheDocument();

        rerenderPanel({
            status: 'closed',
            sourceKind: 'scratch'
        });

        expect(screen.getByRole('status', {name: 'Status: Disconnected'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Connect'})).toBeInTheDocument();

        const alert = screen.getByText('Next step').closest('[role="alert"]');
        expect(alert).toHaveTextContent('Click Connect again.');
        expect(alert.querySelector('[data-inline-button-chip="true"]')).toHaveTextContent('Connect');

        rerenderPanel({
            status: 'connected',
            connectionTarget: {sandboxRoute: 'minecraft'},
            lastOperationError: {method: 'chat.post', message: 'boom'}
        });

        expect(screen.getByText('Unnecessary')).toBeInTheDocument();
        expect(screen.getByText('Last error')).toBeInTheDocument();
    });

    const expand = () => {
        fireEvent.click(screen.getByRole('button', {name: 'WireScope mini を開く'}));
    };

    test('opens pairing instructions automatically on the first connect attempt', () => {
        renderPanel({
            status: 'pairing',
            sourceKind: 'scratch',
            displayAlias: 'MOSS-ORBIT-27',
            pairCode: '827-419',
            pairCommand: '/mcremote pair 827-419'
        });

        expect(screen.getByRole('status', {name: '状態: ペア待ち'})).toBeInTheDocument();
        expect(screen.getByText('827-419')).toBeInTheDocument();
    });

    test('copies the pair command and the displayed error details', async () => {
        const clipboard = {writeText: jest.fn().mockResolvedValue(null)};
        Object.defineProperty(navigator, 'clipboard', {configurable: true, value: clipboard});
        try {
            const {rerenderPanel} = renderPanel({status: 'pairing', pairCommand: '/mcremote pair 827-419'});
            fireEvent.click(screen.getByRole('button', {name: 'コピー'}));
            await screen.findByText('コピーしました');
            expect(clipboard.writeText).toHaveBeenLastCalledWith('/mcremote pair 827-419');

            rerenderPanel({
                status: 'connected',
                connectionTarget: {sandboxRoute: 'minecraft', label: 'Minecraft'},
                hello: {
                    protocol: '24.0.0',
                    mc_version: '26.3',
                    server: {name: 'McRemote', version: '2400.0.0'}
                },
                lastOperationErrorId: 1,
                lastOperationError: {
                    method: 'world.setBlock',
                    origin: 'server',
                    code: -32000,
                    reason: 'out_of_bounds'
                }
            });
            fireEvent.click(screen.getByText('エラーの詳細'));
            fireEvent.click(screen.getByRole('button', {name: 'コピー'}));
            await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledTimes(2));
            const copied = clipboard.writeText.mock.calls[1][0];
            expect(copied).toContain('指定した地点は世界の外です。');
            expect(copied).toContain('method: world.setBlock');
            expect(copied).toContain('origin: server');
            expect(copied).toContain('server: McRemote / 2400.0.0 (protocol 24.0.0, mc 26.3)');
            expect(copied).toContain('target: Minecraft - minecraft');
            const jsonPart = copied.slice(copied.indexOf('\n\n') + 2);
            expect(JSON.parse(jsonPart)).toEqual({
                code: -32000, reason: 'out_of_bounds', data: {}
            });
            await screen.findByText('コピーしました');
        } finally {
            delete navigator.clipboard;
        }
    });

    test('opens and highlights each new operation error, even if the message repeats', () => {
        jest.useFakeTimers();
        try {
            const connected = {status: 'connected'};
            const lastOperationError = {code: -32000, reason: 'out_of_bounds'};
            const {rerenderPanel} = renderPanel(connected);
            const close = () => fireEvent.click(screen.getByRole('button', {name: 'WireScope mini を閉じる'}));
            close();
            rerenderPanel({...connected, lastOperationError, lastOperationErrorId: 1});
            const error = screen.getByText('最後に起きたエラー').parentElement;
            expect(error.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
            act(() => jest.advanceTimersByTime(3000));
            expect(error.querySelector('[aria-hidden="true"]')).toBeNull();
            close();

            rerenderPanel({...connected, lastOperationError: {...lastOperationError}, lastOperationErrorId: 1});
            expect(screen.queryByText('最後に起きたエラー')).not.toBeInTheDocument();
            rerenderPanel({...connected, lastOperationError, lastOperationErrorId: 2});
            expect(screen.getByText('最後に起きたエラー').parentElement.querySelector('[aria-hidden="true"]'))
                .toBeInTheDocument();
        } finally {
            jest.useRealTimers();
        }
    });

    test('stays compact until connect runs, and respects a manual close afterward', () => {
        const {rerenderPanel} = renderPanel({status: 'disconnected'});
        expect(screen.getByRole('button', {name: 'WireScope mini を開く'})).toBeInTheDocument();
        rerenderPanel({status: 'connected', displayAlias: 'MOSS-ORBIT-27'});
        expect(screen.getByRole('button', {name: 'WireScope mini を閉じる'})).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'WireScope mini を閉じる'}));
        rerenderPanel({status: 'pairing', pairCode: '827-419'});
        expect(screen.getByRole('button', {name: 'WireScope mini を開く'})).toBeInTheDocument();
    });

    test('shows configured and actual targets when expanded', () => {
        renderPanel({
            status: 'connected',
            connectionTarget: {
                sandboxRoute: 'sb-dev.mc-remote.com',
                label: 'Development Sandbox'
            }
        }, {
            connectionTarget: {sandboxRoute: 'sb-dev.mc-remote.com'}
        });

        expect(screen.getByText('設定先')).toBeInTheDocument();
        expect(screen.getByText('実接続先')).toBeInTheDocument();
        expect(screen.getByText('Development Sandbox - sb-dev.mc-remote.com')).toBeInTheDocument();
        expect(screen.getByText('不要')).toBeInTheDocument();
    });

    test('shows pairing instructions but no detailed observer payload', () => {
        renderPanel({
            status: 'pairing',
            sourceKind: 'scratch',
            displayAlias: 'MOSS-ORBIT-27',
            pairCode: '827-419',
            pairCommand: '/mcremote pair 827-419',
            hello: {
                protocol: '21.0.0',
                mc_version: '1.21.11',
                world_constants: {y_sea: 63},
                permissions: {build: true}
            },
            frameLog: [{
                sequence: 1,
                method: 'hello',
                payload: {jsonrpc: '2.0'}
            }]
        });
        expect(screen.getByText('827-419')).toBeInTheDocument();
        expect(screen.getByText('/mcremote pair 827-419')).toBeInTheDocument();
        expect(screen.getByText('Scratch · MOSS-ORBIT-27')).toBeInTheDocument();
        expect(screen.queryByText('21.0.0')).not.toBeInTheDocument();
        expect(screen.queryByText('{"y_sea":63}')).not.toBeInTheDocument();
        expect(screen.queryByText('{"jsonrpc":"2.0"}')).not.toBeInTheDocument();
    });

    test.each([
        ['not_connected', 'まず接続するを押してください。', '接続する'],
        ['connection_disabled', 'このショーケースページでは 接続先の操作が無効です。', null],
        ['token_expired', '接続するを押して、もう一度ペアリングしてください。', '接続する'],
        ['protocol_mismatch', 'Scratch と mc-remote サーバーのバージョンを揃えてください。', null],
        ['sandbox_unreachable', 'もう一度、接続するを押してください。', '接続する']
    ])('projects stable reason %s into an actionable message', (reason, expected, chipLabel) => {
        renderPanel({
            status: 'error',
            lastError: {reason, message: 'raw transport detail'}
        });
        expand();

        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(expected);
        const chips = alert.querySelectorAll('[data-inline-button-chip="true"]');
        if (chipLabel) {
            expect(chips).toHaveLength(1);
            expect(chips[0]).toHaveTextContent(chipLabel);
        } else {
            expect(chips).toHaveLength(0);
        }
        expect(screen.queryByText('raw transport detail')).not.toBeInTheDocument();
    });

    test('shows dual-chip forget and connect guidance when permission_denied occurs', () => {
        renderPanel({
            status: 'error',
            hasSessionToken: true,
            lastError: {reason: 'permission_denied', message: 'permission denied'}
        });
        expand();

        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent('保存したペアリングを消すを押してから接続するでペアリングし直してください。');
        const chips = Array.from(alert.querySelectorAll('[data-inline-button-chip="true"]'))
            .map(node => node.textContent);
        expect(chips).toEqual(['保存したペアリングを消す', '接続する']);
    });

    test('auto-expands when a live connect attempt fails with an error', () => {
        const {rerenderPanel} = renderPanel({status: 'disconnected', connecting: true});
        expect(screen.getByRole('button', {name: 'WireScope mini を開く'})).toBeInTheDocument();

        rerenderPanel({
            status: 'error',
            connecting: false,
            hasSessionToken: true,
            lastError: {reason: 'permission_denied'}
        });
        expect(screen.getByRole('button', {name: 'WireScope mini を閉じる'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '保存したペアリングを消す'})).toBeInTheDocument();
    });

    test.each([
        ['disconnected', 'ja', '保存したペアリングを消す'],
        ['connected', 'ja', '保存したペアリングを消す'],
        ['closed', 'ja', '保存したペアリングを消す'],
        ['error', 'ja', '保存したペアリングを消す'],
        ['error', 'ja-Hira', 'ほぞんした ペアリングを けす'],
        ['error', 'pt-br', 'Esquecer pareamento salvo'],
        ['error', 'de', 'Gespeicherte Kopplung vergessen'],
        ['error', 'en', 'Forget saved pairing']
    ])('shows forget button in %s (%s) when a token is saved and invokes callback', (status, locale, label) => {
        const onForgetSessionToken = jest.fn();
        renderPanel(
            {status, hasSessionToken: true},
            {onForgetSessionToken},
            locale
        );
        if (status !== 'connected') {
            fireEvent.click(screen.getByRole('button', {name: /WireScope mini/}));
        }
        const button = screen.getByRole('button', {name: label});
        fireEvent.click(button);
        expect(onForgetSessionToken).toHaveBeenCalledTimes(1);
    });

    test('hides forget button when no token is saved, while busy, or when connectivity is disabled', () => {
        const {rerenderPanel} = renderPanel({status: 'disconnected', hasSessionToken: false});
        expand();
        expect(screen.queryByRole('button', {name: '保存したペアリングを消す'})).not.toBeInTheDocument();

        rerenderPanel({status: 'disconnected', connecting: true, hasSessionToken: true});
        expect(screen.queryByRole('button', {name: '保存したペアリングを消す'})).not.toBeInTheDocument();

        rerenderPanel({status: 'pairing', pairCode: '123-456', hasSessionToken: true});
        expect(screen.queryByRole('button', {name: '保存したペアリングを消す'})).not.toBeInTheDocument();

        const {unmount} = renderPanel(
            {status: 'error', hasSessionToken: true},
            {connectionEnabled: false}
        );
        expect(screen.queryByRole('button', {name: '保存したペアリングを消す'})).not.toBeInTheDocument();
        unmount();

        renderPanel({
            status: 'error',
            hasSessionToken: true,
            lastError: {reason: 'connection_disabled'}
        });
        expect(screen.queryByRole('button', {name: '保存したペアリングを消す'})).not.toBeInTheDocument();
    });

    test('shows the latest operation failure independently of the connection', () => {
        const target = {sandboxRoute: 'unity', label: 'Unity箱庭'};
        const connected = {status: 'connected', connectionTarget: target};
        const {rerenderPanel} = renderPanel({
            ...connected,
            lastOperationError: {reason: 'zero_direction', code: -32602, method: 'player.setDirection'}
        }, {connectionTarget: target});

        expect(screen.getByRole('status', {name: '状態: 接続'})).toBeInTheDocument();
        expect(screen.getByText('最後に起きたエラー')).toBeInTheDocument();
        expect(screen.getByText(/少なくとも1つを0以外/)).toBeInTheDocument();
        expect(screen.queryByText('次にすること')).not.toBeInTheDocument();

        rerenderPanel({
            ...connected,
            lastOperationError: {reason: 'new_reason', origin: 'server', code: -32000, method: 'world.setBlock'}
        });
        expect(screen.getByText(/ブロックを.*拒否/)).toBeInTheDocument();
        expect(screen.getByText(/new_reason/)).toBeInTheDocument();
        expect(screen.queryByText('次にすること')).not.toBeInTheDocument();
    });

    test('shows the connection problem and an unconfirmed operation together', () => {
        renderPanel({
            status: 'closed',
            transportDiagnostic: {reason: 'backpressure', code: 1011},
            lastOperationError: {method: 'connection.flush', completionUnknown: true}
        });

        expect(screen.getByRole('status', {name: '状態: 切断'})).toBeInTheDocument();
        expect(screen.getByText('次にすること').closest('[role="alert"]'))
            .toHaveTextContent('もう一度、接続するを押してください。');
        expect(screen.getByText(/が完了したか確認できませんでした/)).toBeInTheDocument();
    });

    test('guides the user to connect to the selected target after switching', () => {
        renderPanel({
            status: 'connected',
            connectionTarget: {sandboxRoute: 'minecraft'},
            lastError: {reason: 'token_expired'}
        }, {connectionTarget: {sandboxRoute: 'unity'}});

        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent('Unity箱庭には未接続です。切り替えるを押してください。');
        expect(alert.querySelector('[data-inline-button-chip="true"]')).toHaveTextContent('切り替える');
        expect(screen.queryByText(/もう一度ペアリングしてください/)).not.toBeInTheDocument();
    });

    test('renders a traffic-light SVG signal icon for each connection state', () => {
        const expectations = [
            [{status: 'disconnected'}, '状態: 未接続', 'minus'],
            [{status: 'disconnected', connecting: true}, '状態: 接続中', 'dots'],
            [{status: 'pairing'}, '状態: ペア待ち', 'dots'],
            [{status: 'connected'}, '状態: 接続', 'check'],
            [{status: 'closed'}, '状態: 切断', 'alert'],
            [{status: 'error'}, '状態: エラー', 'alert']
        ];

        for (const [snapshot, label, icon] of expectations) {
            const {unmount} = renderPanel(snapshot);
            const badge = screen.getByRole('status', {name: label});
            const signal = badge.querySelector('[data-signal-icon]');
            expect(signal).toHaveAttribute('data-signal-icon', icon);
            expect(signal.querySelector('svg')).toBeInTheDocument();
            unmount();
        }
    });

    test('collapses back to the status bar', () => {
        renderPanel({
            status: 'pairing',
            pairCode: '827-419'
        });
        expect(screen.getByText('827-419')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', {name: 'WireScope mini を閉じる'}));

        expect(screen.queryByText('827-419')).not.toBeInTheDocument();
        expect(screen.getByRole('status', {name: '状態: ペア待ち'})).toBeInTheDocument();
    });

    test('flags high contrast when Color Mode is high contrast', () => {
        const {container} = renderPanel(
            {status: 'connected'},
            {colorMode: HIGH_CONTRAST_MODE}
        );

        expect(container.querySelector('aside[data-high-contrast="true"]')).toBeInTheDocument();
    });

    test('opens independent WireScope only for a connected target', () => {
        renderPanel({
            status: 'connected',
            sourceKind: 'scratch',
            displayAlias: 'MOSS-ORBIT-000027'
        }, {
            wireScopeUrl: 'https://live.example/wirescope'
        });

        fireEvent.click(screen.getByRole('button', {name: 'WireScope を開く'}));

        expect(launchWireScope).toHaveBeenCalledWith('https://live.example/wirescope');
    });

    test.each(['disconnected', 'closed', 'error'])(
        'shows a Connect button in %s state and calls onConnect without toggling details',
        status => {
            const onConnect = jest.fn();
            renderPanel({status}, {onConnect});

            expect(screen.getByRole('button', {name: 'WireScope mini を開く'})).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', {name: '接続する'}));

            expect(onConnect).toHaveBeenCalledTimes(1);
            expect(screen.getByRole('button', {name: 'WireScope mini を開く'})).toBeInTheDocument();
        }
    );

    test('shows a Cancel button while connecting or pairing and allows auto-expand on retry', () => {
        const onCancelConnect = jest.fn();
        const {rerenderPanel} = renderPanel(
            {status: 'disconnected', connecting: true},
            {onCancelConnect}
        );

        fireEvent.click(screen.getByRole('button', {name: 'キャンセル'}));
        expect(onCancelConnect).toHaveBeenCalledTimes(1);

        rerenderPanel({status: 'pairing', pairCode: '111-222'});
        expect(screen.getByText('111-222')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'WireScope mini を閉じる'}));
        expect(screen.queryByText('111-222')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', {name: 'キャンセル'}));
        expect(onCancelConnect).toHaveBeenCalledTimes(2);
        rerenderPanel({status: 'disconnected', connecting: false});
        rerenderPanel({status: 'pairing', pairCode: '333-444'});
        expect(screen.getByText('333-444')).toBeInTheDocument();
    });

    test('hides connection action buttons when connected to the selected target', () => {
        renderPanel(
            {status: 'connected', connectionTarget: {sandboxRoute: 'minecraft'}},
            {connectionTarget: {sandboxRoute: 'minecraft'}}
        );

        expect(screen.queryByRole('button', {name: '接続する'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '切り替える'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'キャンセル'})).not.toBeInTheDocument();
    });

    test('shows Switch when another target is chosen and hides it when reverted without clicking', () => {
        const onConnect = jest.fn();
        const messages = {
            ...mcremoteMessages.ja,
            'gui.mcremote.wireScope.title': 'WireScope mini'
        };
        const connectedSnapshot = {
            status: 'connected',
            connectionTarget: {sandboxRoute: 'minecraft'}
        };
        const {rerender} = renderWithIntl(
            <WireScopePanel
                connectionTarget={{sandboxRoute: 'unity'}}
                onConnect={onConnect}
                snapshot={connectedSnapshot}
            />,
            {locale: 'ja', messages}
        );

        fireEvent.click(screen.getByRole('button', {name: '切り替える'}));
        expect(onConnect).toHaveBeenCalledTimes(1);

        rerender(
            <IntlProvider
                locale="ja"
                messages={messages}
            >
                <WireScopePanel
                    connectionTarget={{sandboxRoute: 'minecraft'}}
                    onConnect={onConnect}
                    snapshot={connectedSnapshot}
                />
            </IntlProvider>
        );
        expect(screen.queryByRole('button', {name: '切り替える'})).not.toBeInTheDocument();
        expect(screen.getByRole('status', {name: '状態: 接続'})).toBeInTheDocument();
    });

    test('hides connection action buttons when connectivity is disabled', () => {
        const {unmount} = renderPanel({status: 'disconnected'}, {connectionEnabled: false});
        expect(screen.queryByRole('button', {name: '接続する'})).not.toBeInTheDocument();
        unmount();

        renderPanel({status: 'error', lastError: {reason: 'connection_disabled'}});
        expect(screen.queryByRole('button', {name: '接続する'})).not.toBeInTheDocument();
    });
});
