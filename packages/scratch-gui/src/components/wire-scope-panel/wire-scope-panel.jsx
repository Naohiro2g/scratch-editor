import CopyTextButton from './copy-text-button';
import ErrorMessage from './mcremote-error-message';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {defineMessages, FormattedMessage, useIntl} from 'react-intl';

import {getMcRemoteConnectionTargetByRoute} from '../../lib/mcremote-connection-targets.js';
import {launchWireScope} from '../../lib/mcremote-wirescope-source';
import {HIGH_CONTRAST_MODE} from '../../lib/settings/color-mode/index.js';
import styles from './wire-scope-panel.css';

const messages = defineMessages({
    title: {
        id: 'gui.mcremote.wireScope.title',
        defaultMessage: 'WireScope mini',
        description: 'Title for the compact McRemote connection observer'
    },
    statusLabel: {
        id: 'gui.mcremote.wireScope.status',
        defaultMessage: 'Status',
        description: 'Label for the McRemote connection status'
    },
    statusDisconnected: {
        id: 'gui.mcremote.wireScope.statusDisconnected',
        defaultMessage: 'Not connected',
        description: 'McRemote connection status when no bridge connection is open'
    },
    statusConnecting: {
        id: 'gui.mcremote.wireScope.statusConnecting',
        defaultMessage: 'Connecting',
        description: 'McRemote connection status while opening the bridge connection'
    },
    statusPairing: {
        id: 'gui.mcremote.wireScope.statusPairing',
        defaultMessage: 'Pairing',
        description: 'McRemote connection status while waiting for Minecraft pairing'
    },
    statusConnected: {
        id: 'gui.mcremote.wireScope.statusConnected',
        defaultMessage: 'Connected',
        description: 'McRemote connection status when the bridge handshake completed'
    },
    statusClosed: {
        id: 'gui.mcremote.wireScope.statusClosed',
        defaultMessage: 'Disconnected',
        description: 'McRemote connection status after a bridge connection closes'
    },
    statusError: {
        id: 'gui.mcremote.wireScope.statusError',
        defaultMessage: 'Error',
        description: 'McRemote connection status when the bridge connection fails'
    },
    configuredTarget: {
        id: 'gui.mcremote.wireScope.configuredTarget',
        defaultMessage: 'Configured target',
        description: 'Label for the connection target chosen in Settings'
    },
    actualTarget: {
        id: 'gui.mcremote.wireScope.actualTarget',
        defaultMessage: 'Actual target',
        description: 'Label for the connection target the bridge is currently connected to'
    },
    reconnectStatus: {
        id: 'gui.mcremote.wireScope.reconnectStatus',
        defaultMessage: 'Reconnect',
        description: 'Label for whether the McRemote connection needs to be established again'
    },
    reconnectNeeded: {
        id: 'gui.mcremote.wireScope.reconnectNeeded',
        defaultMessage: 'Needed',
        description: 'Shown when the actual connection does not match the configured target'
    },
    reconnectNotNeeded: {
        id: 'gui.mcremote.wireScope.reconnectNotNeeded',
        defaultMessage: 'Unnecessary',
        description: 'Shown when the actual connection matches the configured target'
    },
    reconnectPending: {
        id: 'gui.mcremote.wireScope.reconnectPending',
        defaultMessage: 'Pairing…',
        description: 'Shown while a connection attempt is in progress'
    },
    reconnectConnecting: {
        id: 'gui.mcremote.wireScope.reconnectConnecting',
        defaultMessage: 'Connecting…',
        description: 'Shown while opening the connection to the selected target'
    },
    connectButton: {
        id: 'gui.mcremote.wireScope.connectButton',
        defaultMessage: 'Connect',
        description: 'Button in WireScope mini that connects to the selected target'
    },
    switchButton: {
        id: 'gui.mcremote.wireScope.switchButton',
        defaultMessage: 'Switch',
        description: 'Button in WireScope mini that switches the active connection to the newly selected target'
    },
    cancelButton: {
        id: 'gui.mcremote.wireScope.cancelButton',
        defaultMessage: 'Cancel',
        description: 'Button in WireScope mini that cancels an in-flight connection or pairing attempt'
    },
    forgetButton: {
        id: 'gui.mcremote.wireScope.forgetButton',
        defaultMessage: 'Forget saved pairing',
        description: 'Button in WireScope mini that forgets the locally saved session token for the selected target'
    },
    collapse: {
        id: 'gui.mcremote.wireScope.collapse',
        defaultMessage: 'Collapse WireScope mini',
        description: 'Accessible label for the control that hides WireScope mini details'
    },
    expand: {
        id: 'gui.mcremote.wireScope.expand',
        defaultMessage: 'Expand WireScope mini',
        description: 'Accessible label for the control that shows WireScope mini details'
    },
    pairCode: {
        id: 'gui.mcremote.wireScope.pairCode',
        defaultMessage: 'Pair code',
        description: 'Label for the current McRemote pair code'
    },
    pairCommand: {
        id: 'gui.mcremote.wireScope.pairCommand',
        defaultMessage: 'Pair command',
        description: 'Label for the current McRemote pair command'
    },
    observationTarget: {
        id: 'gui.mcremote.wireScope.observationTarget',
        defaultMessage: 'Observation target',
        description: 'Label for the non-secret observation target alias'
    },
    actionRequired: {
        id: 'gui.mcremote.wireScope.actionRequired',
        defaultMessage: 'Next step',
        description: 'Label for an action that resolves the current McRemote error'
    },
    actionConnect: {
        id: 'gui.mcremote.wireScope.actionConnect',
        defaultMessage: 'Click {connectButton} first.',
        description: 'Action shown after a McRemote command runs while disconnected'
    },
    actionConnectTarget: {
        id: 'gui.mcremote.wireScope.actionConnectTarget',
        defaultMessage: 'Not connected to {target}. Click {connectButton}.',
        description: 'Action shown when the selected target needs its own connection'
    },
    actionSwitchTarget: {
        id: 'gui.mcremote.wireScope.actionSwitchTarget',
        defaultMessage: 'Not connected to {target}. Click {switchButton}.',
        description: 'Action shown when switching from an active connection to another target'
    },
    lastOperationError: {
        id: 'gui.mcremote.wireScope.lastOperationError',
        defaultMessage: 'Last error',
        description: 'Label for the latest operation failure in this session'
    },
    actionConnectionDisabled: {
        id: 'gui.mcremote.wireScope.actionConnectionDisabled',
        defaultMessage: 'Server commands are turned off on this showcase page.',
        description: 'Action shown when a deployment intentionally disables McRemote connectivity'
    },
    actionProtocolMismatch: {
        id: 'gui.mcremote.wireScope.actionProtocolMismatch',
        defaultMessage: 'Use matching Scratch and mc-remote server versions.',
        description: 'Action shown when Scratch and the McRemote server use incompatible protocols'
    },
    actionPermissionDenied: {
        id: 'gui.mcremote.wireScope.actionPermissionDenied',
        defaultMessage:
            'You do not have permission to use this target. If a previous player’s pairing is saved, ' +
            'click {forgetButton} and then {connectButton} to pair again.',
        description:
            'Action shown when connection fails with permission_denied, guiding how to forget a previous player token'
    },
    actionPairAgain: {
        id: 'gui.mcremote.wireScope.actionPairAgain',
        defaultMessage: 'Click {connectButton} and pair again.',
        description: 'Action shown when a McRemote session credential is no longer valid'
    },
    actionRetry: {
        id: 'gui.mcremote.wireScope.actionRetry',
        defaultMessage: 'Click {connectButton} again.',
        description: 'Fallback action shown for a McRemote connection error'
    },
    openIndependent: {
        id: 'gui.mcremote.wireScope.openIndependent',
        defaultMessage: 'Open WireScope',
        description: 'Button that opens the independent read-only WireScope observer'
    }
});

