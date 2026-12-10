const {errorDetails} = require('./error-details');
const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const Cast = require('../../util/cast');
const formatMessage = require('format-message');
const log = require('../../util/log');
const Runtime = require('../../engine/runtime');
const CLIENT_VERSION = require('./client-version');
const {DEFAULT_CONNECTION_POLICY, McRemoteCompletionUnknownError, McRemoteNotSentError,
    freezeSnapshot} = require('./connection');
const {createDisplayAlias} = require('./display-alias');
const {buildContext, dimensionKey, dimensionRef, sameBuildContext} = require('./dimension');
const {
    CatalogSource,
    CatalogStatus,
    IndexedDBCatalogCache,
    validateCatalogResult
} = require('./catalog');
const {
    blockInfoHasStateProperty,
    blockInfoId,
    blockInfoState,
    blockInfoStateProperty,
    formatBlockInfoText,
    isErrorText,
    makeErrorText,
    parseStateText,
    remoteErrorText
} = require('./block-value');
const {
    eventStatusValue: readEventStatusValue,
    eventValue: readEventValue,
    initialEventStatus,
    validateEventPollResult
} = require('./event');
const {
    DECORATIONS: SIGN_DECORATIONS,
    FACES: SIGN_FACES,
    formatSignInfoText,
    signIsWaxed,
    signLineColor,
    signLineHasDecoration,
    signLineText
} = require('./sign');

const SIGN_LINE_INDICES = [0, 1, 2, 3];
const DIRECTION_AXES = ['x', 'y', 'z'];

// eslint-disable-next-line @stylistic/max-len
const menuIconURI = 'data:image/png;base64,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';

// eslint-disable-next-line @stylistic/max-len
const blockIconURI = 'data:image/png;base64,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';

const nearbyEntityResult = value => {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== 3 ||
        typeof value.handle !== 'string' || !/^mcr_eh_[\x21-\x7e]+$/.test(value.handle) ||
        typeof value.type !== 'string' || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(value.type) ||
        !Array.isArray(value.pos) || value.pos.length !== 3 ||
        value.pos.some(component => typeof component !== 'number' || !Number.isFinite(component))) {
        const error = new Error('Invalid nearby entity snapshot');
        error.reason = 'invalid_response';
        throw error;
    }
    return {handle: value.handle, type: value.type, pos: value.pos.slice()};
};

/**
 * Default Scratch Bridge endpoint. The bridge terminates wss from the browser
 * and forwards each message onto the McRemote plugin over plain TCP, so the
 * same protocol works bridge-relayed or direct.
 * @type {string}
 */
const DEFAULT_BRIDGE_URL = 'wss://bridge.mc-remote.com';

/**
 * Protocol semver advertised in the hello handshake. This is the clean
 * protocol contract version (23.2.1); the package/channel suffix is not
 * carried on the wire (it is irrelevant to compatibility).
 * @type {string}
 */
const PROTOCOL_VERSION = '24.0.0';

const DEFAULT_SANDBOX_ROUTE = 'sb.mc-remote.com';
const SESSION_TOKEN_STORAGE_KEY_PREFIX = 'mcremote.sessionToken.v1:';
const PAIR_POLL_INTERVAL_MS = 1000;
const BRIDGE_TRANSPORT_PROBE_PROTOCOL = 'mcremote.bridge.probe.v1';
const BRIDGE_TRANSPORT_PROTOCOL = 'mcremote.bridge.one-shot.v1';
const ONE_SHOT_HINT_KEY = 'mcremote_bridge_transport';
const ONE_SHOT_HINT = 'one-shot-v1';
const ONE_SHOT_METHODS = new Set(['auth.pairBegin', 'auth.pairPoll']);
const DEFAULT_TRACE_DELAY_SECONDS = 0.25;
const MAX_TRACE_DELAY_SECONDS = 2;
const OUTBOUND_QUEUE_LIMIT = 256;
const OUTBOUND_BUFFER_LIMIT_BYTES = 1024 * 1024;
const OUTBOUND_BACKPRESSURE_POLL_MS = 4;
const OUTBOUND_BACKPRESSURE_TIMEOUT_MS = 5000;
const EVENT_POLL_IDLE_INTERVAL_MS = 250;

/**
 * Minimum time between live `player.getPos` requests made on behalf of a
 * checked stage monitor. A monitor's reporter is re-evaluated every runtime
 * step (about 30 times per second); without a floor here, checking a player
 * position monitor would flood the bridge with that many requests per
 * second. Explicit script calls (util.thread.updateMonitor is false) are
 * never throttled.
 * @type {number}
 */
const PLAYER_POS_MONITOR_THROTTLE_MS = 1000;
const PLAYER_POSE_MONITOR_THROTTLE_MS = 1000;
const BLOCK_INFO_MONITOR_THROTTLE_MS = 1000;
const HEIGHT_MONITOR_THROTTLE_MS = 1000;
const FRAME_LOG_LIMIT = 100;
const DEFAULT_STREAM_ID = 'default';
const REDACTED = '[redacted]';
const BLOCK_PICKER_ICON = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E' +
    '%3Cpath fill="%23fff" d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 0h3v3h-3v-3z' +
    'm5 0h2v7h-2v-7zm-5 5h3v2h-3v-2z"/%3E%3C/svg%3E';

const ConnectionStatus = {
    DISCONNECTED: 'disconnected',
    PAIRING: 'pairing',
    CONNECTED: 'connected',
    CLOSED: 'closed',
    ERROR: 'error'
};

const AUTH_REASONS = [
    'auth_required',
    'token_expired',
    'token_revoked',
    'token_not_found',
    'token_invalid'
];

const BuildDimension = {
    OVERWORLD: 'overworld',
    NETHER: 'the_nether',
    THE_END: 'the_end'
};

const BuildMode = {
    DEBUG: 'DEBUG',
    TRACE: 'TRACE',
    FAST: 'FAST'
};

const EVENT_HAT_OPCODES = {
    pickaxe_poke: 'mcremote_whenPickaxePoke',
    chat_posted: 'mcremote_whenChatPosted',
    projectile_hit: 'mcremote_whenProjectileHit'
};

const playerResult = (value, includeOrientation) => {
    const fields = includeOrientation ? ['dimension', 'pos', 'yaw', 'pitch'] : ['dimension', 'pos'];
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== fields.length ||
        fields.some(field => !Object.prototype.hasOwnProperty.call(value, field)) ||
        !Array.isArray(value.pos) || value.pos.length !== 3 ||
        value.pos.some(item => typeof item !== 'number' || !Number.isFinite(item)) ||
        (includeOrientation &&
            (typeof value.yaw !== 'number' || !Number.isFinite(value.yaw) ||
                typeof value.pitch !== 'number' || !Number.isFinite(value.pitch)))) {
        const error = new Error('Invalid player result');
        error.reason = 'invalid_response';
        throw error;
    }
    const result = {
        dimension: dimensionKey(value.dimension, 'player result dimension'),
        pos: value.pos.slice()
    };
    if (includeOrientation) {
        result.yaw = value.yaw;
        result.pitch = value.pitch;
    }
    return result;
};

const directionResult = value => {
    if (!Array.isArray(value) || value.length !== 3 ||
        value.some(component => typeof component !== 'number' || !Number.isFinite(component))) {
        const error = new Error('Invalid direction result');
        error.reason = 'invalid_response';
        throw error;
    }
    return value;
};

/**
 * Wire format: JSON-RPC 2.0 over a wss link to the bridge (protocol 23.2.1).
 * One WebSocket message carries either one raw JSON-RPC object or, for the
 * pre-auth pairing methods only, one Bridge transport envelope containing the
 * untouched JSON-RPC string.
 *
 *   request       {jsonrpc:"2.0", id, method, params}  -> reply with id
 *   notification  {jsonrpc:"2.0",     method, params}  -> no reply (id omitted)
 *   response      {jsonrpc:"2.0", id, result}
 *                 {jsonrpc:"2.0", id, error:{code, message, data?}}
 *
 * `method` is the dot-namespaced command (TCP command names, direct):
 *
 *   hello           object params (auth + build context)        -> reply
 *   build.setDimension [DimensionRef]                             -> BuildContext
 *   build.setOrigin [x, y, z]                                    -> BuildContext
 *   chat.post       ["msg"]                                      -> reply
 *   world.setBlock  [x, y, z, {block_id,state}]                  -> null
 *   world.setBlocks [x1, y1, z1, x2, y2, z2, {block_id,state}]  -> null
 *   world.getBlock  [x, y, z]                                   -> BlockValue
 *   world.getBlocks [x1, y1, z1, x2, y2, z2]                    -> BlockValue[]
 *   world.getHeight [x, z] or [x, z, maxY]                       -> integer
 *   world.spawnParticle [x, y, z, ox, oy, oz, particle, speed, count, (force)] -> accepted count
 *   world.spawnEntity [x, y, z, entity]                          -> entity handle
 *   world.strikeLightning [x, y, z]                              -> null
 *   connection.flush []                                          -> null
 *   player.getPos   []         => {dimension, pos:[x,y,z]}        -> reply
 *   player.setPos   [dimension, x, y, z]                          -> reply
 *   player.getPose  []         => {dimension, pos:[x,y,z], yaw, pitch} -> reply
 *   player.setPose  [dimension, x, y, z, yaw, pitch]              -> reply
 *   player.getDirection []                                        -> [x,y,z]
 *   player.setDirection [x,y,z]                                   -> [x,y,z]
 *   entity.getDirection [handle]                                  -> [x,y,z]
 *   entity.setDirection [handle,x,y,z]                            -> [x,y,z]
 *   auth.pairBegin  object params                                 -> reply
 *   auth.pairPoll   object params                                 -> reply
 *
 * Coordinates are deltas from the build origin. Scratch resolves StateText to
 * JSON-native values with the hello-matched catalog before sending BlockSpec;
 * the plugin performs final registry validation and returns full BlockValue.
 * Scratch keeps build-origin y sealed
 * and sends 0 for `build.setOrigin` y. `player.*` coordinates share the same
 * build-origin delta but do not depend on the dimension set by `build.setDimension`;
 * the dimension is explicit in both `player.getPos`'s result and `player.setPos`'s
 * params. Command blocks use id-bearing requests so success/error can be
 * observed during release-gate testing. FAST sends setters as notifications;
 * DEBUG and TRACE use requests, and TRACE waits on the calling Scratch thread
 * after a successful response.
 */

/**
 * Class for the McRemote (Minecraft remote control) blocks.
 * @param {Runtime} runtime - the runtime instantiating this block package.
 * @class
 */
class Scratch3McRemoteBlocks {
    constructor (runtime, connectionPolicy = {}) {
        /**
         * The runtime instantiating this block package.
         * @type {Runtime}
         */
        this.runtime = runtime;

        /**
         * The open WebSocket to the bridge, or null when not connected.
         * @type {?WebSocket}
         */
        this._socket = null;

        /**
         * Connection promise while the WebSocket and hello handshake are in flight.
         * @type {?Promise}
         * @private
         */
        this._openPromise = null;
        this._reconnectPromise = null;
        this._connectionPolicy = Object.assign({}, DEFAULT_CONNECTION_POLICY, connectionPolicy);
        this._connectionClock = {
            now: () => Date.now(),
            random: () => Math.random(),
            setTimeout: (fn, ms) => setTimeout(fn, ms),
            clearTimeout: timer => clearTimeout(timer)
        };
        this._responseTimer = null;
        this._lastReceiveAt = 0;
        this._hasConnected = false;
        this._connectionEpoch = 0;
        this._connectionAttempt = 0;
        this._targetGeneration = 0;
        this._generationResetReason = 'connection_target_changed';
        this._cancelDial = null;
        this._confirmedBuild = null;
        this._lastSuccessfulHello = null;
        this._pairingInProgress = false;
        this._flushEpoch = null;
        this._fastEpochs = new Set();
        this._fastSendCount = 0;

        /**
         * Pending requests awaiting a reply, keyed by JSON-RPC id.
         * @type {Map<number, {resolve: function(unknown): void, reject: function(Error): void, method: string}>}
         * @private
         */
        this._pending = new Map();

        /**
         * Bounded registration queue for the current connection send order.
         * Normal requests only serialize their send; mode transitions hold the
         * queue until their connection.flush response completes.
         * @private
         */
        this._outboundQueue = [];
        this._outboundQueueBusy = false;
        this._outboundQueueGeneration = 0;

        /**
         * Build execution policy for the current main-stream connection.
         * Project loading does not write these runtime-only fields.
         * @private
         */
        this._buildMode = BuildMode.DEBUG;
        this._traceDelaySeconds = DEFAULT_TRACE_DELAY_SECONDS;

        /**
         * Current pairing code, formatted for humans as NNN-NNN.
         * @type {string}
         * @private
         */
        this._pairCode = '';

        /**
         * Current pairing command, ready to paste into Minecraft chat.
         * @type {string}
         * @private
         */
        this._pairCommand = '';

        /**
         * Monotonic JSON-RPC request id, reset per connection.
         * @type {number}
         * @private
         */
        this._nextRequestId = 1;

        /**
         * Poll interval for auth.pairPoll. Tests may reduce this.
         * @type {number}
         * @private
         */
        this._pairPollIntervalMs = PAIR_POLL_INTERVAL_MS;

        /**
         * Current bridge connection status for the McRemote observer surface.
         * @type {string}
         * @private
         */
        this._connectionStatus = ConnectionStatus.DISCONNECTED;
        this._connecting = false;

        /**
         * b2 uses a single stream. The field is part of the observation model
         * so later per-target streams do not need a frame-log shape change.
         * @type {string}
         * @private
         */
        this._streamId = DEFAULT_STREAM_ID;

        /**
         * Non-secret label used only to match this observation target across
         * screens during one connection epoch.
         * @type {string}
         * @private
         */
        this._displayAlias = '';

        /**
         * Last successful hello response summary.
         * @type {?object}
         * @private
         */
        this._helloInfo = null;

        /** Canonical build context confirmed by hello or a successful setter. */
        this._buildContext = null;

        /**
         * Catalog state exposed to the Scratch picker. Catalog data exists only
         * while a hello-confirmed connection advertises the matching hash.
         * @type {object}
         * @private
         */
        this._catalogState = {
            status: CatalogStatus.NOT_ACQUIRED,
            mcVersion: '',
            catalogHash: null,
            source: null,
            fetchedAt: null,
            catalog: null
        };

        /**
         * IndexedDB cache and connection generation used by catalog acquisition.
         * @private
         */
        this._catalogCache = new IndexedDBCatalogCache();
        this._catalogGeneration = 0;
        this._catalogPromise = null;

        /**
         * Suppress repeated connection guidance during one disconnected period.
         * @type {boolean}
         * @private
         */
        this._disconnectedCommandNoticeShown = false;

        // Keep the two delivery outcomes visible without repeating them for a batch of failed writes.
        this._buildDeliveryNotices = new Set();

        /**
         * Last connection/auth error summary.
         * @type {?object}
         * @private
         */
        this._lastError = null;
        this._lastOperationError = null;
        this._lastOperationErrorId = 0;
        this._transportDiagnostic = null;

        /**
         * Recent client send/receive frames for WireScope v0.
         * @type {Array<object>}
         * @private
         */
        this._frameLog = [];

        /**
         * Monotonic frame id for stable UI ordering.
         * @type {number}
         * @private
         */
        this._frameSequence = 0;

        /**
         * Cumulative count of frames trimmed from `_frameLog` by
         * FRAME_LOG_LIMIT, surfaced to WireScope as `history_window.
         * dropped_frames` so a truncated window is never silently
         * indistinguishable from a complete one. Resets with `_frameLog`.
         * @type {number}
         * @private
         */
        this._droppedFrameCount = 0;

        /**
         * Sandbox route snapshot for the active connection.
         * @type {?{sandboxRoute: string, label: string}}
         * @private
         */
        this._connectionTarget = null;

        /**
         * Last `player.getPos` result and when it was fetched, reused for
         * monitor-driven `playerAttribute` polls within
         * PLAYER_POS_MONITOR_THROTTLE_MS so a checked stage monitor does not
         * issue a fresh request on every runtime step.
         * @type {?{result: object, fetchedAt: number}}
         * @private
         */
        this._playerPosCache = null;

        /**
         * Last `player.getPose` result and when it was fetched, kept separate
         * from the position cache so existing position reporters continue to
         * use `player.getPos`.
         * @type {?{result: object, fetchedAt: number}}
         * @private
         */
        this._playerPoseCache = null;

        /**
         * Monitor-only block information cache and same-coordinate in-flight
         * requests. Explicit script calls never reuse either collection.
         * @private
         */
        this._blockInfoMonitorCache = new Map();
        this._blockInfoMonitorPending = new Map();

        /**
         * Monitor-only height cache, same-parameter in-flight requests, and
         * per-connection suppression for repeated height-not-found guidance.
         * @private
         */
        this._heightMonitorCache = new Map();
        this._heightMonitorPending = new Map();
        this._heightNotFoundNoticeKeys = new Set();

        /**
         * One non-destructive event cursor and poll loop per connection epoch.
         * @private
         */
        this._eventPollGeneration = 0;
        this._eventPollPromise = null;
        this._eventStatus = initialEventStatus();
        this._eventPollErrorNoticeShown = false;

        if (this.runtime && typeof this.runtime.on === 'function') {
            this.runtime.on(Runtime.MCREMOTE_CONNECTION_TARGET_CHANGED, () => {
                this._emitObservation();
            });
        }
        this._emitObservation();
    }

