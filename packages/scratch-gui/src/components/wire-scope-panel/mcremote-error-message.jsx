import operationLabels from './mcremote-operation-labels';
import React from 'react';
import PropTypes from 'prop-types';
import {defineMessages, useIntl} from 'react-intl';

import CopyTextButton from './copy-text-button';
import styles from './wire-scope-panel.css';

const messages = defineMessages({
    operation: {id: 'gui.mcremote.error.operation', defaultMessage: 'This operation'},
    unity: {
        id: 'gui.mcremote.server.unity',
        defaultMessage: '.NET sandbox',
        description: 'Learner-facing diagnostic: unity'
    },
    unsupported: {
        id: 'gui.mcremote.error.unsupported',
        defaultMessage: '“{operation}” is not available on the current target.',
        description: 'Learner-facing diagnostic: unsupported'
    },
    unsupportedNamed: {
        id: 'gui.mcremote.error.unsupportedNamed',
        defaultMessage: '“{operation}” is not available on “{server}”.',
        description: 'Learner-facing diagnostic: unsupportedNamed'
    },
    height: {
        id: 'gui.mcremote.error.height',
        defaultMessage: 'Height {y} is outside the world. Available heights: {min} to {max}.',
        description: 'Learner-facing diagnostic: height'
    },
    outside: {
        id: 'gui.mcremote.error.outside',
        defaultMessage: 'The specified point is outside the world.',
        description: 'Learner-facing diagnostic: outside'
    },
    range: {
        id: 'gui.mcremote.error.range',
        defaultMessage: 'The specified point is outside the building range.',
        description: 'Learner-facing diagnostic: range'
    },
    count: {
        id: 'gui.mcremote.error.count',
        defaultMessage: 'Too many blocks in one operation. Requested: {requested}. Limit: {limit}.',
        description: 'Learner-facing diagnostic: count'
    },
    zeroDirection: {
        id: 'gui.mcremote.error.zeroDirection',
        defaultMessage: 'Set at least one of x, y, or z to a nonzero value.',
        description: 'How to correct a zero direction vector'
    },
    invalidInput: {
        id: 'gui.mcremote.error.invalidInput',
        defaultMessage: 'Check the inputs to “{operation}”.',
        description: 'The operation rejected one or more input values'
    },
    unknownBlock: {
        id: 'gui.mcremote.error.unknownBlock',
        defaultMessage: 'This target does not recognize that block ID. Choose a block from its catalog.',
        description: 'The connected server rejected an unknown block ID'
    },
    permission: {
        id: 'gui.mcremote.error.permission',
        defaultMessage:
            'You do not have permission for “{operation}” on this target. ' +
            'If a previous player’s pairing is saved, click “Forget saved pairing” ' +
            'and then “Connect” to pair again.',
        description: 'The connected server denied permission for the operation'
    },
    rejected: {
        id: 'gui.mcremote.error.rejected',
        defaultMessage: 'The target rejected “{operation}”. Open the error details for the reason.',
        description: 'Fallback for a server rejection'
    },
    failed: {
        id: 'gui.mcremote.error.failed',
        defaultMessage: '“{operation}” failed. Open the error details for the reason.',
        description: 'Fallback for a client operation error'
    },
    invalidBuildMode: {
        id: 'gui.mcremote.error.invalidBuildMode',
        defaultMessage: 'Choose DEBUG, TRACE, or FAST for the build mode.',
        description: 'Guidance after an invalid build mode input'
    },
    invalidTraceDelay: {
        id: 'gui.mcremote.error.invalidTraceDelay',
        defaultMessage: 'Set the TRACE delay to a number from 0 to 2 seconds.',
        description: 'Guidance after an invalid TRACE delay input'
    },
    groundNotFound: {
        id: 'gui.mcremote.error.groundNotFound',
        defaultMessage: 'No ground was found.',
        description: 'The server did not find a ground surface'
    },
    catalogUnavailable: {
        id: 'gui.mcremote.error.catalogUnavailable',
        defaultMessage: 'The catalog is unavailable. Check the connection and try again.',
        description: 'The connected server has not provided a usable catalog'
    },
    completionUnknown: {
        id: 'gui.mcremote.error.completionUnknown',
        defaultMessage: 'Could not confirm whether “{operation}” finished.',
        description: 'An operation was sent but its result was lost'
    },
    notSent: {
        id: 'gui.mcremote.error.notSent',
        defaultMessage: '“{operation}” was not sent.',
        description: 'An operation failed before it could be sent'
    },
    point: {
        id: 'gui.mcremote.error.point',
        defaultMessage: 'Offending point (absolute world coordinates): x={x}, y={y}, z={z}.',
        description: 'Learner-facing diagnostic: point'
    },
    rangeDetails: {
        id: 'gui.mcremote.error.rangeDetails',
        defaultMessage: 'Build origin: x={x}, z={z}. Range: ±{range}.',
        description: 'Learner-facing diagnostic: rangeDetails'
    },
    borderDetails: {
        id: 'gui.mcremote.error.borderDetails',
        defaultMessage: 'World border: center x={x}, z={z}; size {size}.',
        description: 'Learner-facing diagnostic: borderDetails'
    },
    details: {
        id: 'gui.mcremote.error.details',
        defaultMessage: 'Error details',
        description: 'Learner-facing diagnostic: details'
    }
});