const EMPTY = '-';
const ERROR_HIGHLIGHT_MS = 3000;
const AUTH_REASONS = [
    'auth_required',
    'token_expired',
    'token_revoked',
    'token_not_found',
    'token_invalid'
];

const SignalIcon = ({kind}) => {
    switch (kind) {
    case 'dots':
        return (
            <svg
                aria-hidden="true"
                height="12"
                viewBox="0 0 16 16"
                width="12"
            >
                <circle
                    cx="3.5"
                    cy="8"
                    fill="currentColor"
                    r="1.45"
                />
                <circle
                    cx="8"
                    cy="8"
                    fill="currentColor"
                    r="1.45"
                />
                <circle
                    cx="12.5"
                    cy="8"
                    fill="currentColor"
                    r="1.45"
                />
            </svg>
        );
    case 'check':
        return (
            <svg
                aria-hidden="true"
                height="12"
                viewBox="0 0 16 16"
                width="12"
            >
                <path
                    d="M3.5 8.3l3 3 6-6.3"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2.4"
                />
            </svg>
        );
    case 'alert':
        return (
            <svg
                aria-hidden="true"
                height="12"
                viewBox="0 0 16 16"
                width="12"
            >
                <path
                    d="M8 3.6v5"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="2.4"
                />
                <circle
                    cx="8"
                    cy="12"
                    fill="currentColor"
                    r="1.45"
                />
            </svg>
        );
    case 'minus':
    default:
        return (
            <svg
                aria-hidden="true"
                height="12"
                viewBox="0 0 16 16"
                width="12"
            >
                <path
                    d="M4 8h8"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="2.4"
                />
            </svg>
        );
    }
};