    /**
     * @returns {object} metadata for this extension and its blocks.
     */
    getInfo () {
        const menuItem = (id, text, value) => ({
            text: formatMessage({id, default: text}),
            value
        });
        return {
            id: 'mcremote',
            name: formatMessage({
                id: 'mcremote.categoryName',
                default: 'mc-remote',
                description: 'Label for the McRemote extension category'
            }),
            menuIconURI,
            blockIconURI,
            blocks: [
                {
                    opcode: 'connect',
                    blockType: BlockType.COMMAND,
                    hideFromPalette: true,
                    text: formatMessage({
                        id: 'mcremote.connect',
                        default: 'connect',
                        description: 'Connect to the default sandbox'
                    })
                },
                {
                    opcode: 'connectTo',
                    blockType: BlockType.COMMAND,
                    hideFromPalette: true,
                    text: formatMessage({
                        id: 'mcremote.connectTo',
                        default: 'connect to [NAME]',
                        description: 'Connect to a named sandbox'
                    }),
                    arguments: {
                        NAME: {
                            type: ArgumentType.STRING,
                            defaultValue: this._runtimeConfig().defaultSandbox
                        }
                    }
                },
                {
                    hideFromPalette: true,
                    opcode: 'pairCode',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.pairCode',
                        default: 'pair code',
                        description: 'The current McRemote pairing code'
                    })
                },
                {
                    hideFromPalette: true,
                    opcode: 'pairCommand',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.pairCommand',
                        default: 'pair command',
                        description: 'The Minecraft command for the current McRemote pairing code'
                    })
                },
                {
                    hideFromPalette: true,
                    opcode: 'whenPaired',
                    blockType: BlockType.HAT,
                    isEdgeActivated: false,
                    text: formatMessage({
                        id: 'mcremote.whenPaired',
                        default: 'when pairing completes',
                        description: 'Run when Scratch finishes pairing with Minecraft'
                    })
                },
                {
                    opcode: 'setDimension',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setDimension',
                        default: 'set build dimension to [DIMENSION]',
                        description: 'Set the Minecraft dimension used by build commands'
                    }),
                    arguments: {
                        DIMENSION: {
                            type: ArgumentType.STRING,
                            menu: 'dimensions',
                            defaultValue: BuildDimension.OVERWORLD
                        }
                    }
                },
                {
                    opcode: 'setBuildOrigin',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setBuildOrigin',
                        default: 'set build origin (x, y, z) to [X],  0,  [Z]',
                        description: 'Set the x and z coordinates of the build origin, with y fixed at 0'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 200},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 200}
                    }
                },
                {
                    opcode: 'setBuildMode',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setBuildMode',
                        default: 'set build mode to [MODE] (TRACE delay [TRACE_DELAY] seconds)',
                        description: 'Set the execution mode and TRACE delay for block placement commands'
                    }),
                    arguments: {
                        MODE: {
                            type: ArgumentType.STRING,
                            menu: 'buildModes',
                            defaultValue: BuildMode.DEBUG
                        },
                        TRACE_DELAY: {
                            type: ArgumentType.NUMBER,
                            defaultValue: DEFAULT_TRACE_DELAY_SECONDS
                        }
                    }
                },
                {
                    opcode: 'flushBuildCommands',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.flushBuildCommands',
                        default: 'wait for sent block placements to finish',
                        description: 'Wait for earlier block placement commands on this connection to finish'
                    })
                },
                {
                    opcode: 'isMcRemoteError',
                    blockType: BlockType.BOOLEAN,
                    text: formatMessage({
                        id: 'mcremote.isMcRemoteError',
                        default: '[VALUE] is a mc-remote error',
                        description: 'Check the exact reserved McRemote ErrorText grammar'
                    }),
                    arguments: {
                        VALUE: {type: ArgumentType.STRING, defaultValue: makeErrorText('unknown_block')}
                    }
                },
                {
                    opcode: 'catalogToList',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.catalogToList',
                        default: 'put catalog [KIND] in [LIST]',
                        description: 'Replace a selected Scratch list with IDs from the current server catalog'
                    }),
                    arguments: {
                        KIND: {type: ArgumentType.STRING, menu: 'catalogKinds', defaultValue: 'block'},
                        LIST: {type: ArgumentType.LIST, defaultValue: 'catalog list'}
                    }
                },
                '---',
                {
                    opcode: 'postToChat',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.postToChat',
                        default: 'say [MSG] in chat',
                        description: 'Post a message to the Minecraft chat'
                    }),
                    arguments: {
                        MSG: {
                            type: ArgumentType.STRING,
                            defaultValue: 'Hello, Minecraft!'
                        }
                    }
                },
                '---',
                {
                    opcode: 'getHeight',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.getHeight',
                        default: 'ground height at x :[X]  z :[Z]',
                        description: 'Get the highest ground surface in one Minecraft column'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'getHeightBelow',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.getHeightBelow',
                        default: 'ground height at x :[X]  z :[Z] at or below y :[MAX_Y]',
                        description: 'Get the highest ground surface at or below an inclusive maximum y'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        MAX_Y: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                '---',
                {
                    opcode: 'setBlock',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setBlock',
                        default: 'set block at x :[X]  y :[Y]  z :[Z] to ID [BLOCK] state [STATE] [PICKER]',
                        description: 'Set a single block using separate block ID and StateText inputs'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        BLOCK: {type: ArgumentType.STRING, defaultValue: 'stone'},
                        STATE: {type: ArgumentType.STRING, defaultValue: ''},
                        PICKER: {type: ArgumentType.IMAGE, dataURI: BLOCK_PICKER_ICON}
                    }
                },
                {
                    opcode: 'setBlocks',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setBlocks',
                        default: 'set blocks from x :[X1]  y :[Y1]  z :[Z1] to x :[X2]  y :[Y2]  z :[Z2] ' +
                            'as ID [BLOCK] state [STATE] [PICKER]',
                        description: 'Fill a cuboid using separate block ID and StateText inputs'
                    }),
                    arguments: {
                        X1: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y1: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z1: {type: ArgumentType.NUMBER, defaultValue: 0},
                        X2: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y2: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z2: {type: ArgumentType.NUMBER, defaultValue: 0},
                        BLOCK: {type: ArgumentType.STRING, defaultValue: 'stone'},
                        STATE: {type: ArgumentType.STRING, defaultValue: ''},
                        PICKER: {type: ArgumentType.IMAGE, dataURI: BLOCK_PICKER_ICON}
                    }
                },
                {
                    opcode: 'getBlock',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.getBlock',
                        default: 'block information at x :[X]  y :[Y]  z :[Z]',
                        description: 'Get one immutable block information snapshot at a position'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'getBlocks',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.getBlocks',
                        default: 'put block information from x :[X1]  y :[Y1]  z :[Z1] to ' +
                            'x :[X2]  y :[Y2]  z :[Z2] in [LIST]',
                        description: 'Replace a selected Scratch list with one bounded block information query'
                    }),
                    arguments: {
                        X1: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y1: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z1: {type: ArgumentType.NUMBER, defaultValue: 0},
                        X2: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y2: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z2: {type: ArgumentType.NUMBER, defaultValue: 0},
                        LIST: {type: ArgumentType.LIST, defaultValue: 'block list'}
                    }
                },
                {
                    opcode: 'blockInfoId',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.blockInfoId',
                        default: 'block ID of [BLOCK_INFO]',
                        description: 'Read the block ID from McRemote BlockInfoText without network access'
                    }),
                    arguments: {
                        BLOCK_INFO: {type: ArgumentType.STRING, defaultValue: 'minecraft:stone'}
                    }
                },
                {
                    opcode: 'blockInfoState',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.blockInfoState',
                        default: 'state of [BLOCK_INFO]',
                        description: 'Read the full StateText from McRemote BlockInfoText without network access'
                    }),
                    arguments: {
                        BLOCK_INFO: {type: ArgumentType.STRING, defaultValue: 'minecraft:oak_log[axis=y]'}
                    }
                },
                {
                    opcode: 'blockInfoStateProperty',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.blockInfoStateProperty',
                        default: 'state [PROPERTY] of [BLOCK_INFO]',
                        description: 'Read one state property from McRemote BlockInfoText without network access'
                    }),
                    arguments: {
                        PROPERTY: {type: ArgumentType.STRING, defaultValue: 'axis'},
                        BLOCK_INFO: {type: ArgumentType.STRING, defaultValue: 'minecraft:oak_log[axis=y]'}
                    }
                },
                {
                    opcode: 'blockInfoHasStateProperty',
                    blockType: BlockType.BOOLEAN,
                    text: formatMessage({
                        id: 'mcremote.blockInfoHasStateProperty',
                        default: '[BLOCK_INFO] has state [PROPERTY]',
                        description: 'Check whether McRemote BlockInfoText contains a state property'
                    }),
                    arguments: {
                        BLOCK_INFO: {type: ArgumentType.STRING, defaultValue: 'minecraft:oak_log[axis=y]'},
                        PROPERTY: {type: ArgumentType.STRING, defaultValue: 'axis'}
                    }
                },
                '---',
                {
                    opcode: 'setPlayerXYZ',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setPlayerXYZ',
                        default: 'move player to x :[X]  y :[Y]  z :[Z]',
                        description: 'Teleport the paired player within the player\'s current dimension'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'setPlayerPos',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setPlayerPos',
                        default: 'move player to [DIMENSION] x :[X]  y :[Y]  z :[Z]',
                        description: 'Teleport the paired player to a dimension and position'
                    }),
                    arguments: {
                        DIMENSION: {
                            type: ArgumentType.STRING,
                            menu: 'dimensions',
                            defaultValue: BuildDimension.OVERWORLD
                        },
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'setPlayerDirection',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setPlayerDirection',
                        default: 'set player direction to x[X]  y[Y]  z[Z]',
                        description: 'Set the paired player direction and validate the post-read direction'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'setPlayerPose',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setPlayerPose',
                        default: 'move player to [DIMENSION] x :[X]  y :[Y]  z :[Z] yaw:[YAW] pitch:[PITCH]',
                        description: 'Teleport the paired player to a dimension, position and orientation'
                    }),
                    arguments: {
                        DIMENSION: {
                            type: ArgumentType.STRING,
                            menu: 'dimensions',
                            defaultValue: BuildDimension.OVERWORLD
                        },
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        YAW: {type: ArgumentType.NUMBER, defaultValue: 0},
                        PITCH: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'playerAttribute',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.playerAttribute',
                        default: 'player\'s [PROPERTY]',
                        description: 'Report an attribute of the paired Minecraft player'
                    }),
                    arguments: {
                        PROPERTY: {
                            type: ArgumentType.STRING,
                            menu: 'playerAttributes'
                        }
                    }
                },
                {
                    opcode: 'playerDirection',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.playerDirection',
                        default: 'player direction [AXIS]',
                        description: 'Report one component of the paired player direction'
                    }),
                    arguments: {
                        AXIS: {
                            type: ArgumentType.STRING,
                            menu: 'directionAxes',
                            defaultValue: 'x'
                        }
                    }
                },
                '---',
                {
                    opcode: 'spawnEntity',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.spawnEntity',
                        default: 'spawn entity [ENTITY] at x :[X]  y :[Y]  z :[Z] and put its handle in [VARIABLE]',
                        description: 'Spawn one entity and store its connection-scoped handle in a variable'
                    }),
                    arguments: {
                        ENTITY: {type: ArgumentType.STRING, defaultValue: 'minecraft:allay'},
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        VARIABLE: {type: ArgumentType.VARIABLE, defaultValue: 'entity handle'}
                    }
                },
                {
                    opcode: 'getNearbyEntities',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.getNearbyEntities',
                        default: 'put entities near x :[X]  y :[Y]  z :[Z] ' +
                            'radius [RADIUS] limit [MAX_ENTITIES] in [LIST]',
                        description: 'Replace a Scratch list with bounded nearby entity snapshots'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        RADIUS: {type: ArgumentType.NUMBER, defaultValue: 10},
                        MAX_ENTITIES: {type: ArgumentType.NUMBER, defaultValue: 16},
                        LIST: {type: ArgumentType.LIST, defaultValue: 'entity list'}
                    }
                },
                {
                    opcode: 'entityInfo',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.entityInfo',
                        default: '[PROPERTY] of entity information [ENTITY_INFO]',
                        description: 'Read one nearby entity snapshot property without network access'
                    }),
                    arguments: {
                        PROPERTY: {type: ArgumentType.STRING, menu: 'entityProperties', defaultValue: 'handle'},
                        ENTITY_INFO: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'removeEntity',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.removeEntity',
                        default: 'remove entity [HANDLE]',
                        description: 'Remove one entity and invalidate its connection-scoped handle'
                    }),
                    arguments: {HANDLE: {type: ArgumentType.STRING, defaultValue: 'mcr_eh_...'}}
                },
                '---',
                {
                    opcode: 'setEntityPose',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setEntityPose',
                        default: 'move entity [HANDLE] to [DIMENSION] x :[X]  y :[Y]  z :[Z] yaw:[YAW] pitch:[PITCH]',
                        description: 'Set entity dimension, position and orientation with one acknowledged teleport'
                    }),
                    arguments: {
                        HANDLE: {type: ArgumentType.STRING, defaultValue: 'mcr_eh_...'},
                        DIMENSION: {type: ArgumentType.STRING, menu: 'dimensions', defaultValue: 'overworld'},
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        YAW: {type: ArgumentType.NUMBER, defaultValue: 0},
                        PITCH: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'setEntityDirection',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setEntityDirection',
                        default: 'set direction of entity [HANDLE] to x[X]  y[Y]  z[Z]',
                        description: 'Set an entity direction by opaque handle and validate the post-read direction'
                    }),
                    arguments: {
                        HANDLE: {type: ArgumentType.STRING, defaultValue: 'mcr_eh_...'},
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                '---',
                {
                    opcode: 'getEntityPose',
                    blockType: BlockType.REPORTER,
                    disableMonitor: true,
                    text: formatMessage({
                        id: 'mcremote.getEntityPose',
                        default: 'pose of entity [HANDLE]',
                        description: 'Get one entity pose snapshot by its connection-scoped handle'
                    }),
                    arguments: {HANDLE: {type: ArgumentType.STRING, defaultValue: 'mcr_eh_...'}}
                },
                {
                    opcode: 'entityPoseInfo',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.entityPoseInfo',
                        default: '[PROPERTY] of entity pose [POSE]',
                        description: 'Read one entity pose snapshot property without network access'
                    }),
                    arguments: {
                        PROPERTY: {type: ArgumentType.STRING, menu: 'playerAttributes', defaultValue: 'x'},
                        POSE: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'entityDirection',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.entityDirection',
                        default: 'direction [AXIS] of entity [HANDLE]',
                        description: 'Report one direction component using an opaque entity handle'
                    }),
                    arguments: {
                        HANDLE: {type: ArgumentType.STRING, defaultValue: 'mcr_eh_...'},
                        AXIS: {
                            type: ArgumentType.STRING,
                            menu: 'directionAxes',
                            defaultValue: 'x'
                        }
                    }
                },
                '---',
                {
                    opcode: 'setSign',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.setSign',
                        default: 'set sign [FACE] at x :[X]  y :[Y]  z :[Z] to [LINE0] [LINE1] [LINE2] [LINE3]',
                        description: 'Replace all four lines of one sign face with plain text'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        FACE: {type: ArgumentType.STRING, menu: 'signFaces', defaultValue: 'front'},
                        LINE0: {type: ArgumentType.STRING, defaultValue: ''},
                        LINE1: {type: ArgumentType.STRING, defaultValue: ''},
                        LINE2: {type: ArgumentType.STRING, defaultValue: ''},
                        LINE3: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'updateSignLine',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.updateSignLine',
                        default: 'set sign [FACE] line [LINE] at x :[X]  y :[Y]  z :[Z] to [TEXT]',
                        description: 'Replace one sign line with plain text, keeping the other three lines'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        FACE: {type: ArgumentType.STRING, menu: 'signFaces', defaultValue: 'front'},
                        LINE: {type: ArgumentType.STRING, menu: 'signLineIndices', defaultValue: '0'},
                        TEXT: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'getSign',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.getSign',
                        default: 'sign information at x :[X]  y :[Y]  z :[Z]',
                        description: 'Get one immutable sign information snapshot at a position'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                {
                    opcode: 'signLineText',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.signLineText',
                        default: '[FACE] line [LINE] text of [SIGN_INFO]',
                        description: 'Read one line of text from McRemote SignInfoText without network access'
                    }),
                    arguments: {
                        FACE: {type: ArgumentType.STRING, menu: 'signFaces', defaultValue: 'front'},
                        LINE: {type: ArgumentType.STRING, menu: 'signLineIndices', defaultValue: '0'},
                        SIGN_INFO: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'signLineColor',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.signLineColor',
                        default: '[FACE] line [LINE] color of [SIGN_INFO]',
                        description: 'Read one line color from McRemote SignInfoText without network access'
                    }),
                    arguments: {
                        FACE: {type: ArgumentType.STRING, menu: 'signFaces', defaultValue: 'front'},
                        LINE: {type: ArgumentType.STRING, menu: 'signLineIndices', defaultValue: '0'},
                        SIGN_INFO: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'signLineHasDecoration',
                    blockType: BlockType.BOOLEAN,
                    text: formatMessage({
                        id: 'mcremote.signLineHasDecoration',
                        default: '[FACE] line [LINE] of [SIGN_INFO] has [DECORATION]',
                        description: 'Check one line decoration from McRemote SignInfoText without network access'
                    }),
                    arguments: {
                        FACE: {type: ArgumentType.STRING, menu: 'signFaces', defaultValue: 'front'},
                        LINE: {type: ArgumentType.STRING, menu: 'signLineIndices', defaultValue: '0'},
                        SIGN_INFO: {type: ArgumentType.STRING, defaultValue: ''},
                        DECORATION: {type: ArgumentType.STRING, menu: 'signDecorations', defaultValue: 'bold'}
                    }
                },
                {
                    opcode: 'signIsWaxed',
                    blockType: BlockType.BOOLEAN,
                    text: formatMessage({
                        id: 'mcremote.signIsWaxed',
                        default: '[SIGN_INFO] is waxed',
                        description: 'Check whether McRemote SignInfoText reports a waxed sign'
                    }),
                    arguments: {
                        SIGN_INFO: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                '---',
                {
                    opcode: 'spawnParticle',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.spawnParticle',
                        default: 'spawn particle [PARTICLE] at x :[X]  y :[Y]  z :[Z] ' +
                            'offset x[OFFSET_X]  y[OFFSET_Y]  z[OFFSET_Z] ' +
                            'speed:[SPEED] count:[COUNT] visibility:[FORCE]',
                        description: 'Spawn particles from an ID or specification at an origin-relative position'
                    }),
                    arguments: {
                        PARTICLE: {type: ArgumentType.STRING, defaultValue: 'minecraft:flame'},
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        OFFSET_X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        OFFSET_Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        OFFSET_Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        SPEED: {type: ArgumentType.NUMBER, defaultValue: 0},
                        COUNT: {type: ArgumentType.NUMBER, defaultValue: 1},
                        FORCE: {
                            type: ArgumentType.STRING,
                            menu: 'particleVisibility',
                            defaultValue: 'true'
                        }
                    }
                },
                {
                    opcode: 'particleSpec',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.particleSpec',
                        default: 'particle [PARTICLE] for [RECEIVER]',
                        description: 'Build a data-free particle specification with a receiver'
                    }),
                    arguments: {
                        PARTICLE: {type: ArgumentType.STRING, defaultValue: 'minecraft:flame'},
                        RECEIVER: {type: ArgumentType.STRING, menu: 'particleReceivers', defaultValue: 'world'}
                    }
                },
                {
                    opcode: 'dustParticleSpec',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.dustParticleSpec',
                        default: 'dust particle red [RED] green [GREEN] blue [BLUE] size [SIZE] for [RECEIVER]',
                        description: 'Build a dust particle specification with RGB color and size'
                    }),
                    arguments: {
                        RED: {type: ArgumentType.NUMBER, defaultValue: 255},
                        GREEN: {type: ArgumentType.NUMBER, defaultValue: 0},
                        BLUE: {type: ArgumentType.NUMBER, defaultValue: 0},
                        SIZE: {type: ArgumentType.NUMBER, defaultValue: 1},
                        RECEIVER: {type: ArgumentType.STRING, menu: 'particleReceivers', defaultValue: 'world'}
                    }
                },
                {
                    opcode: 'blockParticleSpec',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.blockParticleSpec',
                        default: 'block particle [BLOCK] state [STATE] for [RECEIVER]',
                        description: 'Build a block particle specification using the existing block state syntax'
                    }),
                    arguments: {
                        BLOCK: {type: ArgumentType.STRING, defaultValue: 'minecraft:stone'},
                        STATE: {type: ArgumentType.STRING, defaultValue: ''},
                        RECEIVER: {type: ArgumentType.STRING, menu: 'particleReceivers', defaultValue: 'world'}
                    }
                },
                '---',
                {
                    opcode: 'playSound',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.playSound',
                        default: 'play sound [SOUND] at x :[X]  y :[Y]  z :[Z] options [OPTIONS]',
                        description: 'Play a registered sound at an origin-relative position'
                    }),
                    arguments: {
                        SOUND: {type: ArgumentType.STRING, defaultValue: 'entity.experience_orb.pickup'},
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        OPTIONS: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'playBlockSound',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.playBlockSound',
                        default: 'play [KIND] sound of block at x :[X]  y :[Y]  z :[Z] options [OPTIONS]',
                        description: 'Play the sound group of a block at integer coordinates'
                    }),
                    arguments: {
                        KIND: {type: ArgumentType.STRING, menu: 'soundKinds', defaultValue: 'place'},
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0},
                        OPTIONS: {type: ArgumentType.STRING, defaultValue: ''}
                    }
                },
                {
                    opcode: 'soundOptions',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.soundOptions',
                        default: 'sound options volume [VOLUME] pitch or note [HEIGHT] receiver [RECEIVER]',
                        description: 'Build optional sound settings; a number is pitch and N0 through N24 is note'
                    }),
                    arguments: {
                        VOLUME: {type: ArgumentType.STRING, defaultValue: ''},
                        HEIGHT: {type: ArgumentType.STRING, defaultValue: ''},
                        RECEIVER: {type: ArgumentType.STRING, menu: 'soundReceivers', defaultValue: 'world'}
                    }
                },
                '---',
                {
                    opcode: 'strikeLightning',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mcremote.strikeLightning',
                        default: 'strike lightning at x :[X]  y :[Y]  z :[Z]',
                        description: 'Strike full lightning, which can cause damage, fire, lightning rod and copper ' +
                            'reactions, events, and entity changes'
                    }),
                    arguments: {
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Z: {type: ArgumentType.NUMBER, defaultValue: 0}
                    }
                },
                '---',
                {
                    opcode: 'whenPickaxePoke',
                    blockType: BlockType.HAT,
                    isEdgeActivated: false,
                    shouldRestartExistingThreads: false,
                    text: formatMessage({
                        id: 'mcremote.whenPickaxePoke',
                        default: 'when a block is poked with a pickaxe',
                        description: 'Run once for each paired-player pickaxe-poke event'
                    })
                },
                {
                    opcode: 'whenChatPosted',
                    blockType: BlockType.HAT,
                    isEdgeActivated: false,
                    shouldRestartExistingThreads: false,
                    text: formatMessage({
                        id: 'mcremote.whenChatPosted',
                        default: 'when chat is posted',
                        description: 'Run once for each paired-player chat event'
                    })
                },
                {
                    opcode: 'whenProjectileHit',
                    blockType: BlockType.HAT,
                    isEdgeActivated: false,
                    shouldRestartExistingThreads: false,
                    text: formatMessage({
                        id: 'mcremote.whenProjectileHit',
                        default: 'when a projectile hits',
                        description: 'Run once for each paired-player projectile hit event'
                    })
                },
                {
                    opcode: 'eventValue',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.eventValue',
                        default: '[PROPERTY] of this event',
                        description: 'Read one value from the event bound to the current hat thread'
                    }),
                    arguments: {
                        PROPERTY: {
                            type: ArgumentType.STRING,
                            menu: 'eventValues'
                        }
                    }
                },
                {
                    opcode: 'eventStatus',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mcremote.eventStatus',
                        default: 'event polling [PROPERTY]',
                        description: 'Read the current event cursor or a cumulative event loss counter'
                    }),
                    arguments: {
                        PROPERTY: {
                            type: ArgumentType.STRING,
                            menu: 'eventStatusValues'
                        }
                    }
                }
            ],
            menus: {
                catalogKinds: {
                    acceptReporters: false,
                    items: [
                        {
                            text: formatMessage({
                                id: 'mcremote.catalogKind.block',
                                default: 'block IDs',
                                description: 'Menu label for the block catalog IDs'
                            }),
                            value: 'block'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.catalogKind.entity',
                                default: 'entity IDs',
                                description: 'Menu label for the entity catalog IDs'
                            }),
                            value: 'entity'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.catalogKind.particle',
                                default: 'particle IDs',
                                description: 'Menu label for the particle catalog IDs'
                            }),
                            value: 'particle'
                        }
                    ]
                },
                eventValues: {
                    acceptReporters: false,
                    items: [
                        menuItem('mcremote.eventValue.sequence', 'sequence', 'sequence'),
                        menuItem('mcremote.eventValue.type', 'event type', 'type'),
                        menuItem('mcremote.eventValue.dimension', 'dimension', 'dimension'),
                        menuItem('mcremote.eventValue.x', 'x position', 'x'),
                        menuItem('mcremote.eventValue.y', 'y position', 'y'),
                        menuItem('mcremote.eventValue.z', 'z position', 'z'),
                        menuItem('mcremote.eventValue.originX', 'origin x', 'origin_x'),
                        menuItem('mcremote.eventValue.originY', 'origin y', 'origin_y'),
                        menuItem('mcremote.eventValue.originZ', 'origin z', 'origin_z'),
                        menuItem('mcremote.eventValue.face', 'face', 'face'),
                        menuItem('mcremote.eventValue.hand', 'hand', 'hand'),
                        menuItem('mcremote.eventValue.item', 'item', 'item'),
                        menuItem('mcremote.eventValue.message', 'message', 'message'),
                        menuItem('mcremote.eventValue.block', 'block information', 'block'),
                        menuItem('mcremote.eventValue.projectile', 'projectile', 'projectile'),
                        menuItem('mcremote.eventValue.targetKind', 'target type', 'target_kind'),
                        menuItem('mcremote.eventValue.targetX', 'target x', 'target_x'),
                        menuItem('mcremote.eventValue.targetY', 'target y', 'target_y'),
                        menuItem('mcremote.eventValue.targetZ', 'target z', 'target_z'),
                        menuItem('mcremote.eventValue.targetFace', 'target face', 'target_face'),
                        menuItem('mcremote.eventValue.targetBlock', 'target block information', 'target_block'),
                        menuItem('mcremote.eventValue.targetHandle', 'target entity handle', 'target_handle')
                    ]
                },
                eventStatusValues: {
                    acceptReporters: false,
                    items: [
                        menuItem('mcremote.eventStatus.cursor', 'cursor', 'cursor'),
                        menuItem('mcremote.eventStatus.latest', 'latest sequence', 'latest'),
                        menuItem('mcremote.eventStatus.overflow', 'overflow loss', 'overflow'),
                        menuItem('mcremote.eventStatus.capacity', 'capacity loss', 'capacity'),
                        menuItem('mcremote.eventStatus.discarded', 'explicit discard', 'discarded'),
                        menuItem('mcremote.eventStatus.totalLoss', 'total loss', 'total_loss')
                    ]
                },
                signFaces: {
                    acceptReporters: false,
                    items: SIGN_FACES.map(face => menuItem(`mcremote.signFace.${face}`, face, face))
                },
                signLineIndices: {
                    acceptReporters: false,
                    items: SIGN_LINE_INDICES.map(index => menuItem(
                        `mcremote.signLineIndex.${index}`, String(index), String(index)
                    ))
                },
                signDecorations: {
                    acceptReporters: false,
                    items: SIGN_DECORATIONS.map(
                        decoration => menuItem(`mcremote.signDecoration.${decoration}`, decoration, decoration)
                    )
                },
                buildModes: {
                    acceptReporters: true,
                    items: [
                        {
                            text: formatMessage({
                                id: 'mcremote.buildMode.debug',
                                default: 'DEBUG',
                                description: 'Build mode that waits for and reports each command result'
                            }),
                            value: BuildMode.DEBUG
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.buildMode.trace',
                                default: 'TRACE',
                                description: 'Build mode that pauses after each successful placement command'
                            }),
                            value: BuildMode.TRACE
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.buildMode.fast',
                                default: 'FAST',
                                description: 'Build mode that sends placement commands without individual replies'
                            }),
                            value: BuildMode.FAST
                        }
                    ]
                },
                particleVisibility: {
                    acceptReporters: true,
                    items: [
                        {
                            text: formatMessage({
                                id: 'mcremote.particleVisibility.far',
                                default: 'far away too',
                                description: 'Particle visibility that uses Minecraft force=true'
                            }),
                            value: 'true'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.particleVisibility.near',
                                default: 'nearby only',
                                description: 'Particle visibility that uses Minecraft force=false'
                            }),
                            value: 'false'
                        }
                    ]
                },
                entityProperties: {
                    acceptReporters: false,
                    items: [
                        {text: formatMessage({
                            id: 'mcremote.entityProperty.handle',
                            default: 'handle',
                            description: 'Connection-scoped entity handle in a nearby snapshot'
                        }),
                        value: 'handle'},
                        {text: formatMessage({
                            id: 'mcremote.entityProperty.type',
                            default: 'entity type',
                            description: 'Namespaced entity type in a nearby snapshot'
                        }),
                        value: 'type'},
                        {text: 'x', value: 'x'},
                        {text: 'y', value: 'y'},
                        {text: 'z', value: 'z'}
                    ]
                },
                particleReceivers: {
                    acceptReporters: false,
                    items: [
                        {text: formatMessage({
                            id: 'mcremote.particleReceiver.world',
                            default: 'nearby players',
                            description: 'Send particles to nearby players in the world'
                        }),
                        value: 'world'},
                        {text: formatMessage({
                            id: 'mcremote.particleReceiver.self',
                            default: 'only me',
                            description: 'Send particles only to the paired player'
                        }),
                        value: 'self'}
                    ]
                },
                soundKinds: {
                    acceptReporters: false,
                    items: ['place', 'hit', 'break', 'step', 'fall'].map(kind =>
                        menuItem(`mcremote.soundKind.${kind}`, kind, kind))
                },
                soundReceivers: {
                    acceptReporters: false,
                    items: [
                        menuItem('mcremote.soundReceiver.world', 'nearby players', 'world'),
                        menuItem('mcremote.soundReceiver.self', 'only me', 'self')
                    ]
                },
                directionAxes: {
                    acceptReporters: false,
                    items: DIRECTION_AXES.map(axis => ({text: axis, value: axis}))
                },
                playerAttributes: {
                    acceptReporters: false,
                    items: [
                        {
                            text: formatMessage({
                                id: 'mcremote.playerAttribute.dimension',
                                default: 'dimension',
                                description: 'Menu label for the paired player\'s current Minecraft dimension'
                            }),
                            value: 'dimension'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.playerAttribute.x',
                                default: 'x position',
                                description: 'Menu label for the paired player\'s x position'
                            }),
                            value: 'x'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.playerAttribute.y',
                                default: 'y position',
                                description: 'Menu label for the paired player\'s y position'
                            }),
                            value: 'y'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.playerAttribute.z',
                                default: 'z position',
                                description: 'Menu label for the paired player\'s z position'
                            }),
                            value: 'z'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.playerAttribute.yaw',
                                default: 'yaw',
                                description: 'Menu label for the paired player\'s horizontal orientation'
                            }),
                            value: 'yaw'
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.playerAttribute.pitch',
                                default: 'pitch',
                                description: 'Menu label for the paired player\'s vertical orientation'
                            }),
                            value: 'pitch'
                        }
                    ]
                },
                dimensions: {
                    acceptReporters: true,
                    items: [
                        {
                            text: formatMessage({
                                id: 'mcremote.dimension.overworld',
                                default: 'overworld',
                                description: 'Menu label for the Minecraft overworld dimension'
                            }),
                            value: BuildDimension.OVERWORLD
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.dimension.nether',
                                default: 'nether',
                                description: 'Menu label for the Minecraft nether dimension'
                            }),
                            value: BuildDimension.NETHER
                        },
                        {
                            text: formatMessage({
                                id: 'mcremote.dimension.theEnd',
                                default: 'the End',
                                description: 'Menu label for the Minecraft the_end dimension'
                            }),
                            value: BuildDimension.THE_END
                        }
                    ]
                }
            }
        };
    }

    /**
     * Build the bridge URL for this connection. Sandbox routing is WSS
     * connection metadata, not part of the JSON-RPC hello payload.
     * @param {string} [sandbox] - optional named sandbox to target.
     * @returns {string} bridge URL.
     * @private
     */
    _bridgeUrl (sandbox) {
        const bridgeUrl = this._runtimeConfig().bridgeUrl;
        if (!sandbox) return bridgeUrl;
        const url = new URL(bridgeUrl);
        url.searchParams.set('sandbox', sandbox);
        return url.toString();
    }

    /**
     * @returns {{bridgeUrl: string, defaultSandbox: string, connectionEnabled: boolean, releaseIdentity: string}}
     * deployment settings with defaults for standalone VM consumers.
     * @private
     */
    _runtimeConfig () {
        if (this.runtime && typeof this.runtime.getMcRemoteRuntimeConfig === 'function') {
            return this.runtime.getMcRemoteRuntimeConfig();
        }
        return {
            bridgeUrl: DEFAULT_BRIDGE_URL,
            defaultSandbox: DEFAULT_SANDBOX_ROUTE,
            connectionEnabled: true,
            releaseIdentity: CLIENT_VERSION
        };
    }

    /**
     * @param {string} [sandbox] - optional sandbox override from the debug block.
     * @returns {{sandboxRoute: string, label: string}} connection target metadata.
     * @private
     */
    _resolveConnectionTarget (sandbox) {
        const sandboxRoute = typeof sandbox === 'undefined' || sandbox === null ?
            '' :
            Cast.toString(sandbox).trim();
        if (sandboxRoute) return {sandboxRoute, label: ''};

        if (this.runtime && typeof this.runtime.getMcRemoteConnectionTarget === 'function') {
            const target = this.runtime.getMcRemoteConnectionTarget();
            const currentRoute = target && Cast.toString(target.sandboxRoute).trim();
            if (currentRoute) {
                return {
                    sandboxRoute: currentRoute,
                    label: target.label ? Cast.toString(target.label) : ''
                };
            }
        }

        return {sandboxRoute: this._runtimeConfig().defaultSandbox, label: ''};
    }

    /**
     * @returns {{sandboxRoute: string, label: string}} active or configured connection target.
     * @private
     */
    _currentConnectionTarget () {
        return this._connectionTarget || this._resolveConnectionTarget();
    }

    /**
     * Clear contexts which belong to a previous McRemote connection epoch.
     * @private
     */
    _clearEventThreadContexts () {
        if (!this.runtime || !Array.isArray(this.runtime.threads)) return;
        for (const thread of this.runtime.threads) {
            if (thread.extensionContext && thread.extensionContext.mcremoteEvent) {
                thread.extensionContext = null;
            }
        }
    }

    /**
     * Stop the current poll loop and return event state to connection defaults.
     * @private
     */
    _resetEventState () {
        this._eventPollGeneration++;
        this._eventPollPromise = null;
        this._eventStatus = initialEventStatus();
        this._eventPollErrorNoticeShown = false;
        this._clearEventThreadContexts();
    }

    /**
     * Reset stream-local observer data before starting a new connection.
     * @private
     */
    _resetObservationForConnection () {
        const resetError = new Error('McRemote connection epoch reset');
        resetError.reason = 'connection_reset';
        this._rejectOutboundQueue(resetError);
        this._buildDeliveryNotices.clear();
        this._resetEventState();
        this._connectionStatus = ConnectionStatus.DISCONNECTED;
        this._streamId = DEFAULT_STREAM_ID;
        this._displayAlias = '';
        this._helloInfo = null;
        this._buildContext = null;
        this._lastError = null;
        this._lastOperationError = null;
        this._transportDiagnostic = null;
        this._frameLog = [];
        this._frameSequence = 0;
        this._droppedFrameCount = 0;
        this._nextRequestId = 1;
        this._pairCode = '';
        this._pairCommand = '';
        this._buildMode = BuildMode.DEBUG;
        this._traceDelaySeconds = DEFAULT_TRACE_DELAY_SECONDS;
        this._playerPosCache = null;
        this._playerPoseCache = null;
        this._blockInfoMonitorCache.clear();
        this._blockInfoMonitorPending.clear();
        this._heightMonitorCache.clear();
        this._heightMonitorPending.clear();
        this._heightNotFoundNoticeKeys.clear();
        this._resetCatalog();
        this._emitObservation();
    }

    /**
     * Clear picker data at every connection boundary. Cached catalogs remain in
     * IndexedDB but are not usable until a later hello confirms their hash.
     * @private
     */
    _resetCatalog () {
        this._catalogGeneration++;
        this._catalogPromise = null;
        this._catalogState = {
            status: CatalogStatus.NOT_ACQUIRED,
            mcVersion: '',
            catalogHash: null,
            source: null,
            fetchedAt: null,
            catalog: null
        };
        this._emitCatalog();
    }

    /**
     * @returns {object} current catalog state for the picker UI.
     */
    getCatalogState () {
        return Object.assign({}, this._catalogState);
    }

    /**
     * Emit a full catalog snapshot. Catalog data is runtime-only and is not
     * serialized into a Scratch project.
     * @private
     */
    _emitCatalog () {
        if (this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_CATALOG_UPDATE, this.getCatalogState());
        }
    }

    /**
     * @param {number} generation connection generation captured after hello.
     * @param {string} catalogHash hello-advertised hash.
     * @returns {boolean} whether an asynchronous catalog result is still current.
     * @private
     */
    _isCurrentCatalogRequest (generation, catalogHash) {
        return generation === this._catalogGeneration &&
            this._connectionStatus === ConnectionStatus.CONNECTED &&
            this._helloInfo && this._helloInfo.catalogHash === catalogHash;
    }

    /**
     * Acquire the hello-advertised catalog from a validated cache entry or the
     * active server. Failure is non-fatal to the McRemote connection.
     * @param {object} helloResult successful hello result.
     * @returns {Promise<void>} resolves after best-effort acquisition.
     * @private
     */
    _acquireCatalog (helloResult) {
        const advertisedHash = helloResult && typeof helloResult.catalogHash === 'string' ?
            helloResult.catalogHash.toLowerCase() : '';
        if (!advertisedHash) return Promise.resolve();

        const generation = this._catalogGeneration;
        const mcVersion = helloResult.mc_version || '';
        const publish = (catalog, source, fetchedAt) => {
            if (!this._isCurrentCatalogRequest(generation, advertisedHash)) return false;
            this._catalogState = {
                status: CatalogStatus.CURRENT,
                mcVersion,
                catalogHash: advertisedHash,
                source,
                fetchedAt: fetchedAt || null,
                catalog
            };
            this._emitCatalog();
            return true;
        };
        const fetchFromServer = () => this._request('catalog.get', [])
            .then(result => validateCatalogResult(result, advertisedHash))
            .then(catalog => {
                const fetchedAt = Date.now();
                if (!publish(catalog, CatalogSource.NETWORK, fetchedAt)) return;
                this._catalogCache.set(advertisedHash, {catalog, fetchedAt}).catch(error => {
                    log.warn(`McRemote: catalog cache write failed: ${error.message}`);
                });
            });

        return this._catalogCache.get(advertisedHash)
            .catch(error => {
                log.warn(`McRemote: catalog cache read failed: ${error.message}`);
                return null;
            })
            .then(record => {
                if (!record || !record.catalog) return null;
                return validateCatalogResult(record.catalog, advertisedHash)
                    .then(catalog => ({catalog, fetchedAt: record.fetchedAt || null}))
                    .catch(error => {
                        log.warn(`McRemote: cached catalog rejected: ${error.reason || error.message}`);
                        return null;
                    });
            })
            .then(cached => {
                if (cached) {
                    publish(cached.catalog, CatalogSource.CACHE, cached.fetchedAt);
                    return;
                }
                return fetchFromServer();
            })
            .catch(error => {
                if (!this._isCurrentCatalogRequest(generation, advertisedHash)) return;
                this._catalogState = {
                    status: CatalogStatus.UNAVAILABLE,
                    mcVersion,
                    catalogHash: advertisedHash,
                    source: null,
                    fetchedAt: null,
                    catalog: null
                };
                this._emitCatalog();
                log.warn(`McRemote: catalog acquisition failed: ${error.reason || error.message}`);
            });
    }

    /**
     * @returns {object} current McRemote observer snapshot.
     * @private
     */
    _observationSnapshot () {
        return {
            status: this._connectionStatus,
            connecting: this._connecting,
            hasSessionToken: Boolean(
                this._runtimeConfig().connectionEnabled &&
                this._readSessionToken(this._resolveConnectionTarget().sandboxRoute)
            ),
            streamId: this._streamId,
            sourceKind: 'scratch',
            displayAlias: this._displayAlias,
            connectionTarget: Object.assign({}, this._currentConnectionTarget()),
            pairCode: this._pairCode,
            pairCommand: this._pairCommand,
            hello: this._sanitizeWireValue(this._helloInfo),
            lastError: this._sanitizeWireValue(this._lastError),
            lastOperationError: this._sanitizeWireValue(this._lastOperationError),
            lastOperationErrorId: this._lastOperationErrorId,
            transportDiagnostic: this._sanitizeWireValue(this._transportDiagnostic),
            frameLog: this._frameLog.map(frame => this._sanitizeWireValue(frame)),
            droppedFrames: this._droppedFrameCount
        };
    }

    /**
     * Emit the full observer snapshot so UI reducers do not need to merge
     * partial McRemote updates.
     * @private
     */
    _emitObservation () {
        if (this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_OBSERVATION_UPDATE, this._observationSnapshot());
        }
    }

    /**
     * @param {string} status - connection status value.
     * @param {Error} [error] - optional error to expose with the status.
     * @private
     */
    _setConnectionStatus (status, error) {
        this._connectionStatus = status;
        if (status !== ConnectionStatus.DISCONNECTED) this._connecting = false;
        if (error) {
            this._lastError = this._errorInfo(error);
        } else if (
            status === ConnectionStatus.DISCONNECTED ||
            status === ConnectionStatus.CONNECTED
        ) {
            this._lastError = null;
        }
        this._emitObservation();
    }

    /**
     * Store observer-safe hello fields for internal connection diagnostics.
     * @param {object} result - hello response payload.
     * @private
     */
    _recordHelloInfo (result) {
        const confirmedContext = buildContext({
            dimension: result && result.dimension,
            origin: result && result.origin
        }, 'hello result build context');
        const worldConstants = result && typeof result === 'object' && result.world_constants ?
            result.world_constants :
            result && typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'y_sea') ?
                {y_sea: result.y_sea} :
                null;
        this._helloInfo = result && typeof result === 'object' ? {
            ...(result.server && typeof result.server.name === 'string' &&
                typeof result.server.version === 'string' ?
                {server: {name: result.server.name, version: result.server.version}} : {}),
            protocol: result.protocol || '',
            mc_version: result.mc_version || '',
            catalogHash: typeof result.catalogHash === 'string' ? result.catalogHash.toLowerCase() : null,
            supported_mc_versions: Array.isArray(result.supported_mc_versions) ?
                result.supported_mc_versions.slice() :
                [],
            world_constants: worldConstants,
            permissions: result.permissions || null,
            dimension: confirmedContext.dimension,
            origin: confirmedContext.origin.slice()
        } : null;
        this._buildContext = confirmedContext;
    }

    /**
     * @param {string} direction - send or receive.
     * @param {object} message - JSON-RPC frame.
     * @param {string} [method] - method inferred from a pending response.
     * @private
     */
    _appendFrame (direction, message, method) {
        this._frameLog.push({
            sequence: ++this._frameSequence,
            timestamp: Date.now(),
            streamId: this._streamId,
            direction,
            id: message && message.id,
            method: method || (message && message.method) || '',
            payload: this._sanitizeWireValue(message)
        });
        const pollInFlight = [...this._pending.values()].some(entry => entry.method === 'events.poll');
        const reservePollSend = pollInFlight && !(direction === 'receive' && method === 'events.poll');
        const limit = FRAME_LOG_LIMIT + Number(reservePollSend);
        if (this._frameLog.length > limit) {
            const trimmed = this._frameLog.length - limit;
            this._frameLog.splice(0, trimmed);
            this._droppedFrameCount += trimmed;
        }
        this._emitObservation();
    }

    /**
     * @param {unknown} value - value copied into observer output.
     * @returns {unknown} a JSON-safe clone with bearer tokens redacted.
     * @private
     */
    _sanitizeWireValue (value) {
        if (Array.isArray(value)) {
            return value.map(item => this._sanitizeWireValue(item));
        }
        if (value && typeof value === 'object') {
            const clean = {};
            for (const key in value) {
                if (Object.prototype.hasOwnProperty.call(value, key)) {
                    clean[key] = this._isSensitiveKey(key) ? REDACTED : this._sanitizeWireValue(value[key]);
                }
            }
            return clean;
        }
        return value;
    }

    /**
     * @param {string} key - object key.
     * @returns {boolean} true when the value should not be exposed in logs.
     * @private
     */
    _isSensitiveKey (key) {
        const lower = String(key).toLowerCase();
        return lower === 'token' ||
            lower === 'session_token' ||
            lower === 'access_token' ||
            lower === 'refresh_token' || lower === 'pairing_id';
    }

    /**
     * Build the rejection used everywhere a deployment ships without McRemote connectivity, so
     * observers can tell a showcase page apart from a page that simply has not connected yet.
     * @returns {Error} error carrying the `connection_disabled` reason.
     * @private
     */
    _connectionDisabledError () {
        const error = new Error(formatMessage({
            id: 'mcremote.connectionDisabled',
            default: 'This page is a showcase with the server connection turned off.',
            description: 'Shown when McRemote blocks run on a deployment that ships without connectivity'
        }));
        error.reason = 'connection_disabled';
        return error;
    }

    /**
     * @param {Error} error - source error.
     * @returns {object} observer-safe error summary.
     * @private
     */
    _errorInfo (error) {
        const summary = {
            message: error && error.message ? error.message : 'McRemote error',
            code: error && error.code,
            reason: error && error.reason
        };
        if (error && error.origin) summary.origin = error.origin;
        if (error && typeof error.method === 'string') summary.method = error.method;
        if (error && error.data) {
            const data = errorDetails(error.data);
            if (Object.keys(data).length) summary.data = data;
        }
        for (const key of ['completionUnknown', 'notSent', 'epoch', 'deliveryFailure', 'localReason']) {
            if (error && typeof error[key] !== 'undefined') summary[key] = error[key];
        }
        return summary;
    }

    /**
     * Notify the GUI once when a command is attempted without a usable
     * connection. A successful hello starts a fresh connection epoch.
     * @param {Error} error rejected command error.
     * @private
     */
    _notifyDisconnectedCommand (error) {
        if (this._disconnectedCommandNoticeShown) return;
        if (!error || (error.reason !== 'not_connected' && error.reason !== 'connection_disabled')) return;
        this._disconnectedCommandNoticeShown = true;
        this._lastError = this._errorInfo(error);
        this._emitObservation();
        if (this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_ACTIONABLE_ERROR, this._lastError);
        }
    }

    /**
     * Open the wss connection to the bridge and perform the hello handshake.
     * @param {string} [sandbox] - optional named sandbox to target.
     * @param options
     * @returns {Promise} resolves once the handshake completes.
     * @private
     */
    _open (sandbox, options = {}) {
        if (!this._runtimeConfig().connectionEnabled) {
            const error = this._connectionDisabledError();
            this._setConnectionStatus(ConnectionStatus.ERROR, error);
            return Promise.reject(error);
        }
        if (!options.reconnect) {
            const target = this._resolveConnectionTarget(sandbox);
            if (this._connectionTarget && target.sandboxRoute !== this._connectionTarget.sandboxRoute) {
                this._generationResetReason = 'connection_target_changed';
                this._targetGeneration++;
                this._connectionAttempt++;
                this._connecting = false;
                this._hasConnected = false;
                this._openPromise = null;
                this._reconnectPromise = null;
                this._lastSuccessfulHello = null;
                this._confirmedBuild = null;
                this._pairingInProgress = false;
                this._setPairCode('');
                const socket = this._socket;
                const error = new McRemoteCompletionUnknownError('McRemote connection target changed',
                    this._connectionEpoch);
                error.localReason = 'connection_target_changed';
                const cancelDial = this._cancelDial;
                this._cancelDial = null;
                if (cancelDial) cancelDial(error);
                this._loseConnection(socket, error);
                if (socket) socket.close();
            }
        }
        if (this._openPromise) return this._openPromise;
        if (this._socket && this._socket.readyState === WebSocket.OPEN &&
            this._connectionStatus === ConnectionStatus.CONNECTED) {
            if (this._isAuthError(this._lastError)) {
                const socket = this._socket;
                this._loseConnection(socket, Object.assign(new Error('McRemote pairing is required'), {
                    localReason: 'pairing_required'
                }));
                socket.close();
            } else {
                if (this._eventPollErrorNoticeShown) {
                    this._eventPollErrorNoticeShown = false;
                    this._setConnectionStatus(ConnectionStatus.CONNECTED);
                    this._pollEvents(this._eventPollGeneration);
                }
                return Promise.resolve();
            }
        }
        if (!options.reconnect) {
            this._connectionTarget = this._resolveConnectionTarget(sandbox);
            this._confirmedBuild = null;
        }
        this._connectionAttempt++;
        const mode = this._buildMode;
        const traceDelay = this._traceDelaySeconds;
        this._connecting = true;
        this._resetObservationForConnection();
        if (options.reconnect) {
            this._buildMode = mode;
            this._traceDelaySeconds = traceDelay;
        }
        const opening = this._dial(() => this._authenticate(options));
        this._openPromise = opening;
        const clear = () => {
            if (this._openPromise === opening) {
                this._openPromise = null;
                this._cancelDial = null;
                if (this._connecting) {
                    this._connecting = false;
                    this._emitObservation();
                }
            }
        };
        opening.then(clear, clear);
        return opening;
    }

    /**
     * Open one browser transport. Pairing can continue across its lifetime.
     * @param onOpen
     * @param deadline
     */
    _dial (onOpen, deadline = Infinity) {
        const attempt = this._connectionAttempt;
        return new Promise((resolve, reject) => {
            const socket = new WebSocket(this._bridgeUrl(this._connectionTarget.sandboxRoute), [
                BRIDGE_TRANSPORT_PROBE_PROTOCOL, BRIDGE_TRANSPORT_PROTOCOL
            ]);
            this._socket = socket;
            this._nextRequestId = 1;
            let opened = false;
            const timer = this._setConnectionTimer(() => {
                const error = new Error('McRemote Bridge connection did not open');
                error.localReason = 'connect_timeout';
                this._loseConnection(socket, error);
                reject(error);
                socket.close();
            }, Math.min(this._connectionPolicy.connectTimeoutMs, deadline - this._connectionClock.now()));
            this._cancelDial = error => {
                this._connectionClock.clearTimeout(timer);
                reject(error);
            };
            socket.addEventListener('open', () => {
                if (socket !== this._socket) return;
                opened = true;
                this._connectionClock.clearTimeout(timer);
                this._lastReceiveAt = this._connectionClock.now();
                if (socket.protocol !== BRIDGE_TRANSPORT_PROTOCOL) {
                    const error = new Error('McRemote Bridge transport is incompatible');
                    error.reason = 'bridge_transport_incompatible';
                    this._loseConnection(socket, error, ConnectionStatus.ERROR);
                    reject(error);
                    socket.close(1002, error.reason);
                    return;
                }
                Promise.resolve(onOpen()).then(resolve, error => {
                    if (attempt !== this._connectionAttempt) {
                        reject(error);
                        return;
                    }
                    const active = this._socket;
                    if (active) {
                        this._loseConnection(active, error, ConnectionStatus.ERROR);
                        active.close(error.reason === 'protocol_mismatch' ? 1002 : 1000);
                    } else {
                        this._setConnectionStatus(ConnectionStatus.ERROR, error);
                    }
                    reject(error);
                });
            });
            socket.addEventListener('message', event => {
                if (socket === this._socket) this._onMessage(event);
            });
            socket.addEventListener('error', () => {
                if (socket !== this._socket) return;
                const error = new Error('bridge connection error');
                log.error('McRemote: bridge connection error');
                if (!opened || !this._pairingInProgress) reject(error);
                this._connectionClock.clearTimeout(timer);
                this._loseConnection(socket, error, ConnectionStatus.ERROR);
                socket.close();
            });
            socket.addEventListener('close', event => {
                this._connectionClock.clearTimeout(timer);
                if (socket !== this._socket) return;
                const error = new Error('bridge connection closed');
                error.code = event && event.code;
                error.reason = event && event.reason;
                if (!opened || !this._pairingInProgress) reject(error);
                this._loseConnection(socket, error);
            });
        });
    }

    /**
     * Retire one transport and every operation owned by it, once.
     * @param socket
     * @param error
     * @param status
     */
    _loseConnection (socket, error, status = ConnectionStatus.CLOSED) {
        if (socket !== this._socket) return;
        const unconfirmedBuild = this._connectionStatus === ConnectionStatus.CONNECTED &&
            this._fastEpochs.has(this._connectionEpoch) && error.localReason !== 'connection_target_changed';
        this._socket = null;
        this._displayAlias = '';
        this._buildContext = null;
        this._playerPosCache = null;
        this._playerPoseCache = null;
        this._blockInfoMonitorCache.clear();
        this._blockInfoMonitorPending.clear();
        this._heightMonitorCache.clear();
        this._heightMonitorPending.clear();
        this._heightNotFoundNoticeKeys.clear();
        this._resetEventState();
        this._transportDiagnostic = this._errorInfo(error);
        this._setConnectionStatus(status, error);
        this._resetCatalog();
        this._rejectPending(error);
        this._rejectOutboundQueue(error);
        if (unconfirmedBuild) {
            this._actionableCommandError('connection.flush',
                new McRemoteCompletionUnknownError(error.message, this._connectionEpoch, true));
        }
        this._emitConnectionEvent('disconnected', {eventLoss: true,
            invalidated: ['entity_handles', 'event_cursor', 'catalog'],
            diagnostic: this._errorInfo(error)});
    }

    _setConnectionTimer (fn, ms) {
        const timer = this._connectionClock.setTimeout(fn, ms);
        if (timer && typeof timer.unref === 'function') timer.unref();
        return timer;
    }

    /**
     * @param {number} generation target selection owning an asynchronous operation.
     */
    _assertTargetGeneration (generation) {
        if (generation !== this._targetGeneration) {
            const reason = this._generationResetReason || 'connection_target_changed';
            let message = 'McRemote connection target changed';
            if (reason === 'connection_cancelled') {
                message = 'McRemote connection cancelled';
            } else if (reason === 'session_token_forgotten') {
                message = 'McRemote session token forgotten';
            }
            throw Object.assign(new McRemoteNotSentError(message, this._connectionEpoch),
                {localReason: reason});
        }
    }

    /** All pending waits share the connection's last reception clock. */
    _armResponseTimer () {
        this._connectionClock.clearTimeout(this._responseTimer);
        this._responseTimer = null;
        const waits = [...this._pending.values()].filter(pending => pending.sent);
        if (!waits.length) return;
        const timeout = Math.max(...waits.map(pending => pending.idleTimeoutMs));
        const remaining = Math.max(0, this._lastReceiveAt + timeout - this._connectionClock.now());
        const socket = this._socket;
        this._responseTimer = this._setConnectionTimer(() => {
            if (socket !== this._socket) return;
            const error = new Error('McRemote connection stopped responding');
            error.origin = 'client';
            error.localReason = 'response_idle_timeout';
            this._loseConnection(socket, error);
            socket.close();
        }, remaining);
    }

    /** Resume only new calls: requests from the retired epoch are never replayed. */
    _ensureConnection () {
        if (this._socket && this._socket.readyState === WebSocket.OPEN &&
            this._connectionStatus === ConnectionStatus.CONNECTED) return null;
        if (this._reconnectPromise) return this._reconnectPromise;
        if (!this._hasConnected) return null;
        if (!this._connectionPolicy.autoReconnect) {
            const guidance = new Error('not connected to McRemote server');
            guidance.reason = 'not_connected';
            this._notifyDisconnectedCommand(guidance);
            return Promise.reject(new McRemoteNotSentError('McRemote automatic reconnect is disabled',
                this._connectionEpoch));
        }
        const generation = this._targetGeneration;
        const startedAt = this._connectionClock.now();
        let delay = this._connectionPolicy.reconnectInitialDelayMs;
        const attempt = () => {
            this._assertTargetGeneration(generation);
            return this._open(void 0, {reconnect: true}).catch(error => {
                this._assertTargetGeneration(generation);
                if (this._isAuthError(error) || error.reason === 'protocol_mismatch' ||
                error.reason === 'bridge_transport_incompatible' || error.reason === 'connection_disabled' ||
                error.origin === 'server') {
                    const failure = new McRemoteNotSentError('McRemote reconnect requires attention',
                        this._connectionEpoch);
                    failure.localReason = this._isAuthError(error) ? 'pairing_required' : error.reason;
                    failure.cause = error;
                    throw failure;
                }
                const remaining = this._connectionPolicy.reconnectTimeoutMs -
                (this._connectionClock.now() - startedAt);
                if (remaining <= 0) {
                    throw Object.assign(new McRemoteNotSentError('McRemote reconnect failed', this._connectionEpoch),
                        {localReason: 'connection_failed'});
                }
                const waiting = Math.min(remaining, this._connectionPolicy.reconnectMaxDelayMs,
                    delay * (0.5 + this._connectionClock.random()));
                delay = Math.min(this._connectionPolicy.reconnectMaxDelayMs, delay * 2);
                return this._delay(waiting).then(() => {
                    if (this._connectionClock.now() - startedAt >= this._connectionPolicy.reconnectTimeoutMs) {
                        throw Object.assign(
                            new McRemoteNotSentError('McRemote reconnect failed', this._connectionEpoch),
                            {localReason: 'connection_failed'});
                    }
                    return attempt();
                });
            });
        };
        const reconnecting = attempt();
        this._reconnectPromise = reconnecting;
        const clear = () => {
            if (this._reconnectPromise === reconnecting) this._reconnectPromise = null;
        };
        reconnecting.then(clear, clear);
        return reconnecting;
    }

    _emitConnectionEvent (type, details = {}) {
        if (this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_CONNECTION_EVENT, freezeSnapshot(Object.assign({
                type, epoch: this._connectionEpoch
            }, this._sanitizeWireValue(details))));
        }
    }

    /**
     * Send the hello handshake. The build context falls back to the server
     * defaults (overworld, origin 200,0,200) and auth is added through
     * auth:{token} when a token is available.
     * @param options
     * @returns {Promise} resolves when the handshake is acknowledged.
     * @private
     */
    _hello (options = {}) {
        const params = {
            protocol: PROTOCOL_VERSION,
            client: this._clientInfo()
        };
        if (options.build) params.build = options.build;
        else if (options.reconnect && this._confirmedBuild) params.build = this._confirmedBuild;
        const previousHello = this._lastSuccessfulHello;
        const previousEpoch = this._connectionEpoch;
        const token = this._readSessionToken();
        if (token) params.auth = {token};
        const socket = this._socket;
        return this._request('hello', params).then(result => {
            if (socket !== this._socket || socket.readyState !== WebSocket.OPEN) {
                throw new McRemoteCompletionUnknownError('McRemote connection closed after hello',
                    this._connectionEpoch);
            }
            this._assertCompatibleProtocol(result && result.protocol);
            this._recordHelloInfo(result);
            this._confirmedBuild = this._buildContext;
            this._connectionEpoch++;
            this._hasConnected = true;
            this._lastSuccessfulHello = freezeSnapshot(this._sanitizeWireValue(result));
            if (options.reconnect) {
                const changed = key => JSON.stringify(previousHello && previousHello[key]) !==
                    JSON.stringify(result[key]);
                this._emitConnectionEvent('reconnected', {
                    previousEpoch,
                    previousHello,
                    hello: this._lastSuccessfulHello,
                    eventLoss: true,
                    serverChanged: changed('server'),
                    sessionChanged: changed('session'),
                    catalogHashChanged: changed('catalogHash'),
                    invalidated: ['entity_handles', 'event_cursor', 'catalog'],
                    excludedEpochs: [...this._fastEpochs].filter(epoch => epoch !== this._connectionEpoch)
                });
            }
            if (!this._displayAlias) this._displayAlias = createDisplayAlias();
            this._setConnectionStatus(ConnectionStatus.CONNECTED);
            this._disconnectedCommandNoticeShown = false;
            this._catalogPromise = this._acquireCatalog(result);
            this._startEventPoller();
            return result;
        });
    }

    /**
     * @param {string} serverProtocol - protocol advertised by the server.
     * @param {string} [clientProtocol] - client protocol, overridden by tests.
     * @returns {boolean} whether the server can satisfy this client.
     * @private
     */
    _isProtocolCompatible (serverProtocol, clientProtocol = PROTOCOL_VERSION) {
        const parse = version => {
            const match = typeof version === 'string' && /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
            return match ? match.slice(1).map(Number) : null;
        };
        const server = parse(serverProtocol);
        const client = parse(clientProtocol);
        return Boolean(server && client && server[0] === client[0] && server[1] >= client[1]);
    }

    /**
     * Reject a successful hello response that advertises an incompatible wire protocol.
     * @param {string} serverProtocol - protocol advertised by the server.
     * @private
     */
    _assertCompatibleProtocol (serverProtocol) {
        if (this._isProtocolCompatible(serverProtocol)) return;
        const error = new Error(
            `McRemote protocol mismatch: client ${PROTOCOL_VERSION}, server ${serverProtocol || 'missing'}`
        );
        error.reason = 'protocol_mismatch';
        error.data = {
            reason: error.reason,
            client_protocol: PROTOCOL_VERSION,
            server_protocol: serverProtocol || null
        };
        throw error;
    }

    /**
     * @returns {object} client metadata shared by hello and pairBegin.
     * @private
     */
    _clientInfo () {
        return {
            name: 'scratch-mcremote',
            version: CLIENT_VERSION,
            locale: formatMessage.setup().locale
        };
    }

    /**
     * Run hello first. If the server requires auth or rejects the stored token,
     * obtain a fresh session token through auth.pairBegin/auth.pairPoll and
     * retry hello with the saved token.
     * @param options
     * @returns {Promise} resolves after an authenticated or auth-optional hello.
     * @private
     */
    async _authenticate (options = {}) {
        const generation = this._targetGeneration;
        try {
            return await this._hello(options).then(() => {});
        } catch (error) {
            this._assertTargetGeneration(generation);
            if (!this._isAuthError(error)) throw error;
            this._clearSessionToken();
            let authError = error;
            if (error.reason !== 'auth_required') {
                try {
                    return await this._hello(options).then(() => {});
                } catch (nextError) {
                    if (nextError.reason !== 'auth_required') throw nextError;
                    authError = nextError;
                }
            }
            if (options.reconnect) {
                this._notifyPairingRequired(authError);
                throw authError;
            }
            this._setConnectionStatus(ConnectionStatus.PAIRING, authError);
            this._pairingInProgress = true;
            try {
                await this._pair();
                this._assertTargetGeneration(generation);
                await this._hello(options);
                this._assertTargetGeneration(generation);
                this._firePairingComplete();
            } finally {
                if (generation === this._targetGeneration) {
                    this._pairingInProgress = false;
                    this._setPairCode('');
                }
            }
        }
    }

    /**
     * Start and complete the polling pair flow.
     * @returns {Promise} resolves once the token has been saved.
     * @private
     */
    _pair () {
        const generation = this._targetGeneration;
        return this._request('auth.pairBegin', {
            token_type: 'session',
            client: this._clientInfo()
        }).then(result => {
            this._assertTargetGeneration(generation);
            const pairingId = result && result.pairing_id;
            const expiresIn = Number(result && result.expires_in) || 120;
            this._setPairCode(result && result.pair_code);
            return this._pollPair(pairingId, this._connectionClock.now() + (expiresIn * 1000), generation);
        });
    }

    /**
     * Poll until the pairing completes or expires.
     * @param {string} pairingId - Wire correlation id from auth.pairBegin.
     * @param {number} expiresAt - Unix time in ms when polling should stop.
     * @param {number} generation target selection owning this pair flow.
     * @returns {Promise} resolves once the token has been saved.
     * @private
     */
    async _pollPair (pairingId, expiresAt, generation = this._targetGeneration) {
        this._assertTargetGeneration(generation);
        if (this._connectionClock.now() >= expiresAt) {
            const error = new Error('pair_expired');
            error.origin = 'client';
            error.localReason = 'pair_expired';
            throw error;
        }
        if (!this._socket || this._socket.readyState !== WebSocket.OPEN) {
            try {
                await this._dial(() => {}, expiresAt);
            } catch (error) {
                if (error && (error.localReason === 'connection_cancelled' ||
                    error.localReason === 'connection_target_changed')) {
                    throw error;
                }
                this._assertTargetGeneration(generation);
                if (error.reason === 'bridge_transport_incompatible') throw error;
                const remaining = expiresAt - this._connectionClock.now();
                if (remaining > 0) await this._delay(Math.min(this._pairPollIntervalMs, remaining));
            }
            return this._pollPair(pairingId, expiresAt, generation);
        }
        let result;
        try {
            result = await this._request('auth.pairPoll', {pairing_id: pairingId});
        } catch (error) {
            if (error && (error.localReason === 'connection_cancelled' ||
                error.localReason === 'connection_target_changed')) {
                throw error;
            }
            this._assertTargetGeneration(generation);
            if (!(error instanceof McRemoteCompletionUnknownError) && !(error instanceof McRemoteNotSentError)) {
                throw error;
            }
            await this._delay(this._pairPollIntervalMs);
            return this._pollPair(pairingId, expiresAt, generation);
        }
        this._assertTargetGeneration(generation);
        if (result && result.status === 'ok' && result.token) {
            this._saveSessionToken(result.token);
            this._setPairCode('');
            return;
        }
        await this._delay(this._pairPollIntervalMs);
        return this._pollPair(pairingId, expiresAt, generation);
    }

    /**
     * @param {number} ms - Milliseconds to wait.
     * @returns {Promise} resolves after the delay.
     * @private
     */
    _delay (ms) {
        return new Promise(resolve => this._connectionClock.setTimeout(resolve, ms));
    }

    /**
     * @param {string} pairCode - Six digit wire pair code.
     * @private
     */
    _setPairCode (pairCode) {
        const raw = Cast.toString(pairCode).replace(/\D/g, '');
        this._pairCode = raw.length === 6 ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw;
        this._pairCommand = this._pairCode ? `/mcremote pair ${this._pairCode}` : '';
        this._emitObservation();
    }

    /**
     * Start pairing-complete hats after the token is stored.
     * @private
     */
    _firePairingComplete () {
        if (this.runtime && typeof this.runtime.startHats === 'function') {
            this.runtime.startHats('mcremote_whenPaired');
        }
    }

    /**
     * @param {Error} error - JSON-RPC error.
     * @returns {boolean} true when the reason requires token discard.
     * @private
     */
    _isAuthError (error) {
        return error && AUTH_REASONS.indexOf(error.reason) !== -1;
    }

    _notifyPairingRequired (error) {
        if (this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_ACTIONABLE_ERROR,
                {...this._errorInfo(error), localReason: 'pairing_required'});
        }
    }

    /**
     * @param {string} method - JSON-RPC method.
     * @returns {boolean} true when the request is part of session setup.
     * @private
     */
    _isSessionSetupMethod (method) {
        return method === 'hello' || method.indexOf('auth.') === 0;
    }

    /**
     * @returns {?Storage} localStorage-like object when available.
     * @private
     */
    _storage () {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    }

    /**
     * @param {string} [sandboxRoute] - target route owning the token.
     * @returns {string} saved session token, or empty string.
     * @private
     */
    _readSessionToken (sandboxRoute = this._currentConnectionTarget().sandboxRoute) {
        const storage = this._storage();
        if (!storage || !sandboxRoute) return '';
        try {
            return storage.getItem(this._sessionTokenStorageKey(sandboxRoute)) || '';
        } catch {
            return '';
        }
    }

    /**
     * @param {string} token - Session token returned by auth.pairPoll.
     * @private
     */
    _saveSessionToken (token) {
        const storage = this._storage();
        if (!storage) return;
        try {
            storage.setItem(this._sessionTokenStorageKey(), token);
        } catch {
            // localStorage can be unavailable in private browsing or tests.
        }
        this._emitObservation();
    }

    /**
     * @param {string} [sandboxRoute] - target route owning the token.
     * @private
     */
    _clearSessionToken (sandboxRoute = this._currentConnectionTarget().sandboxRoute) {
        const storage = this._storage();
        if (!storage || !sandboxRoute) return;
        try {
            storage.removeItem(this._sessionTokenStorageKey(sandboxRoute));
        } catch {
            // localStorage can be unavailable in private browsing or tests.
        }
    }

    /**
     * @param {string} [sandboxRoute] - target route owning the token.
     * @returns {string} route-scoped session token storage key.
     * @private
     */
    _sessionTokenStorageKey (sandboxRoute = this._currentConnectionTarget().sandboxRoute) {
        const prefix = this._runtimeConfig().targetRouting === 'id' ?
            'mcremote.sessionToken.v2:' : SESSION_TOKEN_STORAGE_KEY_PREFIX;
        return `${prefix}${encodeURIComponent(sandboxRoute)}`;
    }

    /**
     * Reject every response wait as a client-side completion-unknown failure.
     * @param {Error} error - the rejection reason.
     * @private
     */
    _rejectPending (error) {
        const delivery = error.reason === 'backpressure' || error.reason === 'capacity_exhausted';
        for (const pending of this._pending.values()) {
            const ErrorType = pending.sent ? McRemoteCompletionUnknownError : McRemoteNotSentError;
            const failure = new ErrorType(error.message, this._connectionEpoch, delivery);
            pending.reject(failure);
            this._emitConnectionEvent('request-failed', {method: pending.method,
                completionUnknown: Boolean(failure.completionUnknown),
                notSent: Boolean(failure.notSent)});
        }
        this._pending.clear();
        this._armResponseTimer();
        if (this._frameLog.length > FRAME_LOG_LIMIT) {
            const trimmed = this._frameLog.length - FRAME_LOG_LIMIT;
            this._frameLog.splice(0, trimmed);
            this._droppedFrameCount += trimmed;
        }
    }

    /**
     * Reject registrations which have not reached the active connection yet.
     * An incremented generation prevents a late transition completion from
     * draining work into a replacement connection.
     * @param {Error} error - rejection reason.
     * @private
     */
    _rejectOutboundQueue (error) {
        this._outboundQueueGeneration++;
        const failure = new McRemoteNotSentError(error.message, this._connectionEpoch,
            error.reason === 'backpressure' || error.reason === 'capacity_exhausted');
        for (const entry of this._outboundQueue) entry.reject(failure);
        this._outboundQueue = [];
        this._outboundQueueBusy = false;
    }

    /**
     * Handle an inbound JSON-RPC message from the bridge, correlating replies
     * by id. Non-JSON messages and replies for unknown ids are dropped.
     * @param {MessageEvent} event - the socket message event.
     * @private
     */
    _onMessage (event) {
        this._lastReceiveAt = this._connectionClock.now();
        this._armResponseTimer();
        let msg;
        try {
            msg = JSON.parse(event.data);
        } catch {
            log.warn(`McRemote: dropping non-JSON bridge message: ${event.data}`);
            return;
        }
        const pending = this._pending.get(msg.id);
        let emptyPoll = false;
        if (pending && pending.method === 'events.poll' && !msg.error) {
            try {
                const parsed = validateEventPollResult(msg.result, pending.params[0], this._eventStatus);
                emptyPoll = parsed.events.length === 0 && parsed.lossDelta === 0 &&
                    parsed.status.cursor === pending.params[0] &&
                    parsed.status.latestSequence === this._eventStatus.latestSequence;
            } catch {
                // Preserve invalid responses so the observer can show why polling stopped.
            }
        }
        if (emptyPoll) {
            const sentIndex = this._frameLog.findIndex(frame => frame.direction === 'send' &&
                frame.method === 'events.poll' && frame.id === msg.id);
            if (sentIndex >= 0) {
                this._frameLog.splice(sentIndex, 1);
                this._emitObservation();
            }
        } else {
            this._appendFrame('receive', msg, pending && pending.method);
        }
        if (!pending) return;
        this._pending.delete(msg.id);
        this._armResponseTimer();
        if (msg.error) {
            const error = new Error(msg.error.message || 'McRemote error');
            error.code = msg.error.code;
            error.data = msg.error.data;
            error.origin = 'server';
            error.method = pending.method;
            if (msg.error.data) error.reason = msg.error.data.reason;
            const authError = this._isAuthError(error);
            if (authError) {
                this._clearSessionToken();
                if (this._connectionStatus === ConnectionStatus.CONNECTED &&
                    !this._isSessionSetupMethod(pending.method) && !this._isAuthError(this._lastError)) {
                    this._setConnectionStatus(ConnectionStatus.CONNECTED, error);
                    this._notifyPairingRequired(error);
                }
            }
            if (pending.method === 'hello' && !authError) {
                this._setConnectionStatus(ConnectionStatus.ERROR, error);
            } else if (pending.showOperationError && error.reason !== 'expected_hello') {
                // Record the rejection before a block turns it into a warning or a reporter value.
                this._lastOperationError = this._errorInfo(error);
                this._lastOperationErrorId++;
                this._emitObservation();
            }
            pending.reject(error);
            // expected_hello mandates server-side close even if Bridge retains its WebSocket.
            if (error.reason === 'expected_hello') {
                const socket = this._socket;
                this._loseConnection(socket, error);
                socket.close();
            }
        } else {
            if (pending.method === 'build.setOrigin' || pending.method === 'build.setDimension') {
                try {
                    this._confirmedBuild = buildContext(msg.result, `${pending.method} result`);
                    this._buildContext = this._confirmedBuild;
                } catch (error) {
                    pending.reject(error);
                    return;
                }
            }
            if (pending.method === 'connection.flush') {
                this._emitConnectionEvent('flush', {
                    previousFlushEpoch: this._flushEpoch,
                    excludedEpochs: [...this._fastEpochs].filter(epoch => epoch !== this._connectionEpoch)
                });
                this._flushEpoch = this._connectionEpoch;
                if (pending.fastSendCount === this._fastSendCount) {
                    this._fastEpochs.delete(this._connectionEpoch);
                }
            }
            pending.resolve(msg.result);
        }
    }

    /**
     * Polling is enabled only in a complete Scratch runtime. Lightweight unit
     * harnesses without script discovery keep their existing request ordering.
     * @returns {boolean} whether event hats can be started.
     * @private
     */
    _eventPollingAvailable () {
        return Boolean(this.runtime &&
            typeof this.runtime.startHats === 'function' &&
            typeof this.runtime.allScriptsByOpcodeDo === 'function');
    }

    /**
     * Start exactly one non-destructive poll loop for the current connection.
     * @private
     */
    _startEventPoller () {
        if (!this._eventPollingAvailable()) return;
        const generation = ++this._eventPollGeneration;
        this._eventPollPromise = null;
        this._eventStatus = initialEventStatus();
        this._eventPollErrorNoticeShown = false;
        this._pollEvents(generation);
    }

    /**
     * @param {object} event immutable validated event DTO.
     * @private
     */
    _dispatchEvent (event) {
        if (!sameBuildContext(event, this._buildContext)) return;
        const opcode = EVENT_HAT_OPCODES[event.type];
        if (!opcode || !this.runtime || typeof this.runtime.startHats !== 'function') return;
        this.runtime.startHats(opcode, {}, null, {
            allowConcurrentThreads: true,
            extensionContext: {mcremoteEvent: event}
        });
    }

    /**
     * Notify the editor without turning a recoverable ring loss into a broken
     * Minecraft control connection.
     * @param {object} status current cumulative event status.
     * @private
     */
    _notifyEventLoss (status) {
        const error = new Error('Some Minecraft events were lost before Scratch could receive them.');
        error.reason = 'event_loss';
        error.data = {
            reason: error.reason,
            overflow_dropped_total: status.overflowDroppedTotal,
            capacity_dropped_total: status.capacityDroppedTotal
        };
        log.warn(`McRemote: events.poll reported loss: overflow=${status.overflowDroppedTotal}, ` +
            `capacity=${status.capacityDroppedTotal}`);
        if (this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_ACTIONABLE_ERROR, this._errorInfo(error));
        }
    }

    /**
     * Stop a malformed or failed poll loop while leaving other commands usable.
     * @param {Error} error poll failure.
     * @private
     */
    _failEventPoller (error) {
        this._eventPollGeneration++;
        this._eventPollPromise = null;
        if (this._eventPollErrorNoticeShown) return;
        this._eventPollErrorNoticeShown = true;
        log.warn(`McRemote: events.poll stopped: ${error.reason || error.message}`);
        if (this._isAuthError(error)) return;
        this._lastError = {...this._errorInfo(error), method: 'events.poll'};
        this._emitObservation();
        if (this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_ACTIONABLE_ERROR, this._lastError);
        }
    }

    /**
     * @param {number} generation current event poll generation.
     * @param {boolean} idle whether the preceding result was empty.
     * @private
     */
    _scheduleEventPoll (generation, idle) {
        const wait = idle ? this._delay(EVENT_POLL_IDLE_INTERVAL_MS) : Promise.resolve();
        wait.then(() => {
            if (generation !== this._eventPollGeneration ||
                this._connectionStatus !== ConnectionStatus.CONNECTED) return;
            this._pollEvents(generation);
        });
    }

    /**
     * Request one batch. The cursor advances only after strict validation and
     * successful receipt, so a lost response can be requested again safely.
     * @param {number} generation current event poll generation.
     * @private
     */
    _pollEvents (generation) {
        if (generation !== this._eventPollGeneration ||
            this._connectionStatus !== ConnectionStatus.CONNECTED || this._eventPollPromise) return;
        const afterSequence = this._eventStatus.cursor;
        const polling = this._request('events.poll', [afterSequence]);
        this._eventPollPromise = polling;
        polling.then(result => {
            if (generation !== this._eventPollGeneration || this._eventPollPromise !== polling) return;
            this._eventPollPromise = null;
            let parsed;
            try {
                parsed = validateEventPollResult(result, afterSequence, this._eventStatus);
            } catch (error) {
                this._failEventPoller(error);
                return;
            }
            this._eventStatus = parsed.status;
            if (parsed.lossDelta > 0) this._notifyEventLoss(parsed.status);
            for (const event of parsed.events) this._dispatchEvent(event);
            this._scheduleEventPoll(generation, parsed.events.length === 0);
        }, error => {
            if (generation !== this._eventPollGeneration || this._eventPollPromise !== polling) return;
            this._eventPollPromise = null;
            this._failEventPoller(error);
        });
    }

    /**
     * Reject a send before assigning a request id when the active connection
     * cannot accept commands.
     * @param {string} method - JSON-RPC method.
     * @returns {?Error} error when sending is unavailable.
     * @private
     */
    _sendGuardError (method) {
        if (!this._runtimeConfig().connectionEnabled) {
            const error = this._connectionDisabledError();
            if (!this._isSessionSetupMethod(method)) this._notifyDisconnectedCommand(error);
            return error;
        }
        if (!this._socket || this._socket.readyState !== WebSocket.OPEN) {
            const error = new Error('not connected to bridge');
            error.reason = 'not_connected';
            if (!this._isSessionSetupMethod(method)) this._notifyDisconnectedCommand(error);
            return error;
        }
        if (!this._isSessionSetupMethod(method) && this._connectionStatus !== ConnectionStatus.CONNECTED) {
            const error = new Error('not connected to McRemote server');
            error.reason = 'not_connected';
            this._notifyDisconnectedCommand(error);
            return error;
        }
        return null;
    }

    /**
     * @param {string} payload - encoded WebSocket message.
     * @returns {number} UTF-8 byte length.
     * @private
     */
    _payloadByteLength (payload) {
        return new TextEncoder().encode(payload).byteLength;
    }

    /**
     * Wait until the browser WebSocket's finite outbound buffer can accept the
     * payload. A stalled transport fails the connection instead of silently
     * discarding a FAST notification or growing an application queue forever.
     * @param {WebSocket} socket - connection generation which owns the send.
     * @param {number} payloadBytes - encoded payload size.
     * @returns {?Promise} null when capacity is already available.
     * @private
     */
    _waitForOutboundCapacity (socket, payloadBytes) {
        if (payloadBytes > OUTBOUND_BUFFER_LIMIT_BYTES) {
            const error = new Error('McRemote outbound message exceeds the transport limit');
            error.reason = 'capacity_exhausted';
            if (socket && socket.readyState === WebSocket.OPEN) socket.close(1011, error.reason);
            return Promise.reject(error);
        }
        const hasCapacity = () => socket === this._socket &&
            socket.readyState === WebSocket.OPEN &&
            socket.bufferedAmount + payloadBytes <= OUTBOUND_BUFFER_LIMIT_BYTES;
        if (hasCapacity()) return null;

        const startedAt = this._connectionClock.now();
        const poll = () => {
            if (socket !== this._socket || socket.readyState !== WebSocket.OPEN) {
                const error = new Error('McRemote connection closed during backpressure');
                error.reason = 'transport_lost';
                return Promise.reject(error);
            }
            if (hasCapacity()) return Promise.resolve();
            if (this._connectionClock.now() - startedAt >= OUTBOUND_BACKPRESSURE_TIMEOUT_MS) {
                const error = new Error('McRemote outbound transport remained full');
                error.reason = 'backpressure';
                socket.close(1011, error.reason);
                return Promise.reject(error);
            }
            return this._delay(OUTBOUND_BACKPRESSURE_POLL_MS).then(poll);
        };
        return poll();
    }

    /**
     * Send one observer-visible JSON-RPC frame, waiting only when browser
     * transport capacity is currently exhausted.
     * @param {object} message - raw JSON-RPC message.
     * @returns {?Promise} null for an immediate send, otherwise send completion.
     * @private
     */
    _sendJsonRpc (message) {
        const socket = this._socket;
        const payload = JSON.stringify(message);
        const wirePayload = ONE_SHOT_METHODS.has(message.method) ? JSON.stringify({
            [ONE_SHOT_HINT_KEY]: ONE_SHOT_HINT,
            payload
        }) : payload;
        const send = () => {
            if (socket !== this._socket || socket.readyState !== WebSocket.OPEN) {
                const error = new Error('McRemote connection changed before send');
                error.reason = 'transport_lost';
                throw error;
            }
            const pending = this._pending.get(message.id);
            const hadWait = [...this._pending.values()].some(entry => entry.sent);
            if (pending) pending.sent = true;
            try {
                socket.send(wirePayload);
            } catch (error) {
                if (pending) pending.sent = false;
                throw error;
            }
            if (pending && !hadWait) this._lastReceiveAt = this._connectionClock.now();
            if (pending && pending.method === 'connection.flush') pending.fastSendCount = this._fastSendCount;
            if (!Object.prototype.hasOwnProperty.call(message, 'id') &&
                (message.method === 'world.setBlock' || message.method === 'world.setBlocks')) {
                this._fastSendCount++;
                this._fastEpochs.add(this._connectionEpoch);
            }
            this._armResponseTimer();
            this._appendFrame('send', message);
        };
        const waiting = this._waitForOutboundCapacity(socket, this._payloadByteLength(wirePayload));
        if (!waiting) {
            send();
            return null;
        }
        return waiting.then(send);
    }

    /**
     * Start one request immediately on the current connection.
     * @param {string} method - JSON-RPC method.
     * @param {Array|object} params - request params.
     * @param options
     * @returns {{release: ?Promise, completion: Promise}} local-send and response promises.
     * @private
     */
    _startRequest (method, params, options = {}) {
        const guardError = this._sendGuardError(method);
        if (guardError) return {release: null, completion: Promise.reject(guardError)};

        const id = this._nextRequestId++;
        let resolveResponse;
        let rejectResponse;
        const response = new Promise((resolve, reject) => {
            resolveResponse = resolve;
            rejectResponse = reject;
        });
        const message = {jsonrpc: '2.0', id, method, params};
        const pendingEntry = {resolve: resolveResponse,
            reject: rejectResponse,
            method,
            params,
            sent: false,
            // Background requests have their own status and should not replace the user's last operation.
            showOperationError: options.showOperationError !== false && !this._isSessionSetupMethod(method) &&
                method !== 'catalog.get' && method !== 'events.poll',
            idleTimeoutMs: Math.max(this._connectionPolicy.requestIdleTimeoutMs,
                options.requestIdleTimeoutMs || 0)};
        this._pending.set(id, pendingEntry);

        let release;
        try {
            release = this._sendJsonRpc(message);
        } catch (error) {
            this._pending.delete(id);
            this._armResponseTimer();
            rejectResponse(new McRemoteNotSentError(error.message, this._connectionEpoch,
                error.reason === 'backpressure' || error.reason === 'capacity_exhausted'));
            return {release: null, completion: response};
        }
        if (!release) return {release: null, completion: response};

        const sent = release.catch(error => {
            const pending = this._pending.get(id);
            if (pending === pendingEntry) {
                this._pending.delete(id);
                pending.reject(new McRemoteNotSentError(error.message, this._connectionEpoch,
                    error.reason === 'backpressure' || error.reason === 'capacity_exhausted'));
                this._armResponseTimer();
            }
        });
        return {
            release: sent,
            completion: Promise.all([sent, response]).then(values => values[1])
        };
    }

    /**
     * Start one JSON-RPC notification. Its completion confirms only local
     * transport acceptance, never server-side success.
     * @param {string} method - JSON-RPC method.
     * @param {Array} params - positional params.
     * @returns {{release: ?Promise, completion: Promise}} send operation.
     * @private
     */
    _startNotification (method, params) {
        const guardError = this._sendGuardError(method);
        if (guardError) return {release: null, completion: Promise.reject(guardError)};
        const epoch = this._connectionEpoch;
        let release;
        try {
            release = this._sendJsonRpc({jsonrpc: '2.0', method, params});
        } catch (error) {
            return {release: null,
                completion: Promise.reject(new McRemoteNotSentError(error.message,
                    epoch, error.reason === 'backpressure' || error.reason === 'capacity_exhausted'))};
        }
        const completion = release ? release.catch(error => {
            throw new McRemoteNotSentError(error.message, epoch,
                error.reason === 'backpressure' || error.reason === 'capacity_exhausted');
        }) : Promise.resolve();
        return {release, completion};
    }

    /**
     * Register a send operation in connection order. `release` fences later
     * registrations; `completion` controls only the invoking Scratch block.
     * @param {function(): {release: ?Promise, completion: Promise}} start - operation factory.
     * @returns {Promise} operation completion.
     * @private
     */
    _enqueueOutbound (start) {
        if (this._outboundQueue.length >= OUTBOUND_QUEUE_LIMIT) {
            const error = new McRemoteNotSentError('McRemote outbound registration queue is full',
                this._connectionEpoch, true);
            if (this._socket && this._socket.readyState === WebSocket.OPEN) {
                this._socket.close(1011, 'backpressure');
            }
            return Promise.reject(error);
        }
        return new Promise((resolve, reject) => {
            this._outboundQueue.push({start, resolve, reject});
            this._drainOutboundQueue();
        });
    }

    /**
     * Drain registrations synchronously until a send or mode-transition fence
     * requires waiting.
     * @private
     */
    _drainOutboundQueue () {
        if (this._outboundQueueBusy) return;
        while (this._outboundQueue.length) {
            const entry = this._outboundQueue.shift();
            let operation;
            try {
                operation = entry.start();
            } catch (error) {
                entry.reject(error);
                continue;
            }
            Promise.resolve(operation.completion).then(entry.resolve, entry.reject);
            if (operation.release) {
                const generation = this._outboundQueueGeneration;
                this._outboundQueueBusy = true;
                Promise.resolve(operation.release)
                    .then(() => {}, () => {})
                    .then(() => {
                        if (generation !== this._outboundQueueGeneration) return;
                        this._outboundQueueBusy = false;
                        this._drainOutboundQueue();
                    });
                return;
            }
        }
    }

    /**
     * Send a JSON-RPC request and await its reply.
     * @param {string} method - the dot-namespaced command name.
     * @param {Array|object} params - positional args (object for hello).
     * @param options
     * @returns {Promise} resolves with the reply result.
     * @private
     */
    _request (method, params, options = {}) {
        if (this._isSessionSetupMethod(method)) return this._startRequest(method, params, options).completion;
        const reconnect = this._ensureConnection();
        const send = () => this._enqueueOutbound(() => this._startRequest(method, params, options));
        return reconnect ? reconnect.then(send) : send();
    }

    _commandRequest (method, params) {
        return this._request(method, params).then(() => {}, error => {
            log.warn(`McRemote: ${method} failed: ${error.reason || error.message}`);
        });
    }

    connect () {
        return this._open();
    }

    cancelConnect () {
        if (!this._connecting && !this._pairingInProgress &&
            this._connectionStatus !== ConnectionStatus.PAIRING &&
            !this._openPromise && !this._reconnectPromise) {
            return;
        }
        this._generationResetReason = 'connection_cancelled';
        this._targetGeneration++;
        this._connectionAttempt++;
        this._connecting = false;
        this._openPromise = null;
        this._reconnectPromise = null;
        this._pairingInProgress = false;
        this._pairCode = '';
        this._pairCommand = '';
        this._connectionClock.clearTimeout(this._responseTimer);
        this._responseTimer = null;
        const socket = this._socket;
        this._socket = null;
        const error = Object.assign(
            new McRemoteNotSentError('McRemote connection cancelled', this._connectionEpoch),
            {localReason: 'connection_cancelled'}
        );
        const cancelDial = this._cancelDial;
        this._cancelDial = null;
        if (cancelDial) cancelDial(error);
        this._rejectPending(error);
        this._rejectOutboundQueue(error);
        if (socket) socket.close();
        this._lastError = null;
        this._transportDiagnostic = null;
        this._setConnectionStatus(ConnectionStatus.DISCONNECTED);
    }

    /**
     * Discard the locally stored session token for the selected target and
     * close any active connection on that target without reconnecting.
     */
    forgetSessionToken () {
        if (!this._runtimeConfig().connectionEnabled) return;
        const selectedTarget = this._resolveConnectionTarget();
        const selectedRoute = selectedTarget && selectedTarget.sandboxRoute;
        if (!selectedRoute) return;
        this._clearSessionToken(selectedRoute);
        if (this._connectionTarget && this._connectionTarget.sandboxRoute !== selectedRoute) {
            this._emitObservation();
            return;
        }
        this._generationResetReason = 'session_token_forgotten';
        this._targetGeneration++;
        this._connectionAttempt++;
        this._connecting = false;
        this._hasConnected = false;
        this._openPromise = null;
        this._reconnectPromise = null;
        this._lastSuccessfulHello = null;
        this._confirmedBuild = null;
        this._connectionTarget = null;
        this._pairingInProgress = false;
        this._pairCode = '';
        this._pairCommand = '';
        this._disconnectedCommandNoticeShown = false;
        this._connectionClock.clearTimeout(this._responseTimer);
        this._responseTimer = null;
        const socket = this._socket;
        this._socket = null;
        const error = Object.assign(
            new McRemoteNotSentError('McRemote session token forgotten', this._connectionEpoch),
            {localReason: 'session_token_forgotten'}
        );
        const cancelDial = this._cancelDial;
        this._cancelDial = null;
        if (cancelDial) cancelDial(error);
        this._rejectPending(error);
        this._rejectOutboundQueue(error);
        if (socket) socket.close();
        this._resetObservationForConnection();
    }

    connectTo (args) {
        return this._open(Cast.toString(args.NAME));
    }

    pairCode () {
        return this._pairCode;
    }

    pairCommand () {
        return this._pairCommand;
    }

    whenPaired () {
        return true;
    }

    whenPickaxePoke () {
        return true;
    }

    whenChatPosted () {
        return true;
    }

    whenProjectileHit () {
        return true;
    }

    eventValue (args, util) {
        const thread = util && util.thread;
        if (!thread || thread.updateMonitor || !thread.extensionContext) return '';
        return readEventValue(
            thread.extensionContext.mcremoteEvent,
            Cast.toString(args.PROPERTY)
        );
    }

    eventStatus (args) {
        return readEventStatusValue(this._eventStatus, Cast.toString(args.PROPERTY));
    }

    _setBuildContext (method, params) {
        return this._request(method, params).then(result => {
            buildContext(result, `${method} result`);
        }, error => {
            if (error.reason === 'invalid_params' && error.origin !== 'server') throw error;
            log.warn(`McRemote: ${method} failed: ${error.reason || error.message}`);
        });
    }

    setDimension (args) {
        let dimension;
        try {
            dimension = dimensionRef(Cast.toString(args.DIMENSION));
        } catch (error) {
            log.warn(`McRemote: build.setDimension failed: ${error.reason || error.message}`);
            return Promise.resolve();
        }
        return this._setBuildContext('build.setDimension', [dimension]);
    }

    setBuildOrigin (args) {
        return this._setBuildContext('build.setOrigin', [
            Cast.toNumber(args.X),
            0,
            Cast.toNumber(args.Z)
        ]);
    }

    /**
     * @param {unknown} value - Scratch mode input.
     * @returns {string} one BuildMode value.
     * @throws {Error} when the input is not a supported mode.
     * @private
     */
    _parseBuildMode (value) {
        const mode = Cast.toString(value)
            .trim()
            .toUpperCase();
        if (Object.prototype.hasOwnProperty.call(BuildMode, mode)) return mode;
        const error = new Error('Build mode must be DEBUG, TRACE, or FAST');
        error.reason = 'invalid_build_mode';
        throw error;
    }

    /**
     * @param {unknown} value - Scratch TRACE delay input in seconds.
     * @returns {number} finite non-negative seconds.
     * @throws {Error} when the value cannot be applied exactly.
     * @private
     */
    _parseTraceDelay (value) {
        const text = typeof value === 'number' ? String(value) : Cast.toString(value).trim();
        const delay = text === '' ? NaN : Number(text);
        if (Number.isFinite(delay) && delay >= 0 && delay <= MAX_TRACE_DELAY_SECONDS) return delay;
        const error = new Error(`TRACE delay must be between 0 and ${MAX_TRACE_DELAY_SECONDS} seconds`);
        error.reason = 'invalid_trace_delay';
        throw error;
    }

    /**
     * Surface a local input or delivery failure. Delivery failures are shown
     * once for the connection which was closed to preserve finite buffering.
     * @param {string} method - local block or wire method.
     * @param {Error} error - failure.
     * @returns {Promise} resolved command-block completion.
     * @private
     */
    _actionableCommandError (method, error) {
        const isDeliveryFailure = error.deliveryFailure ||
            (error.reason === 'backpressure' && error.origin !== 'server') ||
            error.reason === 'capacity_exhausted';
        if (isDeliveryFailure) {
            const outcome = error.completionUnknown ? 'unconfirmed' : error.notSent ? 'unsent' : 'failed';
            if (this._buildDeliveryNotices.has(outcome)) return Promise.resolve();
            this._buildDeliveryNotices.add(outcome);
        }
        log.warn(`McRemote: ${method} failed: ${error.reason || error.message}`);
        error.method = error.method || method;
        const summary = this._errorInfo(error);
        const deliveryResult = summary.completionUnknown || summary.notSent;
        // A failed request can settle after the next connection has started.
        const currentDisconnect = this._transportDiagnostic && summary.epoch === this._connectionEpoch;
        if (error.origin !== 'server' && (!deliveryResult || currentDisconnect)) {
            this._lastOperationError = summary;
            this._lastOperationErrorId++;
            this._emitObservation();
        }
        const fenceOnly = summary.completionUnknown && (method === 'connection.flush' || method === 'setBuildMode') &&
            !this._fastEpochs.has(summary.epoch);
        if (!fenceOnly && this.runtime && typeof this.runtime.emit === 'function') {
            this.runtime.emit(Runtime.MCREMOTE_ACTIONABLE_ERROR, summary);
        }
        return Promise.resolve();
    }

    setBuildMode (args) {
        let mode;
        let traceDelaySeconds;
        try {
            mode = this._parseBuildMode(args.MODE);
            traceDelaySeconds = this._parseTraceDelay(args.TRACE_DELAY);
        } catch (error) {
            return this._actionableCommandError('setBuildMode', error);
        }

        const reconnect = this._ensureConnection();
        const send = () => this._enqueueOutbound(() => {
            const flush = this._startRequest('connection.flush', []);
            const transition = flush.completion.then(() => {
                this._buildMode = mode;
                this._traceDelaySeconds = traceDelaySeconds;
            });
            return {release: transition, completion: transition};
        });
        return (reconnect ? reconnect.then(send) : send())
            .then(() => {}, error => this._actionableCommandError('setBuildMode', error));
    }

    flushBuildCommands () {
        return this._request('connection.flush', []).then(
            () => {},
            error => this._actionableCommandError('connection.flush', error)
        );
    }

    postToChat (args) {
        return this._commandRequest('chat.post', [Cast.toString(args.MSG)]);
    }

    _blockSpec (args) {
        const blockId = Cast.toString(args.BLOCK);
        const currentCatalog = this._catalogState.status === CatalogStatus.CURRENT &&
            this._catalogState.catalog && this._catalogState.catalog.block ?
            this._catalogState.catalog.block :
            null;
        return {
            block_id: blockId,
            state: parseStateText(
                typeof args.STATE === 'undefined' ? '' : Cast.toString(args.STATE),
                blockId,
                currentCatalog
            ).state
        };
    }

    /**
     * Register one setter using the mode in force at its position in the
     * connection send sequence.
     * @param {string} method - world.setBlock or world.setBlocks.
     * @param {Array} params - positional wire params.
     * @returns {Promise} command completion for the calling Scratch thread.
     * @private
     */
    _setBlockCommand (method, params) {
        const reconnect = this._ensureConnection();
        const send = () => this._enqueueOutbound(() => {
            const mode = this._buildMode;
            const traceDelaySeconds = this._traceDelaySeconds;
            if (mode === BuildMode.FAST) return this._startNotification(method, params);

            const request = this._startRequest(method, params);
            if (mode !== BuildMode.TRACE) return request;
            return {
                release: request.release,
                completion: request.completion.then(() => this._delay(traceDelaySeconds * 1000))
            };
        });
        return (reconnect ? reconnect.then(send) : send()).then(() => {}, error => {
            const transport = this._transportDiagnostic;
            if ((error.notSent || error.completionUnknown) && error.epoch === this._connectionEpoch &&
                transport && transport.localReason !== 'connection_target_changed' &&
                error.localReason !== 'connection_target_changed') {
                error.deliveryFailure = true;
            }
            if (error.deliveryFailure || error.reason === 'backpressure' || error.reason === 'capacity_exhausted') {
                this._actionableCommandError(method, error);
            } else {
                log.warn(`McRemote: ${method} failed: ${error.reason || error.message}`);
            }
        });
    }

    setBlock (args) {
        let blockSpec;
        try {
            blockSpec = this._blockSpec(args);
        } catch (error) {
            return this._actionableCommandError('world.setBlock', error);
        }
        return this._setBlockCommand('world.setBlock', [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z),
            blockSpec
        ]);
    }

    setBlocks (args) {
        let blockSpec;
        try {
            blockSpec = this._blockSpec(args);
        } catch (error) {
            return this._actionableCommandError('world.setBlocks', error);
        }
        return this._setBlockCommand('world.setBlocks', [
            Cast.toNumber(args.X1),
            Cast.toNumber(args.Y1),
            Cast.toNumber(args.Z1),
            Cast.toNumber(args.X2),
            Cast.toNumber(args.Y2),
            Cast.toNumber(args.Z2),
            blockSpec
        ]);
    }

    _getBlockInfo (args, util) {
        const params = [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z)
        ];
        const isMonitorPoll = Boolean(util && util.thread && util.thread.updateMonitor);
        const cacheKey = params.join(',');
        if (isMonitorPoll) {
            const cached = this._blockInfoMonitorCache.get(cacheKey);
            if (cached && (Date.now() - cached.fetchedAt) < BLOCK_INFO_MONITOR_THROTTLE_MS) {
                return Promise.resolve(cached.value);
            }
            const pending = this._blockInfoMonitorPending.get(cacheKey);
            if (pending) return pending;
        }
        const request = this._request('world.getBlock', params, {showOperationError: !isMonitorPoll}).then(result => {
            try {
                return formatBlockInfoText(result);
            } catch (error) {
                return makeErrorText(error && error.reason ? error.reason : 'invalid_block_info');
            }
        }, error => remoteErrorText(error));
        if (!isMonitorPoll) return request;
        const monitored = request.then(value => {
            if (this._blockInfoMonitorPending.get(cacheKey) !== monitored) return value;
            this._blockInfoMonitorPending.delete(cacheKey);
            this._blockInfoMonitorCache.set(cacheKey, {value, fetchedAt: Date.now()});
            return value;
        });
        this._blockInfoMonitorPending.set(cacheKey, monitored);
        return monitored;
    }

    getBlock (args, util) {
        return this._getBlockInfo(args, util);
    }

    catalogToList (args, util) {
        const kind = Cast.toString(args.KIND);
        if (!['block', 'entity', 'particle'].includes(kind)) {
            const error = new Error(`Unknown McRemote catalog kind: ${kind}`);
            error.reason = 'invalid_params';
            return this._actionableCommandError('catalogToList', error);
        }
        const reference = args.LIST;
        const list = util && util.target && reference &&
            typeof util.target.lookupOrCreateList === 'function' ?
            util.target.lookupOrCreateList(reference.id, reference.name) : null;
        if (!list) {
            const error = new Error('McRemote catalog output list is unavailable');
            error.reason = 'invalid_output_list';
            return this._actionableCommandError('catalogToList', error);
        }
        const generation = this._catalogGeneration;
        return Promise.resolve(this._catalogPromise).then(() => {
            if (generation !== this._catalogGeneration || this._catalogState.status !== CatalogStatus.CURRENT) {
                const error = new Error('The current connection catalog is unavailable');
                error.reason = 'catalog_unavailable';
                return this._actionableCommandError('catalogToList', error);
            }
            list.value = Object.keys(this._catalogState.catalog[kind]).sort();
            list._monitorUpToDate = false;
        });
    }

    getBlocks (args, util) {
        const params = [
            Cast.toNumber(args.X1),
            Cast.toNumber(args.Y1),
            Cast.toNumber(args.Z1),
            Cast.toNumber(args.X2),
            Cast.toNumber(args.Y2),
            Cast.toNumber(args.Z2)
        ];
        const listReference = args.LIST;
        const list = util && util.target && listReference &&
            typeof util.target.lookupOrCreateList === 'function' ?
            util.target.lookupOrCreateList(listReference.id, listReference.name) :
            null;
        if (!list) {
            const error = new Error('McRemote block list is unavailable');
            error.reason = 'invalid_output_list';
            return this._actionableCommandError('world.getBlocks', error);
        }

        return this._request('world.getBlocks', params).then(result => {
            try {
                if (!Array.isArray(result)) throw new Error('world.getBlocks result must be an array');
                const values = result.map(formatBlockInfoText);
                if (params.every(Number.isInteger)) {
                    const expectedLength = (Math.abs(params[3] - params[0]) + 1) *
                        (Math.abs(params[4] - params[1]) + 1) *
                        (Math.abs(params[5] - params[2]) + 1);
                    if (values.length !== expectedLength) {
                        throw new Error('world.getBlocks result length does not match its inclusive bounds');
                    }
                }
                list.value = values;
                list._monitorUpToDate = false;
            } catch (error) {
                error.reason = error.reason || 'invalid_block_info';
                return this._actionableCommandError('world.getBlocks', error);
            }
        }, error => this._actionableCommandError('world.getBlocks', error));
    }

    _getHeight (params, util) {
        const isMonitorPoll = Boolean(util && util.thread && util.thread.updateMonitor);
        const cacheKey = params.join(',');
        if (isMonitorPoll) {
            const cached = this._heightMonitorCache.get(cacheKey);
            if (cached && (Date.now() - cached.fetchedAt) < HEIGHT_MONITOR_THROTTLE_MS) {
                return Promise.resolve(cached.value);
            }
            const pending = this._heightMonitorPending.get(cacheKey);
            if (pending) return pending;
        }

        const request = this._request('world.getHeight', params, {showOperationError: !isMonitorPoll}).then(result => {
            if (!Number.isInteger(result)) return makeErrorText('remote_error');
            this._heightNotFoundNoticeKeys.delete(cacheKey);
            return result;
        }, error => {
            if (error.reason === 'height_not_found' && !this._heightNotFoundNoticeKeys.has(cacheKey)) {
                this._heightNotFoundNoticeKeys.add(cacheKey);
                this._actionableCommandError('world.getHeight', error);
            }
            return remoteErrorText(error);
        });
        if (!isMonitorPoll) return request;
        const monitored = request.then(value => {
            if (this._heightMonitorPending.get(cacheKey) !== monitored) return value;
            this._heightMonitorPending.delete(cacheKey);
            this._heightMonitorCache.set(cacheKey, {value, fetchedAt: Date.now()});
            return value;
        });
        this._heightMonitorPending.set(cacheKey, monitored);
        return monitored;
    }

    getHeight (args, util) {
        return this._getHeight([
            Cast.toNumber(args.X),
            Cast.toNumber(args.Z)
        ], util);
    }

    getHeightBelow (args, util) {
        return this._getHeight([
            Cast.toNumber(args.X),
            Cast.toNumber(args.Z),
            Cast.toNumber(args.MAX_Y)
        ], util);
    }

    blockInfoId (args) {
        return blockInfoId(Cast.toString(args.BLOCK_INFO));
    }

    blockInfoState (args) {
        return blockInfoState(Cast.toString(args.BLOCK_INFO));
    }

    blockInfoStateProperty (args) {
        return blockInfoStateProperty(
            Cast.toString(args.BLOCK_INFO),
            Cast.toString(args.PROPERTY)
        );
    }

    blockInfoHasStateProperty (args) {
        return blockInfoHasStateProperty(
            Cast.toString(args.BLOCK_INFO),
            Cast.toString(args.PROPERTY)
        );
    }

    getSign (args) {
        const params = [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z)
        ];
        return this._request('world.getSign', params).then(result => {
            try {
                return formatSignInfoText(result);
            } catch (error) {
                return makeErrorText(error && error.reason ? error.reason : 'invalid_sign_info');
            }
        }, error => remoteErrorText(error));
    }

    /**
     * Validate a Scratch sign face menu selection.
     * @param {string} value - FACE argument.
     * @returns {string} the validated face.
     * @private
     */
    _signFace (value) {
        if (SIGN_FACES.includes(value)) return value;
        const error = new Error(`Sign face must be one of: ${SIGN_FACES.join(', ')}`);
        error.reason = 'invalid_sign_face';
        throw error;
    }

    /**
     * Validate a Scratch sign line index menu selection.
     * @param {string|number} value - LINE argument.
     * @returns {number} the validated 0-based line index.
     * @private
     */
    _signLineIndex (value) {
        const index = Cast.toNumber(value);
        if (SIGN_LINE_INDICES.includes(index)) return index;
        const error = new Error('Sign line index must be an integer between 0 and 3');
        error.reason = 'invalid_sign_line';
        throw error;
    }

    setSign (args) {
        let face;
        try {
            face = this._signFace(args.FACE);
        } catch (error) {
            return this._actionableCommandError('world.setSign', error);
        }
        return this._setBlockCommand('world.setSign', [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z),
            {
                [face]: [
                    Cast.toString(args.LINE0),
                    Cast.toString(args.LINE1),
                    Cast.toString(args.LINE2),
                    Cast.toString(args.LINE3)
                ]
            }
        ]);
    }

    updateSignLine (args) {
        let face;
        let lineIndex;
        try {
            face = this._signFace(args.FACE);
            lineIndex = this._signLineIndex(args.LINE);
        } catch (error) {
            return this._actionableCommandError('world.updateSignLine', error);
        }
        return this._setBlockCommand('world.updateSignLine', [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z),
            face,
            lineIndex,
            Cast.toString(args.TEXT)
        ]);
    }

    signLineText (args) {
        return signLineText(Cast.toString(args.SIGN_INFO), Cast.toString(args.FACE), Cast.toNumber(args.LINE));
    }

    signLineColor (args) {
        return signLineColor(Cast.toString(args.SIGN_INFO), Cast.toString(args.FACE), Cast.toNumber(args.LINE));
    }

    signLineHasDecoration (args) {
        return signLineHasDecoration(
            Cast.toString(args.SIGN_INFO),
            Cast.toString(args.FACE),
            Cast.toNumber(args.LINE),
            Cast.toString(args.DECORATION)
        );
    }

    signIsWaxed (args) {
        return signIsWaxed(Cast.toString(args.SIGN_INFO));
    }

    isMcRemoteError (args) {
        return isErrorText(Cast.toString(args.VALUE));
    }

    spawnParticle (args) {
        let particle = Cast.toString(args.PARTICLE);
        try {
            if (isErrorText(particle)) {
                const error = new Error('Particle specification contains an error');
                error.reason = particle.slice('⟦mcr-error:'.length, -1);
                throw error;
            }
            if (particle.trim().startsWith('{')) particle = JSON.parse(particle);
        } catch (error) {
            error.reason = error.reason || 'invalid_params';
            return this._actionableCommandError('world.spawnParticle', error);
        }
        const params = [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z),
            Cast.toNumber(args.OFFSET_X),
            Cast.toNumber(args.OFFSET_Y),
            Cast.toNumber(args.OFFSET_Z),
            particle,
            Cast.toNumber(args.SPEED),
            Cast.toNumber(args.COUNT)
        ];
        if (typeof args.FORCE !== 'undefined') params.push(Cast.toBoolean(args.FORCE));
        return this._commandRequest('world.spawnParticle', params);
    }

    _particleSpecText (particle, receiver, data) {
        if (!['world', 'self'].includes(receiver)) return makeErrorText('invalid_params');
        const spec = {particle_id: particle, receiver};
        if (typeof data !== 'undefined') spec.data = data;
        return JSON.stringify(spec);
    }

    particleSpec (args) {
        return this._particleSpecText(Cast.toString(args.PARTICLE), Cast.toString(args.RECEIVER));
    }

    dustParticleSpec (args) {
        const color = [args.RED, args.GREEN, args.BLUE].map(Cast.toNumber);
        const size = Cast.toNumber(args.SIZE);
        if (color.some(channel => !Number.isInteger(channel) || channel < 0 || channel > 255) ||
            !Number.isFinite(size) || size < 0.01 || size > 4) return makeErrorText('invalid_params');
        return this._particleSpecText('minecraft:dust', Cast.toString(args.RECEIVER), {color, size});
    }

    blockParticleSpec (args) {
        try {
            return this._particleSpecText('minecraft:block', Cast.toString(args.RECEIVER), this._blockSpec(args));
        } catch (error) {
            return makeErrorText(error.reason || 'invalid_params');
        }
    }

    getNearbyEntities (args, util) {
        const reference = args.LIST;
        const list = util && util.target && reference &&
            typeof util.target.lookupOrCreateList === 'function' ?
            util.target.lookupOrCreateList(reference.id, reference.name) : null;
        const method = 'world.getNearbyEntities';
        if (!list) {
            const error = new Error('McRemote entity list is unavailable');
            error.reason = 'invalid_output_list';
            return this._actionableCommandError(method, error);
        }
        const params = [args.X, args.Y, args.Z, args.RADIUS, args.MAX_ENTITIES].map(Cast.toNumber);
        return this._request(method, params).then(result => {
            try {
                if (!Array.isArray(result) || result.length > params[4]) {
                    const error = new Error('Nearby result must be an array within max_entities');
                    error.reason = 'invalid_response';
                    throw error;
                }
                const values = result.map(value => JSON.stringify(nearbyEntityResult(value)));
                list.value = values;
                list._monitorUpToDate = false;
            } catch (error) {
                return this._actionableCommandError(method, error);
            }
        }, error => this._actionableCommandError(method, error));
    }

    entityInfo (args) {
        return this._entitySnapshotProperty(args.ENTITY_INFO, args.PROPERTY, false);
    }

    entityPoseInfo (args) {
        return this._entitySnapshotProperty(args.POSE, args.PROPERTY, true);
    }

    _entitySnapshotProperty (text, property, pose) {
        const value = Cast.toString(text);
        if (isErrorText(value)) return value;
        try {
            const parsed = JSON.parse(value);
            const snapshot = pose ? playerResult(parsed, true) : nearbyEntityResult(parsed);
            const name = Cast.toString(property);
            const axis = DIRECTION_AXES.indexOf(name);
            if (axis !== -1) return snapshot.pos[axis];
            if ((pose ? ['dimension', 'yaw', 'pitch'] : ['handle', 'type']).includes(name)) return snapshot[name];
            return makeErrorText('invalid_params');
        } catch {
            return makeErrorText('invalid_params');
        }
    }

    getEntityPose (args) {
        return this._request('entity.getPose', [Cast.toString(args.HANDLE)]).then(result => {
            try {
                return JSON.stringify(playerResult(result, true));
            } catch (error) {
                return remoteErrorText(error);
            }
        }, error => remoteErrorText(error));
    }

    setEntityPose (args) {
        const method = 'entity.setPose';
        return this._request(method, [
            Cast.toString(args.HANDLE),
            dimensionRef(Cast.toString(args.DIMENSION)),
            ...[args.X, args.Y, args.Z, args.YAW, args.PITCH].map(Cast.toNumber)
        ]).then(result => {
            try {
                playerResult(result, true);
            } catch (error) {
                return this._actionableCommandError(method, error);
            }
        }, error => this._actionableCommandError(method, error));
    }

    removeEntity (args) {
        const method = 'entity.remove';
        return this._request(method, [Cast.toString(args.HANDLE)]).then(result => {
            if (result === null) return;
            const error = new Error('Invalid entity.remove result: expected null');
            error.reason = 'invalid_response';
            return this._actionableCommandError(method, error);
        }, error => this._actionableCommandError(method, error));
    }

    spawnEntity (args, util) {
        const variableReference = args.VARIABLE;
        const variable = util && util.target && variableReference &&
            typeof util.target.lookupOrCreateVariable === 'function' ?
            util.target.lookupOrCreateVariable(variableReference.id, variableReference.name) :
            null;
        if (!variable || variable.isCloud) {
            const error = new Error('McRemote entity handles require a non-cloud variable');
            error.reason = 'invalid_output_variable';
            return this._actionableCommandError('world.spawnEntity', error);
        }

        return this._request('world.spawnEntity', [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z),
            Cast.toString(args.ENTITY)
        ]).then(handle => {
            variable.value = typeof handle === 'string' && /^mcr_eh_[\x21-\x7e]+$/.test(handle) ?
                handle :
                makeErrorText('remote_error');
        }, error => {
            variable.value = remoteErrorText(error);
        });
    }

    _directionReporter (method, params, axis) {
        const index = DIRECTION_AXES.indexOf(Cast.toString(axis));
        if (index < 0) return Promise.resolve(makeErrorText('invalid_params'));
        return this._request(method, params).then(result => {
            try {
                return directionResult(result)[index];
            } catch (error) {
                return remoteErrorText(error);
            }
        }, error => remoteErrorText(error));
    }

    _directionCommand (method, params) {
        return this._request(method, params).then(result => {
            try {
                directionResult(result);
            } catch (error) {
                return this._actionableCommandError(method, error);
            }
        }, error => this._actionableCommandError(method, error));
    }

    playerDirection (args) {
        return this._directionReporter('player.getDirection', [], args.AXIS);
    }

    setPlayerDirection (args) {
        return this._directionCommand('player.setDirection', [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z)
        ]);
    }

    entityDirection (args) {
        return this._directionReporter(
            'entity.getDirection',
            [Cast.toString(args.HANDLE)],
            args.AXIS
        );
    }

    setEntityDirection (args) {
        return this._directionCommand('entity.setDirection', [
            Cast.toString(args.HANDLE),
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z)
        ]);
    }

    strikeLightning (args) {
        const method = 'world.strikeLightning';
        return this._request(method, [
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z)
        ]).then(result => {
            if (result === null) return;
            const error = new Error('Invalid lightning result');
            error.reason = 'invalid_response';
            return this._actionableCommandError(method, error);
        }, error => this._actionableCommandError(method, error));
    }

    soundOptions (args) {
        const options = {};
        const volumeText = Cast.toString(args.VOLUME).trim();
        const heightText = Cast.toString(args.HEIGHT).trim();
        const receiver = Cast.toString(args.RECEIVER);
        if (volumeText !== '') {
            const volume = Number(volumeText);
            if (!Number.isFinite(volume) || volume < 0 || volume > 1) return makeErrorText('invalid_params');
            options.volume = volume;
        }
        if (heightText !== '') {
            if (/^N(?:[0-9]|1[0-9]|2[0-4])$/.test(heightText)) {
                options.note = Number(heightText.slice(1));
            } else {
                const pitch = Number(heightText);
                if (!Number.isFinite(pitch) || pitch < 0.5 || pitch > 2) return makeErrorText('invalid_params');
                options.pitch = pitch;
            }
        }
        if (receiver !== 'world' && receiver !== 'self') return makeErrorText('invalid_params');
        if (receiver === 'self') options.receiver = receiver;
        return JSON.stringify(options);
    }

    _soundCommand (method, args, sound) {
        const position = [args.X, args.Y, args.Z].map(Cast.toNumber);
        const optionsText = typeof args.OPTIONS === 'undefined' ? '' : Cast.toString(args.OPTIONS).trim();
        let options;
        try {
            if (position.some(value => !Number.isFinite(value)) ||
                (method === 'world.playBlockSound' && position.some(value => !Number.isInteger(value)))) {
                throw new Error('Invalid sound position');
            }
            if (optionsText !== '') {
                options = JSON.parse(optionsText);
                if (!options || typeof options !== 'object' || Array.isArray(options) ||
                    Object.keys(options).some(key => !['volume', 'pitch', 'note', 'receiver'].includes(key)) ||
                    (typeof options.volume !== 'undefined' &&
                        (typeof options.volume !== 'number' || !Number.isFinite(options.volume) ||
                            options.volume < 0 || options.volume > 1)) ||
                    (typeof options.pitch !== 'undefined' &&
                        (typeof options.pitch !== 'number' || !Number.isFinite(options.pitch) ||
                            options.pitch < 0.5 || options.pitch > 2)) ||
                    (typeof options.note !== 'undefined' &&
                        (!Number.isInteger(options.note) || options.note < 0 || options.note > 24)) ||
                    (typeof options.pitch !== 'undefined' && typeof options.note !== 'undefined') ||
                    (typeof options.receiver !== 'undefined' &&
                        !['world', 'self'].includes(options.receiver))) {
                    throw new Error('Invalid sound options');
                }
            }
        } catch (error) {
            error.reason = 'invalid_params';
            return this._actionableCommandError(method, error);
        }
        const params = [...position, sound];
        if (typeof options !== 'undefined') params.push(options);
        return this._request(method, params).then(result => {
            if (result === null) return;
            const error = new Error('Invalid sound result');
            error.reason = 'invalid_response';
            return this._actionableCommandError(method, error);
        }, error => this._actionableCommandError(method, error));
    }

    playSound (args) {
        return this._soundCommand('world.playSound', args, Cast.toString(args.SOUND));
    }

    playBlockSound (args) {
        return this._soundCommand('world.playBlockSound', args, Cast.toString(args.KIND));
    }

    /**
     * Fetch the paired player's current dimension/position. Monitor-driven calls
     * (a checked stage monitor re-evaluates its reporter on every runtime
     * step) reuse a cached result for PLAYER_POS_MONITOR_THROTTLE_MS instead
     * of issuing a fresh bridge request; explicit script calls always fetch.
     * @param {BlockUtility} util - execution context for this block call.
     * @returns {Promise} resolves with the `player.getPos` result.
     * @private
     */
    _getPlayerPos (util) {
        const isMonitorPoll = Boolean(util && util.thread && util.thread.updateMonitor);
        if (isMonitorPoll && this._playerPosCache &&
            (Date.now() - this._playerPosCache.fetchedAt) < PLAYER_POS_MONITOR_THROTTLE_MS) {
            return Promise.resolve(this._playerPosCache.result);
        }
        return this._request('player.getPos', [], {showOperationError: !isMonitorPoll}).then(result => {
            const parsed = playerResult(result, false);
            this._playerPosCache = {result: parsed, fetchedAt: Date.now()};
            return parsed;
        });
    }

    /**
     * Fetch the paired player's current dimension, position and orientation.
     * Monitor-driven calls share a short-lived pose cache; explicit script
     * calls always fetch.
     * @param {BlockUtility} util - execution context for this block call.
     * @returns {Promise} resolves with the `player.getPose` result.
     * @private
     */
    _getPlayerPose (util) {
        const isMonitorPoll = Boolean(util && util.thread && util.thread.updateMonitor);
        if (isMonitorPoll && this._playerPoseCache &&
            (Date.now() - this._playerPoseCache.fetchedAt) < PLAYER_POSE_MONITOR_THROTTLE_MS) {
            return Promise.resolve(this._playerPoseCache.result);
        }
        return this._request('player.getPose', [], {showOperationError: !isMonitorPoll}).then(result => {
            const parsed = playerResult(result, true);
            this._playerPoseCache = {result: parsed, fetchedAt: Date.now()};
            return parsed;
        });
    }

    playerAttribute (args, util) {
        const property = Cast.toString(args.PROPERTY);
        const request = property === 'yaw' || property === 'pitch' ?
            this._getPlayerPose(util) :
            this._getPlayerPos(util);
        return request.then(result => {
            if (property === 'dimension') {
                return result.dimension;
            }
            if (property === 'yaw' || property === 'pitch') {
                return result && typeof result[property] === 'number' ? result[property] : '';
            }
            const index = {x: 0, y: 1, z: 2}[property];
            return result && Array.isArray(result.pos) && typeof index !== 'undefined' ?
                result.pos[index] :
                '';
        }, () => '');
    }

    setPlayerPos (args) {
        return this._commandRequest('player.setPos', [
            dimensionRef(Cast.toString(args.DIMENSION)),
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z)
        ]);
    }

    setPlayerPose (args) {
        return this._commandRequest('player.setPose', [
            dimensionRef(Cast.toString(args.DIMENSION)),
            Cast.toNumber(args.X),
            Cast.toNumber(args.Y),
            Cast.toNumber(args.Z),
            Cast.toNumber(args.YAW),
            Cast.toNumber(args.PITCH)
        ]);
    }

    setPlayerXYZ (args) {
        return this._request('player.getPos', []).then(
            result => this._commandRequest('player.setPos', [
                playerResult(result, false).dimension,
                Cast.toNumber(args.X),
                Cast.toNumber(args.Y),
                Cast.toNumber(args.Z)
            ]),
            error => {
                log.warn(`McRemote: player.getPos failed before setPlayerXYZ: ${error.reason || error.message}`);
            }
        );
    }
}

// Exposed so tests can build protocol-version-aware fixtures/mocks instead of
// hardcoding a major version that will silently go stale on the next bump.
Scratch3McRemoteBlocks.PROTOCOL_VERSION = PROTOCOL_VERSION;

module.exports = Scratch3McRemoteBlocks;