const messagesByReason = new Map([
    ['invalid_build_mode', messages.invalidBuildMode],
    ['invalid_trace_delay', messages.invalidTraceDelay],
    ['height_not_found', messages.groundNotFound],
    ['catalog_unavailable', messages.catalogUnavailable]
]);

const DOTNET_SANDBOX_SERVER_NAMES = new Set([
    'mc-remote-unity-sandbox',
    'mc-remote-dotnet-sandbox'
]);

const PRIVATE_ENDPOINT_PATTERN = new RegExp(
    '(^|[^a-zA-Z0-9._-])(?:' +
        'localhost(?::\\d+)?' +
        '|\\[::1\\](?::\\d+)?' +
        '|::1(?::\\d+)?' +
        '|127\\.(?:\\d{1,3}\\.){2}\\d{1,3}(?::\\d+)?' +
        '|10\\.(?:\\d{1,3}\\.){2}\\d{1,3}(?::\\d+)?' +
        '|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}(?::\\d+)?' +
        '|192\\.168\\.\\d{1,3}\\.\\d{1,3}(?::\\d+)?' +
        '|169\\.254\\.\\d{1,3}\\.\\d{1,3}(?::\\d+)?' +
        '|\\[?(?:fe80|fc[0-9a-f]{2}|fd[0-9a-f]{2}):[0-9a-f:]+\\]?(?::\\d+)?' +
        '|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.local(?::\\d+)?' +
    ')(?=$|[^a-zA-Z0-9._-])',
    'gi'
);

const redactPrivateEndpoints = value => String(value).replace(PRIVATE_ENDPOINT_PATTERN, '$1[REDACTED]');