SignalIcon.propTypes = {
    kind: PropTypes.oneOf(['minus', 'dots', 'check', 'alert']).isRequired
};

const statusInfo = function (status, connecting) {
    if (status === 'pairing') {
        return {message: messages.statusPairing, className: styles.statusPairing, icon: 'dots'};
    }
    if (status === 'connected') {
        return {message: messages.statusConnected, className: styles.statusConnected, icon: 'check'};
    }
    if (connecting) {
        return {message: messages.statusConnecting, className: styles.statusConnecting, icon: 'dots'};
    }
    switch (status) {
    case 'closed':
        return {message: messages.statusClosed, className: styles.statusClosed, icon: 'alert'};
    case 'error':
        return {message: messages.statusError, className: styles.statusError, icon: 'alert'};
    case 'disconnected':
    default:
        return {message: messages.statusDisconnected, className: styles.statusDisconnected, icon: 'minus'};
    }
};

const routeOf = function (target) {
    return target && target.sandboxRoute ? String(target.sandboxRoute).trim() : '';
};

const targetLabel = function (target, sandboxRoute) {
    if (target.label) return target.label;
    const knownTarget = getMcRemoteConnectionTargetByRoute(sandboxRoute);
    return knownTarget && knownTarget.sandboxRoute === sandboxRoute ? knownTarget.label : '';
};

const targetText = function (target) {
    const sandboxRoute = routeOf(target);
    if (!sandboxRoute) return EMPTY;
    const label = targetLabel(target, sandboxRoute);
    return label ? `${label} - ${sandboxRoute}` : sandboxRoute;
};

const reconnectInfo = function (status, connecting, configuredRoute, actualRoute) {
    if (status === 'connected' && configuredRoute && configuredRoute === actualRoute) {
        return {message: messages.reconnectNotNeeded, className: styles.reconnectOk, icon: 'check'};
    }
    if (status === 'pairing' && (!configuredRoute || configuredRoute === actualRoute)) {
        return {message: messages.reconnectPending, className: styles.reconnectPending, icon: 'dots'};
    }
    if (connecting && (!configuredRoute || !actualRoute || configuredRoute === actualRoute)) {
        return {message: messages.reconnectConnecting, className: styles.reconnectPending, icon: 'dots'};
    }
    return {message: messages.reconnectNeeded, className: styles.reconnectNeeded, icon: 'alert'};
};

const connectionAction = function (state) {
    if (state.status === 'pairing' || state.connecting) return null;
    const error = state.lastError;
    const reason = error && error.reason;
    if (reason === 'not_connected') return messages.actionConnect;
    if (reason === 'connection_disabled') return messages.actionConnectionDisabled;
    if (reason === 'protocol_mismatch') return messages.actionProtocolMismatch;
    if (reason === 'permission_denied') return messages.actionPermissionDenied;
    if (AUTH_REASONS.includes(reason)) return messages.actionPairAgain;
    if (
        state.status === 'closed' ||
        state.status === 'error' ||
        state.transportDiagnostic ||
        ['sandbox_unreachable', 'bridge_transport_incompatible'].includes(reason)
    ) {
        return messages.actionRetry;
    }
    return null;
};

const WireScopePanel = ({
    connectionEnabled,
    connectionTarget,
    snapshot,
    colorMode,
    wireScopeUrl,
    onConnect,
    onCancelConnect,
    onForgetSessionToken
}) => {
    const intl = useIntl();
    const [isCollapsed, setIsCollapsed] = useState(true);
    const [highlightedErrorKey, setHighlightedErrorKey] = useState(null);
    const openedForConnect = useRef(false);
    const wasConnecting = useRef(false);
    const state = snapshot || {};
    useEffect(() => {
        const failedConnect = wasConnecting.current && !state.connecting && state.status === 'error';
        wasConnecting.current = Boolean(state.connecting);
        if (!openedForConnect.current &&
            (state.status === 'pairing' || state.status === 'connected' || failedConnect)) {
            openedForConnect.current = true;
            setIsCollapsed(false);
        }
    }, [state.connecting, state.status]);
    const isBusy = state.status === 'pairing' || Boolean(state.connecting);
    const currentStatus = statusInfo(state.status, state.connecting);
    const statusText = intl.formatMessage(currentStatus.message);
    const configuredRoute = routeOf(connectionTarget);
    const actualRoute = routeOf(state.connectionTarget);
    const configuredTargetLabel = targetText(connectionTarget);
    const actualTargetLabel = targetText(state.connectionTarget);
    let errorTarget = null;
    if (actualTargetLabel !== EMPTY) {
        errorTarget = configuredTargetLabel !== EMPTY && configuredTargetLabel !== actualTargetLabel ?
            `${actualTargetLabel} (configured: ${configuredTargetLabel})` :
            actualTargetLabel;
    } else if (configuredTargetLabel !== EMPTY) {
        errorTarget = configuredTargetLabel;
    }
    const reconnect = reconnectInfo(state.status, state.connecting, configuredRoute, actualRoute);
    const reconnectText = intl.formatMessage(reconnect.message);
    const targetChanged = Boolean(configuredRoute && actualRoute && configuredRoute !== actualRoute);
    const action = connectionAction(state);
    const connectSelected = !isBusy &&
        (targetChanged || (configuredRoute && state.status === 'disconnected' && !action));
    const targetActionMessage = state.status === 'connected' && targetChanged ?
        messages.actionSwitchTarget :
        messages.actionConnectTarget;
    const connectChip = (
        <span
            className={styles.inlineButtonChip}
            data-inline-button-chip="true"
        >
            <FormattedMessage {...messages.connectButton} />
        </span>
    );
    const switchChip = (
        <span
            className={styles.inlineButtonChip}
            data-inline-button-chip="true"
        >
            <FormattedMessage {...messages.switchButton} />
        </span>
    );
    const forgetChip = (
        <span
            className={styles.inlineSecondaryButtonChip}
            data-inline-button-chip="true"
        >
            <FormattedMessage {...messages.forgetButton} />
        </span>
    );
    const nextAction = connectSelected ? (
        <FormattedMessage
            {...targetActionMessage}
            values={{
                connectButton: connectChip,
                switchButton: switchChip,
                forgetButton: forgetChip,
                target: targetLabel(connectionTarget, configuredRoute) || configuredRoute
            }}
        />
    ) : (
        action && (
            <FormattedMessage
                {...action}
                values={{
                    connectButton: connectChip,
                    switchButton: switchChip,
                    forgetButton: forgetChip
                }}
            />
        )
    );
    const operationError = !targetChanged && (state.lastOperationError ||
        (state.status === 'connected' && !action && state.lastError));
    const operationErrorKey = operationError ?
        (state.lastOperationError && state.lastOperationErrorId) || JSON.stringify(operationError) : null;

    useEffect(() => {
        if (operationErrorKey === null) return;
        setIsCollapsed(false);
        setHighlightedErrorKey(operationErrorKey);
        const timeout = setTimeout(() => setHighlightedErrorKey(null), ERROR_HIGHLIGHT_MS);
        return () => clearTimeout(timeout);
    }, [operationErrorKey]);

    const isHighContrast = colorMode === HIGH_CONTRAST_MODE;
    const observationLabel = `${state.sourceKind === 'scratch' ? 'Scratch' : EMPTY} · ${state.displayAlias}`;

    const toggleCollapsed = useCallback(() => {
        setIsCollapsed(!isCollapsed);
    }, [isCollapsed]);
    const handleActionButtonClick = useCallback(() => {
        if (isBusy) {
            openedForConnect.current = false;
            onCancelConnect();
        } else {
            onConnect();
        }
    }, [isBusy, onCancelConnect, onConnect]);
    const handleForgetSessionTokenClick = useCallback(() => {
        openedForConnect.current = false;
        onForgetSessionToken();
    }, [onForgetSessionToken]);
    const openIndependent = useCallback(() => {
        launchWireScope(wireScopeUrl);
    }, [wireScopeUrl]);

    const canOperate = connectionEnabled && !(state.lastError && state.lastError.reason === 'connection_disabled');
    const showForgetButton = canOperate && !isBusy && Boolean(state.hasSessionToken);
    let actionButton = null;
    if (canOperate) {
        if (isBusy) {
            actionButton = {
                label: messages.cancelButton,
                className: styles.cancelButton
            };
        } else if (state.status !== 'connected') {
            actionButton = {
                label: messages.connectButton,
                className: styles.connectButton
            };
        } else if (targetChanged) {
            actionButton = {
                label: messages.switchButton,
                className: styles.connectButton
            };
        }
    }

    return (
        <aside
            className={classNames(styles.panel, currentStatus.className, {[styles.highContrast]: isHighContrast})}
            aria-label={intl.formatMessage(messages.title)}
            data-high-contrast={isHighContrast ? 'true' : null}
        >
            <div className={styles.headerBar}>
                <button
                    className={styles.headerToggle}
                    type="button"
                    aria-expanded={!isCollapsed}
                    aria-label={intl.formatMessage(isCollapsed ? messages.expand : messages.collapse)}
                    onClick={toggleCollapsed}
                >
                    <div className={styles.title}>
                        <span
                            className={classNames(styles.collapseCaret, {[styles.collapsed]: isCollapsed})}
                            aria-hidden="true"
                        >
                            {'▾'}
                        </span>
                        <FormattedMessage {...messages.title} />
                    </div>
                    <div
                        className={styles.statusBadge}
                        role="status"
                        aria-label={`${intl.formatMessage(messages.statusLabel)}: ${statusText}`}
                    >
                        <span
                            className={styles.statusSignal}
                            data-signal-icon={currentStatus.icon}
                            aria-hidden="true"
                        >
                            <SignalIcon kind={currentStatus.icon} />
                        </span>
                        <span className={styles.statusBadgeText}>{statusText}</span>
                    </div>
                </button>
                {actionButton ? (
                    <button
                        className={classNames(styles.connectionButton, actionButton.className)}
                        type="button"
                        onClick={handleActionButtonClick}
                    >
                        <FormattedMessage {...actionButton.label} />
                    </button>
                ) : null}
            </div>
            {!isCollapsed && (
                <section className={styles.details}>
                    <div className={styles.detailRow}>
                        <span><FormattedMessage {...messages.configuredTarget} /></span>
                        <strong>{targetText(connectionTarget)}</strong>
                    </div>
                    <div className={styles.detailRow}>
                        <span><FormattedMessage {...messages.actualTarget} /></span>
                        <strong>{targetText(state.connectionTarget)}</strong>
                    </div>
                    {state.displayAlias ? (
                        <div className={styles.detailRow}>
                            <span><FormattedMessage {...messages.observationTarget} /></span>
                            <strong>{observationLabel}</strong>
                        </div>
                    ) : null}
                    <div className={classNames(styles.detailRow, styles.reconnectItem, reconnect.className)}>
                        <span
                            className={styles.reconnectIcon}
                            aria-hidden="true"
                        >
                            <SignalIcon kind={reconnect.icon} />
                        </span>
                        <span><FormattedMessage {...messages.reconnectStatus} /></span>
                        <strong>{reconnectText}</strong>
                    </div>
                    {state.hello && state.hello.server ? (
                        <div className={styles.detailRow}>
                            <span>
                                <FormattedMessage
                                    id="gui.mcremote.wireScope.server"
                                    defaultMessage="Server implementation / version"
                                    description="The identity advertised by the connected server"
                                />
                            </span>
                            <strong>{state.hello.server.name} / {state.hello.server.version}</strong>
                        </div>
                    ) : null}
                    {operationError ? (
                        <div className={classNames(styles.detailColumn, styles.operationError)}>
                            {highlightedErrorKey === operationErrorKey ? (
                                <div
                                    aria-hidden="true"
                                    className={styles.errorHighlight}
                                    key={operationErrorKey}
                                />
                            ) : null}
                            <span><FormattedMessage {...messages.lastOperationError} /></span>
                            <ErrorMessage
                                error={operationError}
                                hello={state.hello}
                                server={state.hello && state.hello.server}
                                target={errorTarget}
                            />
                        </div>
                    ) : null}
                    {!targetChanged && state.pairCode ? (
                        <div className={styles.detailRow}>
                            <span><FormattedMessage {...messages.pairCode} /></span>
                            <strong>{state.pairCode}</strong>
                        </div>
                    ) : null}
                    {!targetChanged && state.pairCommand ? (
                        <div className={styles.detailColumn}>
                            <div className={styles.copyRow}>
                                <span><FormattedMessage {...messages.pairCommand} /></span>
                                <CopyTextButton
                                    key={state.pairCommand}
                                    text={state.pairCommand}
                                />
                            </div>
                            <code className={styles.pairCommand}>{state.pairCommand}</code>
                        </div>
                    ) : null}
                    {nextAction ? (
                        <div
                            className={styles.action}
                            role="alert"
                        >
                            <span><FormattedMessage {...messages.actionRequired} /></span>
                            <strong>{nextAction}</strong>
                        </div>
                    ) : null}
                    {showForgetButton ? (
                        <div className={styles.forgetRow}>
                            <button
                                className={classNames(
                                    styles.connectionButton,
                                    styles.cancelButton,
                                    styles.forgetButton
                                )}
                                type="button"
                                onClick={handleForgetSessionTokenClick}
                            >
                                <FormattedMessage {...messages.forgetButton} />
                            </button>
                        </div>
                    ) : null}
                    {state.status === 'connected' && state.displayAlias && wireScopeUrl ? (
                        <button
                            className={styles.launch}
                            onClick={openIndependent}
                        >
                            <FormattedMessage {...messages.openIndependent} />
                            <span aria-hidden="true">{'↗'}</span>
                        </button>
                    ) : null}
                </section>
            )}
        </aside>
    );
};