const ErrorMessage = ({error, hello, server, target}) => {
    const intl = useIntl();
    const data = error.data || {};
    const bounds = data.bounds || {};
    const point = data.violating;
    const reason = error.reason || data.reason;
    const resolvedServer = server || (hello && hello.server);
    const operation = intl.formatMessage(operationLabels[error.method] || messages.operation);
    const fallback = error.origin === 'server' ? messages.rejected : messages.failed;
    let message = intl.formatMessage(messagesByReason.get(reason) || fallback, {operation});
    if (error.completionUnknown) {
        message = intl.formatMessage(messages.completionUnknown, {operation});
    } else if (error.notSent) {
        message = intl.formatMessage(messages.notSent, {operation});
    } else if (reason === 'method_not_found' || error.code === -32601) {
        const name = resolvedServer && resolvedServer.name;
        message = intl.formatMessage(name ? messages.unsupportedNamed : messages.unsupported, {
            operation,
            server: DOTNET_SANDBOX_SERVER_NAMES.has(name) ? intl.formatMessage(messages.unity) : name
        });
    } else if (reason === 'out_of_bounds') {
        message = intl.formatMessage(messages.outside);
        if (point && Number.isFinite(point.y) && Number.isFinite(bounds.y_min) && Number.isFinite(bounds.y_max) &&
            (point.y < bounds.y_min || point.y > bounds.y_max)) {
            message = intl.formatMessage(messages.height, {y: point.y, min: bounds.y_min, max: bounds.y_max});
        }
    } else if (reason === 'build_range_exceeded') {
        message = intl.formatMessage(messages.range);
    } else if (reason === 'block_count_limit_exceeded') {
        message = intl.formatMessage(messages.count, {
            requested: Number.isFinite(data.requested) ? intl.formatNumber(data.requested) : '—',
            limit: Number.isFinite(data.limit) ? intl.formatNumber(data.limit) : '—'
        });
    } else if (reason === 'zero_direction') {
        message = intl.formatMessage(messages.zeroDirection);
    } else if (reason === 'unknown_block') {
        message = intl.formatMessage(messages.unknownBlock);
    } else if (reason === 'invalid_params' || reason === 'invalid_block_state' || error.code === -32602) {
        message = intl.formatMessage(messages.invalidInput, {operation});
    } else if (reason === 'permission_denied') {
        message = intl.formatMessage(messages.permission, {operation});
    }
    const pointFact = point && ['x', 'y', 'z'].every(key => Number.isFinite(point[key])) ?
        intl.formatMessage(messages.point, point) : null;
    const rangeFact = Number.isFinite(bounds.build_range) && bounds.center &&
        ['x', 'z'].every(key => Number.isFinite(bounds.center[key])) ?
        intl.formatMessage(messages.rangeDetails, {...bounds.center, range: bounds.build_range}) : null;
    const borderFact = bounds.world_border && Number.isFinite(bounds.world_border.size) && bounds.world_border.center &&
        ['x', 'z'].every(key => Number.isFinite(bounds.world_border.center[key])) ?
        intl.formatMessage(messages.borderDetails, {...bounds.world_border.center, size: bounds.world_border.size}) :
        null;
    const diagnostic = {code: error.code, reason, data};
    const diagnosticJson = JSON.stringify(diagnostic, null, 2);
    const serverNameVersion = resolvedServer ?
        [resolvedServer.name, resolvedServer.version].filter(Boolean).join(' / ') : '';
    const serverMeta = [
        hello && hello.protocol ? `protocol ${hello.protocol}` : '',
        hello && hello.mc_version ? `mc ${hello.mc_version}` : ''
    ].filter(Boolean).join(', ');
    const serverLine = [serverNameVersion, serverMeta ? `(${serverMeta})` : ''].filter(Boolean).join(' ');
    const summaryLines = [message, pointFact, rangeFact, borderFact].filter(Boolean);
    const contextLines = [
        error.method ? `method: ${error.method}` : null,
        error.origin ? `origin: ${error.origin}` : null,
        error.completionUnknown ? 'delivery: completion_unknown' : (error.notSent ? 'delivery: not_sent' : null),
        serverLine ? `server: ${serverLine}` : null,
        target ? `target: ${redactPrivateEndpoints(target)}` : null
    ].filter(Boolean);
    const copyText = [...summaryLines, ...contextLines, '', diagnosticJson].join('\n');
    return (
        <div role="alert">
            <strong>{message}</strong>
            {pointFact ? (
                <p className={styles.diagnosticFact}>{pointFact}</p>
            ) : null}
            {rangeFact ? (
                <p className={styles.diagnosticFact}>{rangeFact}</p>
            ) : null}
            {borderFact ? (
                <p className={styles.diagnosticFact}>{borderFact}</p>
            ) : null}
            <details>
                <summary>{intl.formatMessage(messages.details)}</summary>
                <div className={styles.copyRow}>
                    {error.method ? <code>{error.method}</code> : null}
                    <CopyTextButton
                        key={copyText}
                        text={copyText}
                    />
                </div>
                <pre
                    className={styles.diagnosticJson}
                    tabIndex={0}
                >
                    {diagnosticJson}
                </pre>
            </details>
        </div>
    );
};

ErrorMessage.propTypes = {
    error: PropTypes.object.isRequired,
    hello: PropTypes.shape({
        mc_version: PropTypes.string,
        protocol: PropTypes.string,
        server: PropTypes.shape({name: PropTypes.string, version: PropTypes.string})
    }),
    server: PropTypes.shape({name: PropTypes.string, version: PropTypes.string}),
    target: PropTypes.string
};

export default ErrorMessage;