const errorSummaryPropType = PropTypes.shape({
    message: PropTypes.string,
    code: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    reason: PropTypes.string,
    method: PropTypes.string
});

WireScopePanel.propTypes = {
    connectionEnabled: PropTypes.bool,
    connectionTarget: PropTypes.shape({
        sandboxRoute: PropTypes.string,
        label: PropTypes.string
    }),
    colorMode: PropTypes.string,
    onCancelConnect: PropTypes.func,
    onConnect: PropTypes.func,
    onForgetSessionToken: PropTypes.func,
    wireScopeUrl: PropTypes.string,
    snapshot: PropTypes.shape({
        status: PropTypes.string,
        connecting: PropTypes.bool,
        hasSessionToken: PropTypes.bool,
        sourceKind: PropTypes.string,
        displayAlias: PropTypes.string,
        connectionTarget: PropTypes.shape({
            sandboxRoute: PropTypes.string,
            label: PropTypes.string
        }),
        hello: PropTypes.shape({server: PropTypes.shape({name: PropTypes.string, version: PropTypes.string})}),
        pairCode: PropTypes.string,
        pairCommand: PropTypes.string,
        lastOperationError: errorSummaryPropType,
        lastOperationErrorId: PropTypes.number,
        transportDiagnostic: errorSummaryPropType,
        lastError: errorSummaryPropType
    })
};

WireScopePanel.defaultProps = {
    connectionEnabled: true,
    onCancelConnect: () => {},
    onConnect: () => {},
    onForgetSessionToken: () => {}
};

export default WireScopePanel;
