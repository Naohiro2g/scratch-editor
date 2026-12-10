const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const test = require('tap').test;
const McRemote = require('../../src/extensions/scratch3_mcremote/index.js');
const entityParticleFixture = require(
    '../../../../mc-remote/tooling/fixtures/protocol/test/fixtures/entity-particle-v23.2.1.json'
);
const {remoteErrorText} = require('../../src/extensions/scratch3_mcremote/block-value');
const {
    DISPLAY_ALIAS_WORDS,
    createDisplayAlias
} = require('../../src/extensions/scratch3_mcremote/display-alias');
const Runtime = require('../../src/engine/runtime');
const {canonicalStringify} = require('../../src/extensions/scratch3_mcremote/catalog');
const displayAliasFixture = require('../../../../mc-remote/tooling/fixtures/live/test/fixtures/display-alias-v1.json');
const oneShotTransportFixture = require(
    '../../../../mc-remote/tooling/fixtures/bridge/test/fixtures/one-shot-transport-v1.json'
);
const eventFixture = require('../../../../mc-remote/tooling/fixtures/protocol/test/fixtures/events-v23.json');
const eventCompatibilityFixture = require(
    '../../../../mc-remote/tooling/fixtures/protocol/test/fixtures/chat-event-compat-v23.2.1.json'
);
const dimensionFixture = require('../../../../mc-remote/tooling/fixtures/protocol/test/fixtures/dimensions-v22.json');
const directionLightningFixturePath = path.resolve(
    __dirname,
    '../../../../mc-remote/tooling/fixtures/protocol/test/fixtures/direction-lightning-v23.1.json'
);
const directionLightningFixture = require(directionLightningFixturePath);
const protocolFixture = require(
    '../../../../mc-remote/tooling/fixtures/protocol/test/fixtures/entity-particle-v23.2.1.json'
);
const spawnFixture = require('../../../../mc-remote/tooling/fixtures/protocol/test/fixtures/spawn-v22.json');

// Read from the extension itself so this harness tracks the current protocol
// automatically on the next major bump instead of a hardcoded regex going stale.
const mockHelloProtocolMajor = protocol => {
    const match = typeof protocol === 'string' && /^(\d+)\./.exec(protocol);
    return match ? match[1] : null;
};
const CLIENT_PROTOCOL_MAJOR = mockHelloProtocolMajor(McRemote.PROTOCOL_VERSION);

/**
 * Minimal WebSocket stand-in driven synchronously by the tests. The extension
 * only uses addEventListener, send, readyState and the static OPEN constant.
 */
class FakeWebSocket {
    constructor (url, protocols) {
        this.url = url;
        this.protocols = protocols;
        this.protocol = oneShotTransportFixture.selected_protocol;
        this.readyState = 0; // CONNECTING
        this.bufferedAmount = 0;
        this.sent = [];
        this._listeners = {};
        FakeWebSocket.instances.push(this);
    }
    addEventListener (type, cb) {
        (this._listeners[type] = this._listeners[type] || []).push(cb);
    }
    send (data) {
        this.sent.push(data);
    }
    close (code, reason) {
        this.closeCode = code;
        this.closeReason = reason;
        this.fireClose({code, reason});
    }
    _emit (type, event) {
        (this._listeners[type] || []).forEach(cb => cb(event));
    }
    fireOpen () {
        this.readyState = FakeWebSocket.OPEN;
        this._emit('open');
    }
    fireMessage (obj) {
        if (obj && obj.result && mockHelloProtocolMajor(obj.result.protocol) === CLIENT_PROTOCOL_MAJOR) {
            obj = Object.assign({}, obj, {
                result: Object.assign({}, dimensionFixture.build_context, obj.result)
            });
        }
        this._emit('message', {data: JSON.stringify(obj)});
    }
    fireClose (event) {
        this.readyState = 3; // CLOSED
        this._emit('close', event);
    }
    lastSent () {
        const message = JSON.parse(this.sent[this.sent.length - 1]);
        return message[oneShotTransportFixture.hint_key] ? JSON.parse(message.payload) : message;
    }
    lastTransportMessage () {
        return JSON.parse(this.sent[this.sent.length - 1]);
    }
}
FakeWebSocket.OPEN = 1;
FakeWebSocket.instances = [];

global.WebSocket = FakeWebSocket;

test('FakeWebSocket backfills the mock hello default build context by the client protocol major', t => {
    const socket = new FakeWebSocket('wss://example.test', []);
    let lastMessage;
    socket.addEventListener('message', event => {
        lastMessage = JSON.parse(event.data);
    });

    socket.fireMessage({jsonrpc: '2.0', id: 1, result: {protocol: McRemote.PROTOCOL_VERSION}});
    t.same(lastMessage.result.dimension, dimensionFixture.build_context.dimension,
        'a hello matching the client protocol major gets the default build context');

    const otherMajor = `${Number(CLIENT_PROTOCOL_MAJOR) + 1}.0.0`;
    socket.fireMessage({jsonrpc: '2.0', id: 2, result: {protocol: otherMajor}});
    t.notOk(Object.prototype.hasOwnProperty.call(lastMessage.result, 'dimension'),
        'a hello with a different protocol major does not get the default build context');
    t.end();
});

class FakeLocalStorage {
    constructor () {
        this._items = {};
    }
    getItem (key) {
        return Object.prototype.hasOwnProperty.call(this._items, key) ? this._items[key] : null;
    }
    setItem (key, value) {
        this._items[key] = String(value);
    }
    removeItem (key) {
        delete this._items[key];
    }
    clear () {
        this._items = {};
    }
}

global.localStorage = new FakeLocalStorage();

const nextTurn = async () => {
    for (let i = 0; i < 30; i++) await Promise.resolve();
};
const DEFAULT_SANDBOX_ROUTE = 'sb.mc-remote.com';
const sessionTokenKey = sandboxRoute => `mcremote.sessionToken.v1:${encodeURIComponent(sandboxRoute)}`;

const newRuntime = () => ({
    startedHats: [],
    emitted: [],
    emit (event, payload) {
        this.emitted.push({event, payload});
    },
    startHats (opcode) {
        this.startedHats.push(opcode);
    }
});

const newEventRuntime = () => {
    const runtime = newRuntime();
    runtime.startedEventThreads = [];
    runtime.threads = [];
    runtime.allScriptsByOpcodeDo = () => {};
    runtime.startHats = function (opcode, matchFields, target, options) {
        const thread = {
            opcode,
            updateMonitor: false,
            extensionContext: Object.freeze(Object.assign({}, options.extensionContext))
        };
        this.startedHats.push(opcode);
        this.startedEventThreads.push(thread);
        this.threads.push(thread);
        return [thread];
    };
    return runtime;
};

const observations = runtime => runtime.emitted
    .filter(event => event.event === Runtime.MCREMOTE_OBSERVATION_UPDATE)
    .map(event => event.payload);

const latestObservation = runtime => observations(runtime).slice(-1)[0];

const catalogs = runtime => runtime.emitted
    .filter(event => event.event === Runtime.MCREMOTE_CATALOG_UPDATE)
    .map(event => event.payload);

const latestCatalog = runtime => catalogs(runtime).slice(-1)[0];

const nextCatalogStatus = (runtime, status) => new Promise(resolve => {
    const emit = runtime.emit;
    runtime.emit = function (event, payload) {
        emit.call(this, event, payload);
        if (event === Runtime.MCREMOTE_CATALOG_UPDATE && payload.status === status) {
            runtime.emit = emit;
            resolve(payload);
        }
    };
});

const actionableErrors = runtime => runtime.emitted
    .filter(event => event.event === Runtime.MCREMOTE_ACTIONABLE_ERROR)
    .map(event => event.payload);

const waitFor = predicate => new Promise((resolve, reject) => {
    let attempts = 100;
    const check = () => {
        if (predicate()) return resolve();
        if (--attempts === 0) return reject(new Error('condition was not met'));
        setImmediate(check);
    };
    check();
});

test('McRemote display aliases use the shared WireScope vocabulary', t => {
    t.same(DISPLAY_ALIAS_WORDS, displayAliasFixture.words);
    const values = [0, (27 << 8) + 1];
    t.equal(createDisplayAlias(() => values.shift()), displayAliasFixture.example);
    t.end();
});

const catalogBody = {
    block: {
        'examplemod:ruby_block': {
            states: {},
            default_state: {}
        },
        'minecraft:oak_log': {
            states: {axis: ['x', 'y', 'z']},
            default_state: {axis: 'y'}
        }
    },
    entity: {'minecraft:allay': {}},
    particle: {'minecraft:ash': {}}
};

const catalogHash = crypto.createHash('sha256')
    .update(canonicalStringify(catalogBody), 'utf8')
    .digest('hex');

const catalogResult = Object.assign({catalogHash}, catalogBody);

const newConnectedBlocks = runtime => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote(runtime || {});
    const connected = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    // hello is the first message; ack it so connect() resolves.
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash: null,
            world_constants: {y_sea: 63}
        }});
    return connected.then(() => ({blocks, socket}));
};

test('catalog list copies sorted IDs from all three catalogs without requests', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    blocks._catalogState = {
        status: 'current',
        catalog: {
            ...catalogResult,
            block: {
                'minecraft:oak_log': catalogBody.block['minecraft:oak_log'],
                'examplemod:ruby_block': catalogBody.block['examplemod:ruby_block']
            }
        }
    };
    const list = {value: ['previous'], _monitorUpToDate: true};
    const lookups = [];
    const util = {target: {lookupOrCreateList: (id, name) => {
        lookups.push({id, name});
        return list;
    }}};
    const sent = socket.sent.length;
    for (const kind of ['block', 'entity', 'particle']) {
        await blocks.catalogToList({KIND: kind, LIST: {id: 'ids', name: 'IDs'}}, util);
        t.same(list.value, Object.keys(catalogBody[kind]).sort());
        t.equal(list._monitorUpToDate, false);
    }
    t.same(lookups[0], {id: 'ids', name: 'IDs'});
    t.equal(socket.sent.length, sent, 'copying IDs does not issue a new RPC');
    list.value.push('user edit');
    t.same(Object.keys(catalogBody.particle), ['minecraft:ash'], 'the list is independent of the catalog');
    blocks._catalogState = {status: 'current', catalog: {block: {}, entity: {}, particle: {}}};
    await blocks.catalogToList({KIND: 'block', LIST: {id: 'ids', name: 'IDs'}}, util);
    t.same(list.value, [], 'an available empty catalog clears the selected list');
});

test('catalog list waits for the hello acquisition and preserves the list on failure', async t => {
    for (const fail of [false, true]) {
        FakeWebSocket.instances = [];
        global.localStorage.clear();
        const runtime = newRuntime();
        const blocks = new McRemote(runtime);
        blocks._catalogCache = {get: () => Promise.resolve(null), set: () => Promise.resolve(true)};
        const connected = blocks.connect();
        const socket = FakeWebSocket.instances[0];
        socket.fireOpen();
        socket.fireMessage({
            jsonrpc: '2.0',
            id: 1,
            result: {
                protocol: McRemote.PROTOCOL_VERSION,
                mc_version: '1.21.11',
                supported_mc_versions: ['1.21.11'],
                catalogHash,
                world_constants: {y_sea: 63}
            }
        });
        await connected;
        const list = {value: ['previous'], _monitorUpToDate: true};
        const completion = blocks.catalogToList({KIND: 'block', LIST: {id: 'ids', name: 'IDs'}},
            {target: {lookupOrCreateList: () => list}});
        t.same(list.value, ['previous'], 'the list remains intact while acquisition is pending');
        await waitFor(() => socket.sent.some(payload => JSON.parse(payload).method === 'catalog.get'));
        const request = socket.lastSent();
        if (fail) {
            socket.fireMessage({
                jsonrpc: '2.0',
                id: request.id,
                error: {code: -32000, message: 'Unavailable', data: {reason: 'permission_denied'}}
            });
        } else {
            socket.fireMessage({jsonrpc: '2.0', id: request.id, result: catalogResult});
        }
        await completion;
        t.equal(socket.sent.length, 2, 'only hello and its catalog.get are sent');
        t.same(list.value, fail ? ['previous'] : ['examplemod:ruby_block', 'minecraft:oak_log']);
        if (fail) {
            t.equal(list._monitorUpToDate, true);
            t.equal(actionableErrors(runtime).pop().reason, 'catalog_unavailable');
        }
    }
});

test('catalog list rejects unavailable catalogs, invalid inputs and obsolete connection generations', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const list = {value: ['previous'], _monitorUpToDate: true};
    const args = {KIND: 'block', LIST: {id: 'ids', name: 'IDs'}};
    const util = {target: {lookupOrCreateList: () => list}};
    for (const status of ['not_acquired', 'unavailable']) {
        blocks._catalogState = {status, catalog: catalogResult};
        await blocks.catalogToList(args, util);
        t.equal(actionableErrors(runtime).pop().reason, 'catalog_unavailable');
        t.same(list.value, ['previous']);
    }
    blocks._catalogState = {status: 'current', catalog: catalogResult};
    await blocks.catalogToList({...args, KIND: 'other'}, util);
    t.equal(actionableErrors(runtime).pop().reason, 'invalid_params');
    await blocks.catalogToList(args, {target: {lookupOrCreateList: () => null}});
    t.equal(actionableErrors(runtime).pop().reason, 'invalid_output_list');
    let finishAcquisition;
    blocks._catalogPromise = new Promise(resolve => {
        finishAcquisition = resolve;
    });
    const completion = blocks.catalogToList(args, util);
    blocks._resetCatalog();
    blocks._catalogState = {status: 'current', catalog: catalogResult};
    finishAcquisition();
    await completion;
    t.equal(actionableErrors(runtime).pop().reason, 'catalog_unavailable');
    t.same(list.value, ['previous'], 'an old request cannot copy the successor connection catalog');
    t.equal(list._monitorUpToDate, true);
    t.equal(socket.sent.length, 1);
});

test('hello advertises protocol 24.0.0 and Scratch 2400.2.0', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    t.equal(socket.url, `wss://bridge.mc-remote.com/?sandbox=${DEFAULT_SANDBOX_ROUTE}`);
    t.same(socket.protocols, [
        oneShotTransportFixture.probe_protocol,
        oneShotTransportFixture.selected_protocol
    ]);
    const hello = socket.lastSent();
    t.equal(hello.jsonrpc, '2.0');
    t.equal(hello.id, 1, 'client-numbered id starts at 1');
    t.equal(hello.method, 'hello');
    t.equal(hello.params.protocol, '24.0.0', 'clean protocol semver, no channel suffix');
    t.equal(hello.params.client.name, 'scratch-mcremote');
    t.equal(hello.params.client.version, '2400.2.0', 'client build label is diagnostic only');
    t.equal(hello.params.sandbox, void 0, 'sandbox routing is not part of hello');
    t.end();
});

test('connect fails closed when the Bridge does not select the one-shot transport', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.protocol = oneShotTransportFixture.probe_protocol;
    socket.fireOpen();

    return t.rejects(result, {reason: 'bridge_transport_incompatible'}).then(() => {
        t.equal(socket.sent.length, 0, 'hello is not sent through an incompatible Bridge');
        t.end();
    });
});

test('connect uses the runtime McRemote connection target', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    runtime.getMcRemoteConnectionTarget = () => ({
        sandboxRoute: 'sb-dev.mc-remote.com',
        label: 'Development Sandbox'
    });
    const blocks = new McRemote(runtime);
    blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    t.equal(socket.url, 'wss://bridge.mc-remote.com/?sandbox=sb-dev.mc-remote.com');
    t.same(latestObservation(runtime).connectionTarget, {
        sandboxRoute: 'sb-dev.mc-remote.com',
        label: 'Development Sandbox'
    });
    t.equal(socket.lastSent().params.sandbox, void 0, 'hello payload stays route-free');
    t.end();
});

test('connect uses the runtime-configured bridge and default sandbox without overriding the client version', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    runtime.getMcRemoteRuntimeConfig = () => ({
        bridgeUrl: 'wss://bridge.classroom.example/ws',
        defaultSandbox: 'minecraft.classroom.example',
        connectionEnabled: true,
        releaseIdentity: 'test-release'
    });
    const blocks = new McRemote(runtime);
    blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    t.equal(
        socket.url,
        'wss://bridge.classroom.example/ws?sandbox=minecraft.classroom.example'
    );
    t.equal(socket.lastSent().params.client.version, '2400.2.0');
    t.end();
});

test('disabled runtime config refuses before opening a WebSocket', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    runtime.getMcRemoteRuntimeConfig = () => ({
        bridgeUrl: 'wss://bridge.mc-remote.com',
        defaultSandbox: DEFAULT_SANDBOX_ROUTE,
        connectionEnabled: false,
        releaseIdentity: 'showcase'
    });
    const blocks = new McRemote(runtime);

    return t.rejects(blocks.connect(), {reason: 'connection_disabled'}).then(() => {
        t.equal(FakeWebSocket.instances.length, 0, 'no connection is attempted');
    });
});

test('hello includes a saved session token when available', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_saved');
    const blocks = new McRemote({});
    blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    const hello = socket.lastSent();
    t.same(hello.params.auth, {token: 'mcrs_saved'});
    t.end();
});

test('hello reads only the token scoped to the current sandbox route', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_default');
    global.localStorage.setItem(sessionTokenKey('sb-dev.mc-remote.com'), 'mcrs_dev');
    const runtime = newRuntime();
    runtime.getMcRemoteConnectionTarget = () => ({
        sandboxRoute: 'sb-dev.mc-remote.com',
        label: ''
    });
    const blocks = new McRemote(runtime);
    blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    const hello = socket.lastSent();
    t.same(hello.params.auth, {token: 'mcrs_dev'});
    t.end();
});

test('McRemote observation logs hello frames and redacts session tokens', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_saved');
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    const helloSent = latestObservation(runtime);
    t.equal(helloSent.status, 'disconnected');
    t.equal(helloSent.displayAlias, '', 'alias is not issued before authenticated hello succeeds');
    t.equal(helloSent.frameLog.length, 1);
    t.equal(helloSent.frameLog[0].streamId, 'default');
    t.equal(helloSent.frameLog[0].direction, 'send');
    t.equal(helloSent.frameLog[0].method, 'hello');
    t.same(helloSent.frameLog[0].payload.params.auth, {token: '[redacted]'});
    t.equal(JSON.stringify(helloSent).indexOf('mcrs_saved'), -1, 'saved token is never exposed');

    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash: null,
            world_constants: {y_sea: 63},
            permissions: {build: true},
            dimension: 'minecraft:overworld',
            origin: [200, 0, 200]
        }});

    return result.then(() => {
        const connected = latestObservation(runtime);
        t.equal(connected.status, 'connected');
        t.equal(connected.sourceKind, 'scratch');
        t.match(connected.displayAlias, /^[A-Z]+-[A-Z]+-[0-9]{6}$/);
        t.same(connected.hello, {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            catalogHash: null,
            supported_mc_versions: ['1.21.11'],
            world_constants: {y_sea: 63},
            permissions: {build: true},
            dimension: 'minecraft:overworld',
            origin: [200, 0, 200]
        });
        t.equal(connected.frameLog.length, 2);
        t.equal(connected.frameLog[1].direction, 'receive');
        t.equal(connected.frameLog[1].method, 'hello');
        t.end();
    });
});

test('droppedFrames stays 0 while the frame log is within FRAME_LOG_LIMIT', t => {
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    for (let i = 0; i < 99; i++) blocks._appendFrame('send', {method: 'test.method'});
    t.equal(latestObservation(runtime).droppedFrames, 0);
    t.equal(latestObservation(runtime).frameLog.length, 99);
    t.end();
});

test('droppedFrames accumulates the exact number of frames trimmed once FRAME_LOG_LIMIT is exceeded', t => {
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    for (let i = 0; i < 105; i++) blocks._appendFrame('send', {method: 'test.method'});
    let snapshot = latestObservation(runtime);
    t.equal(snapshot.frameLog.length, 100, 'the log itself stays bounded at FRAME_LOG_LIMIT');
    t.equal(snapshot.droppedFrames, 5, 'the 5 oldest frames beyond the limit are counted as dropped');

    for (let i = 0; i < 20; i++) blocks._appendFrame('send', {method: 'test.method'});
    snapshot = latestObservation(runtime);
    t.equal(snapshot.frameLog.length, 100);
    t.equal(snapshot.droppedFrames, 25, 'dropped frames accumulate across multiple trims, never reset alone');
    t.end();
});

test('droppedFrames resets to 0 at the same connection-reset boundary as the frame log itself', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    for (let i = 0; i < 105; i++) blocks._appendFrame('send', {method: 'test.method'});
    t.equal(latestObservation(runtime).droppedFrames, 5);

    blocks.connect();
    const snapshot = latestObservation(runtime);
    t.equal(snapshot.droppedFrames, 0, 'a new connection resets droppedFrames alongside frameLog');
    t.equal(snapshot.frameLog.length, 0, 'the reset clears the frame log itself at the same boundary');
    t.end();
});

test('empty events.poll exchanges do not evict useful WireScope history', async t => {
    const {blocks, socket} = await newConnectedBlocks(newEventRuntime());
    blocks._scheduleEventPoll = () => {};
    t.equal(socket.lastSent().method, 'events.poll');
    for (let i = 0; i < 100; i++) {
        blocks._appendFrame('send', {id: 1000 + i, method: 'world.setBlock'});
    }
    const usefulSequences = blocks._frameLog.filter(frame => frame.method === 'world.setBlock')
        .map(frame => frame.sequence);
    t.equal(usefulSequences.length, 100);
    const droppedBeforeReply = blocks._droppedFrameCount;

    for (let i = 0; i < 50; i++) {
        socket.fireMessage({
            jsonrpc: '2.0',
            id: socket.lastSent().id,
            result: {
                events: [],
                through_sequence: 0,
                latest_sequence: 0,
                filtered_out: 0,
                overflow_dropped_total: 0,
                capacity_dropped_total: 0,
                explicitly_discarded_total: 0
            }
        });
        await nextTurn();
        if (i < 49) blocks._pollEvents(blocks._eventPollGeneration);
    }
    t.same(blocks._frameLog.map(frame => frame.sequence), usefulSequences);
    t.equal(blocks._droppedFrameCount, droppedBeforeReply, '50 empty replies do not trim more history');
    t.end();
});

test('McRemote observation normalizes top-level y_sea into world constants', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '26.1.2',
            supported_mc_versions: ['1.21.11'],
            y_sea: 63,
            catalogHash: null,
            dimension: 'myworld:world',
            origin: [200, 0, 200]
        }});

    return result.then(() => {
        t.same(latestObservation(runtime).hello, {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '26.1.2',
            catalogHash: null,
            supported_mc_versions: ['1.21.11'],
            world_constants: {y_sea: 63},
            permissions: null,
            dimension: 'myworld:world',
            origin: [200, 0, 200]
        });
        t.end();
    });
});

test('auth_required starts pair flow, stores token, retries hello and fires the hat', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();

    t.equal(socket.lastSent().method, 'hello');
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        error: {
            code: -32000,
            message: 'auth required',
            data: {reason: 'auth_required'}
        }});

    return nextTurn()
        .then(() => {
            const pairBegin = socket.lastSent();
            t.same(socket.lastTransportMessage(), {
                [oneShotTransportFixture.hint_key]: oneShotTransportFixture.hint,
                payload: JSON.stringify(pairBegin)
            });
            t.equal(pairBegin.method, 'auth.pairBegin');
            t.same(pairBegin.params.token_type, 'session');
            t.equal(pairBegin.params.client.name, 'scratch-mcremote');
            t.equal(pairBegin.params.client.version, '2400.2.0');
            t.equal(latestObservation(runtime).status, 'pairing');
            socket.fireMessage({jsonrpc: '2.0',
                id: 2,
                result: {pairing_id: 'pair-1', pair_code: '827419', expires_in: 120}});
            return nextTurn();
        })
        .then(() => {
            t.equal(blocks.pairCode(), '827-419');
            t.equal(blocks.pairCommand(), '/mcremote pair 827-419');
            t.equal(latestObservation(runtime).pairCode, '827-419');
            t.equal(latestObservation(runtime).pairCommand, '/mcremote pair 827-419');
            const pairPoll = socket.lastSent();
            t.same(socket.lastTransportMessage(), {
                [oneShotTransportFixture.hint_key]: oneShotTransportFixture.hint,
                payload: JSON.stringify(pairPoll)
            });
            t.equal(pairPoll.method, 'auth.pairPoll');
            t.same(pairPoll.params, {pairing_id: 'pair-1'});
            socket.fireMessage({jsonrpc: '2.0',
                id: 3,
                result: {status: 'ok', token: 'mcrs_new'}});
            return nextTurn();
        })
        .then(() => {
            const retryHello = socket.lastSent();
            t.equal(socket.lastTransportMessage().jsonrpc, '2.0', 'retry hello stays on the persistent transport');
            t.equal(retryHello.method, 'hello');
            t.same(retryHello.params.auth, {token: 'mcrs_new'});
            t.equal(global.localStorage.getItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE)), 'mcrs_new');
            t.same(runtime.startedHats, [], 'pairing hat waits for successful hello');
            socket.fireMessage({jsonrpc: '2.0',
                id: 4,
                result: {
                    protocol: McRemote.PROTOCOL_VERSION,
                    mc_version: '1.21.11',
                    supported_mc_versions: ['1.21.11'],
                    catalogHash: null,
                    world_constants: {y_sea: 63}
                }});
            return result;
        })
        .then(value => {
            t.equal(value, void 0);
            t.same(runtime.startedHats, ['mcremote_whenPaired']);
            t.equal(latestObservation(runtime).status, 'connected');
            t.equal(latestObservation(runtime).pairCode, '');
            t.equal(JSON.stringify(latestObservation(runtime)).indexOf('mcrs_new'), -1, 'new token is never exposed');
            t.equal(
                JSON.stringify(observations(runtime)).indexOf(oneShotTransportFixture.hint_key),
                -1,
                'Bridge transport hints are never exposed to WireScope observations'
            );
            t.end();
        });
});

test('auth errors clear only the token scoped to the current sandbox route', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_bad');
    global.localStorage.setItem(sessionTokenKey('sb-dev.mc-remote.com'), 'mcrs_dev');
    const blocks = new McRemote({});
    blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        error: {
            code: -32000,
            message: 'token invalid',
            data: {reason: 'token_invalid'}
        }});
    return nextTurn().then(() => {
        t.equal(global.localStorage.getItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE)), null);
        t.equal(global.localStorage.getItem(sessionTokenKey('sb-dev.mc-remote.com')), 'mcrs_dev');
        t.end();
    });
});

test('credential management methods stay on the persistent transport', t => {
    return newConnectedBlocks().then(({blocks, socket}) => {
        const response = blocks._request('auth.listCredentials', []);
        const request = socket.lastTransportMessage();
        t.equal(request.method, 'auth.listCredentials');
        t.equal(request[oneShotTransportFixture.hint_key], void 0);
        socket.fireMessage({jsonrpc: '2.0', id: request.id, result: {credentials: []}});
        return response.then(() => t.end());
    });
});

test('non-auth hello errors surface as connection errors without clearing the sandbox token', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_allowed');
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        error: {
            code: -32003,
            message: 'permission denied',
            data: {reason: 'permission_denied'}
        }});

    return result.then(
        () => t.fail('should have rejected'),
        err => {
            const observation = latestObservation(runtime);
            t.equal(err.reason, 'permission_denied');
            t.equal(observation.status, 'error');
            t.equal(observation.lastError.reason, 'permission_denied');
            t.equal(global.localStorage.getItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE)), 'mcrs_allowed');
            t.end();
        }
    );
});

test('hello accepts a server with a newer compatible protocol minor', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0', id: 1, result: {protocol: '24.1.99'}});

    return result.then(() => {
        t.equal(blocks._connectionStatus, 'connected');
        t.end();
    });
});

test('protocol 24.0.0 client accepts a 24.0.0 server', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    t.equal(socket.lastSent().params.protocol, '24.0.0');
    socket.fireMessage({jsonrpc: '2.0', id: 1, result: {protocol: '24.0.0'}});

    return result.then(() => {
        t.equal(blocks._connectionStatus, 'connected');
        t.end();
    });
});

test('hello rejects a 23.3.0 server before commands can run', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const connection = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0', id: 1, result: {protocol: '23.3.0'}});

    return Promise.all([
        connection.then(
            () => t.fail('connection should have rejected'),
            error => t.equal(error.reason, 'protocol_mismatch')
        ),
        blocks.postToChat({MSG: 'test'})
    ]).then(() => {
        const observation = latestObservation(runtime);
        t.equal(observation.status, 'error');
        t.equal(observation.lastError.reason, 'protocol_mismatch');
        t.equal(socket.sent.length, 1);
        t.end();
    });
});

test('hello rejects protocol 25 while ignoring the patch within the supported major', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const connection = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0', id: 1, result: {protocol: '25.0.99'}});
    t.equal(blocks._isProtocolCompatible('24.0.99'), true, 'server patch is ignored');
    return connection.then(
        () => t.fail('25.0.x must not be accepted'),
        error => {
            t.equal(error.reason, 'protocol_mismatch');
            t.end();
        }
    );
});

test('commands are not sent after hello fails before connection is established', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_allowed');
    const blocks = new McRemote({});
    const connection = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        error: {
            code: -32000,
            message: 'permission_denied',
            data: {reason: 'permission_denied'}
        }});

    const command = blocks.postToChat({MSG: 'test'});
    return Promise.all([
        connection.then(
            () => t.fail('connection should have rejected'),
            err => t.equal(err.reason, 'permission_denied')
        ),
        command
    ]).then(() => {
        t.equal(socket.sent.length, 1);
        t.equal(socket.lastSent().method, 'hello');
        t.end();
    });
});

test('connectTo forwards the sandbox name in the bridge URL query', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    blocks.connectTo({NAME: 'sb2.mc-remote.com'});
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    t.equal(socket.url, 'wss://bridge.mc-remote.com/?sandbox=sb2.mc-remote.com');
    t.equal(socket.lastSent().params.sandbox, void 0, 'hello payload stays route-free');
    t.end();
});

test('connectTo URL-encodes the sandbox route hint', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    blocks.connectTo({NAME: 'sb dev.mc-remote.com'});
    const socket = FakeWebSocket.instances[0];
    t.equal(socket.url, 'wss://bridge.mc-remote.com/?sandbox=sb+dev.mc-remote.com');
    t.end();
});

test('connect block resolves without exposing the hello result', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            catalogHash: null,
            world_constants: {y_sea: 63}
        }});
    return result.then(value => {
        t.equal(value, void 0);
        t.end();
    });
});

test('commands are not sent before hello completes', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    const result = blocks.postToChat({MSG: 'too early'});

    return result.then(() => {
        t.equal(socket.sent.length, 1);
        t.equal(socket.lastSent().method, 'hello');
        t.end();
    });
});

test('disconnected commands emit connection guidance only once per disconnected period', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);

    await blocks.postToChat({MSG: 'one'});
    await blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone'});

    t.equal(actionableErrors(runtime).length, 1);
    t.equal(actionableErrors(runtime)[0].reason, 'not_connected');
    t.equal(latestObservation(runtime).lastError.reason, 'not_connected');
});

test('successful reconnect resets disconnected command guidance when auto reconnect is disabled', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    blocks._connectionPolicy.autoReconnect = false;
    await blocks.postToChat({MSG: 'before connection'});

    const connected = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            catalogHash: null
        }
    });
    await connected;
    socket.fireClose({code: 1006, reason: 'network_lost'});
    await blocks.postToChat({MSG: 'after disconnect'});

    t.equal(actionableErrors(runtime).length, 2);
    t.equal(actionableErrors(runtime)[1].reason, 'not_connected');
});

test('connect block reuses an in-flight connection instead of opening a duplicate socket', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const first = blocks.connect();
    const second = blocks.connect();
    const socket = FakeWebSocket.instances[0];

    t.equal(FakeWebSocket.instances.length, 1);
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            catalogHash: null,
            world_constants: {y_sea: 63}
        }});
    return Promise.all([first, second]).then(() => {
        t.equal(FakeWebSocket.instances.length, 1);
        t.end();
    });
});

test('connect block reuses an open connection instead of opening a duplicate socket', t =>
    newConnectedBlocks().then(({blocks}) => blocks.connect().then(() => {
        t.equal(FakeWebSocket.instances.length, 1);
        t.end();
    }))
);

test('close before hello rejects the connect block instead of hanging', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireClose();

    return result.then(
        () => t.fail('should have rejected'),
        err => {
            t.match(err.message, /closed/);
            t.end();
        }
    );
});

test('connectTo is kept as a hidden debug block with the default sandbox route', t => {
    global.localStorage.clear();
    const blocks = new McRemote({});
    const connectTo = blocks.getInfo().blocks.find(block => block.opcode === 'connectTo');
    t.equal(connectTo.hideFromPalette, true);
    t.equal(connectTo.arguments.NAME.defaultValue, 'sb.mc-remote.com');
    t.end();
});

test('connectTo debug block uses the runtime-configured default sandbox route', t => {
    global.localStorage.clear();
    const runtime = newRuntime();
    runtime.getMcRemoteRuntimeConfig = () => ({
        bridgeUrl: 'wss://bridge-beta.mc-remote.com',
        defaultSandbox: 'sb-beta.mc-remote.com',
        connectionEnabled: true,
        releaseIdentity: 'beta'
    });
    const blocks = new McRemote(runtime);
    const connectTo = blocks.getInfo().blocks.find(block => block.opcode === 'connectTo');
    t.equal(connectTo.arguments.NAME.defaultValue, 'sb-beta.mc-remote.com');
    t.end();
});

test('build dimension block offers standard refs and accepts reporters', t => {
    global.localStorage.clear();
    const blocks = new McRemote({});
    const info = blocks.getInfo();
    t.match(info.menuIconURI, /^data:image\/png;base64,.+/);
    t.match(info.blockIconURI, /^data:image\/png;base64,.+/);
    const setDimension = info.blocks.find(block => block.opcode === 'setDimension');
    t.equal(setDimension.arguments.DIMENSION.defaultValue, 'overworld');
    t.equal(info.menus.dimensions.acceptReporters, true);
    t.same(info.menus.dimensions.items.map(item => item.value), ['overworld', 'the_nether', 'the_end']);
    t.end();
});

test('setBuildOrigin block shows the fixed y value', t => {
    global.localStorage.clear();
    const blocks = new McRemote({});
    const setBuildOrigin = blocks.getInfo().blocks.find(block => block.opcode === 'setBuildOrigin');
    t.equal(setBuildOrigin.text, 'set build origin (x, y, z) to [X],  0,  [Z]');
    t.same(Object.keys(setBuildOrigin.arguments), ['X', 'Z']);
    t.end();
});

test('position coordinates use spaced colons while direction vectors stay compact', t => {
    const info = new McRemote({}).getInfo();
    const blocks = Object.fromEntries(info.blocks
        .filter(block => typeof block !== 'string')
        .map(block => [block.opcode, block]));
    for (const opcode of [
        'setBlock', 'setBlocks', 'getBlock', 'getBlocks', 'getHeight', 'getHeightBelow',
        'getSign', 'setSign', 'updateSignLine', 'spawnParticle', 'spawnEntity', 'strikeLightning',
        'setPlayerPos', 'setPlayerPose', 'setPlayerXYZ'
    ]) {
        t.match(blocks[opcode].text, /\bx :\[X(?:1)?\]/, `${opcode} formats its x position as "x :"`);
    }
    for (const opcode of ['setPlayerDirection', 'setEntityDirection']) {
        t.match(blocks[opcode].text, /\bx\[X\]/, `${opcode} keeps its vector component compact`);
    }
    t.end();
});

test('build mode and flush command blocks expose one shared stream control surface', t => {
    global.localStorage.clear();
    const blocks = new McRemote({});
    const info = blocks.getInfo();
    const setBuildMode = info.blocks.find(block => block.opcode === 'setBuildMode');
    const flushBuildCommands = info.blocks.find(block => block.opcode === 'flushBuildCommands');
    t.equal(setBuildMode.arguments.MODE.defaultValue, 'DEBUG');
    t.equal(setBuildMode.arguments.TRACE_DELAY.defaultValue, 0.25);
    t.same(info.menus.buildModes.items.map(item => item.value), ['DEBUG', 'TRACE', 'FAST']);
    t.ok(flushBuildCommands, 'explicit connection.flush command is visible');
    t.end();
});

test('b6 events expose three hats and thread-local accessors without raw poll controls', t => {
    const info = new McRemote({}).getInfo();
    const opcodes = info.blocks.filter(block => typeof block !== 'string').map(block => block.opcode);
    for (const opcode of [
        'whenPickaxePoke',
        'whenChatPosted',
        'whenProjectileHit',
        'eventValue',
        'eventStatus'
    ]) {
        t.ok(opcodes.includes(opcode), `${opcode} is public`);
    }
    t.notOk(opcodes.includes('eventsPoll'), 'raw events.poll is not a public block');
    t.notOk(opcodes.includes('eventsClear'), 'events.clear remains outside b6');
    t.end();
});

test('b7 direction and full-lightning blocks expose the fixed learner surface', t => {
    const info = new McRemote({}).getInfo();
    const blocks = Object.fromEntries(info.blocks
        .filter(block => typeof block !== 'string')
        .map(block => [block.opcode, block]));

    t.equal(blocks.playerDirection.blockType, 'reporter');
    t.equal(blocks.playerDirection.text, 'player direction [AXIS]');
    t.equal(blocks.setPlayerDirection.blockType, 'command');
    t.equal(blocks.setPlayerDirection.text, 'set player direction to x[X]  y[Y]  z[Z]');
    t.equal(blocks.entityDirection.blockType, 'reporter');
    t.equal(blocks.entityDirection.text, 'direction [AXIS] of entity [HANDLE]');
    t.equal(blocks.setEntityDirection.blockType, 'command');
    t.equal(blocks.setEntityDirection.text, 'set direction of entity [HANDLE] to x[X]  y[Y]  z[Z]');
    t.equal(blocks.strikeLightning.blockType, 'command');
    t.equal(blocks.strikeLightning.text, 'strike lightning at x :[X]  y :[Y]  z :[Z]');
    t.same(info.menus.directionAxes.items.map(item => item.value), ['x', 'y', 'z']);
    t.notOk(blocks.strikeLightningEffect, 'effect-only lightning is not public');
    t.end();
});

test('b7 Scratch surface maps directly to the owner fixture contract', t => {
    const fixtureBytes = fs.readFileSync(directionLightningFixturePath);
    const methods = directionLightningFixture.methods;
    t.equal(fixtureBytes.length, 20367, 'successor owner fixture size is unchanged');
    t.equal(
        crypto.createHash('sha256')
            .update(fixtureBytes)
            .digest('hex'),
        '586d24bf40136eec31f1827f23ef5b317f15100a17a635d7fe9f165e0af40dce',
        'successor owner fixture identity is unchanged'
    );
    t.equal(directionLightningFixture.protocol, '23.1.0');
    t.same([
        methods.player_get_direction,
        methods.player_set_direction,
        methods.entity_get_direction,
        methods.entity_set_direction,
        methods.strike_lightning
    ], [
        'player.getDirection',
        'player.setDirection',
        'entity.getDirection',
        'entity.setDirection',
        'world.strikeLightning'
    ]);
    t.same(directionLightningFixture.rejected_methods, ['world.strikeLightningEffect']);
    const caseCount = JSON.stringify(directionLightningFixture).match(/"id":"B7-/g);
    const caseIds = Array.from(
        JSON.stringify(directionLightningFixture).matchAll(/"id":"(B7-[^"]+)"/g),
        match => match[1]
    );
    t.equal(caseCount && caseCount.length, 93, 'all 93 successor owner cases remain addressable');
    t.equal(new Set(caseIds).size, 93, 'all successor owner case IDs are unique');
    t.equal(directionLightningFixture.particle_builder_regression.wire_changed, false);
    t.equal(directionLightningFixture.particle_builder_regression.method, 'world.spawnParticle');
    t.end();
});

test('pairing reporter blocks are exposed', t => {
    global.localStorage.clear();
    const blocks = new McRemote({});
    const info = blocks.getInfo();
    t.ok(info.blocks.find(block => block.opcode === 'pairCode'));
    t.ok(info.blocks.find(block => block.opcode === 'pairCommand'));
    t.ok(info.blocks.find(block => block.opcode === 'whenPaired'));
    t.end();
});

test('setDimension preserves a general DimensionRef and accepts canonical context', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setDimension({DIMENSION: 'myworld:world'});
        const msg = socket.lastSent();
        t.equal(msg.jsonrpc, '2.0');
        t.equal(msg.method, 'build.setDimension');
        t.equal(msg.id, 2, 'build state changes wait for acknowledgement');
        t.same(msg.params, ['myworld:world']);
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: dimensionFixture.custom_build_context});
        return result.then(value => {
            t.equal(value, void 0);
            t.end();
        });
    })
);

test('setDimension rejects case, whitespace, and malformed refs without sending', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    const before = socket.sent.length;
    for (const dimension of dimensionFixture.invalid_refs) {
        await blocks.setDimension({DIMENSION: dimension});
    }
    t.equal(socket.sent.length, before);
});

test('reconnect reuses the sandbox token and starts build state from defaults', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_saved');
        const setDimension = blocks.setDimension({DIMENSION: 'the_nether'});
        socket.fireMessage({jsonrpc: '2.0',
            id: 2,
            result: {
                dimension: 'minecraft:the_nether', origin: [200, 0, 200]
            }});
        return setDimension.then(() => {
            socket.fireClose();
            const reconnect = blocks.connect();
            const nextSocket = FakeWebSocket.instances[1];
            nextSocket.fireOpen();

            const hello = nextSocket.lastSent();
            t.equal(hello.id, 1, 'request ids reset per connection');
            t.equal(hello.method, 'hello');
            t.same(hello.params.auth, {token: 'mcrs_saved'});
            t.equal(nextSocket.sent.length, 1, 'build state is not replayed automatically');

            nextSocket.fireMessage({jsonrpc: '2.0',
                id: 1,
                result: {
                    protocol: McRemote.PROTOCOL_VERSION,
                    mc_version: '1.21.11',
                    supported_mc_versions: ['1.21.11'],
                    catalogHash: null,
                    world_constants: {y_sea: 63}
                }});
            return reconnect;
        }).then(() => t.end());
    })
);

test('sandbox switch uses the token scoped to the newly selected route', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_default');
        global.localStorage.setItem(sessionTokenKey('sb-dev.mc-remote.com'), 'mcrs_dev');
        blocks.runtime.getMcRemoteConnectionTarget = () => ({
            sandboxRoute: 'sb-dev.mc-remote.com',
            label: 'Development Sandbox'
        });
        socket.fireClose();

        const reconnect = blocks.connect();
        const nextSocket = FakeWebSocket.instances[1];
        nextSocket.fireOpen();
        t.equal(nextSocket.url, 'wss://bridge.mc-remote.com/?sandbox=sb-dev.mc-remote.com');
        t.same(nextSocket.lastSent().params.auth, {token: 'mcrs_dev'});
        nextSocket.fireMessage({jsonrpc: '2.0',
            id: 1,
            result: {
                protocol: McRemote.PROTOCOL_VERSION,
                mc_version: '1.21.11',
                supported_mc_versions: ['1.21.11'],
                catalogHash: null,
                world_constants: {y_sea: 63}
            }});
        return reconnect.then(() => t.end());
    })
);

test('permission_denied does not clear the current sandbox token', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'mcrs_allowed');
        const result = blocks.setDimension({DIMENSION: 'the_nether'});
        socket.fireMessage({jsonrpc: '2.0',
            id: 2,
            error: {
                code: -32003,
                message: 'permission denied',
                data: {reason: 'permission_denied'}
            }});
        return result.then(() => {
            t.equal(global.localStorage.getItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE)), 'mcrs_allowed');
            t.end();
        });
    })
);

test('setBuildOrigin seals y at 0 for Scratch', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setBuildOrigin({X: 240, Z: 260});
        const msg = socket.lastSent();
        t.equal(msg.method, 'build.setOrigin');
        t.equal(msg.id, 2, 'build state changes wait for acknowledgement');
        t.same(msg.params, [240, 0, 260]);
        socket.fireMessage({jsonrpc: '2.0',
            id: 2,
            result: {
                dimension: 'minecraft:overworld', origin: [240, 0, 260]
            }});
        return result.then(() => t.end());
    })
);

test('postToChat is an acknowledged request', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.postToChat({MSG: 'hello'});
        const msg = socket.lastSent();
        t.equal(msg.jsonrpc, '2.0');
        t.equal(msg.method, 'chat.post');
        t.equal(msg.id, 2, 'chat.post waits for acknowledgement');
        t.same(msg.params, ['hello']);
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return result.then(() => t.end());
    })
);

test('setBlock sends a structured BlockSpec and waits for a null result in DEBUG mode', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        blocks._catalogState = {status: 'current', catalog: catalogBody};
        const result = blocks.setBlock({X: 1, Y: 2, Z: 3, BLOCK: 'oak_log', STATE: 'axis=z'});
        const msg = socket.lastSent();
        t.equal(msg.jsonrpc, '2.0');
        t.equal(msg.method, 'world.setBlock');
        t.equal(msg.id, 2, 'setBlock waits for acknowledgement');
        t.same(msg.params, [1, 2, 3, {block_id: 'oak_log', state: {axis: 'z'}}]);
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return result.then(() => t.end());
    })
);

test('setBlocks sends an empty state object without requiring a catalog', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setBlocks({
            X1: 1,
            Y1: 2,
            Z1: 3,
            X2: 4,
            Y2: 5,
            Z2: 6,
            BLOCK: 'minecraft:glass',
            STATE: ''
        });
        const msg = socket.lastSent();
        t.equal(msg.jsonrpc, '2.0');
        t.equal(msg.method, 'world.setBlocks');
        t.equal(msg.id, 2, 'setBlocks waits for acknowledgement');
        t.same(msg.params, [1, 2, 3, 4, 5, 6, {block_id: 'minecraft:glass', state: {}}]);
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return result.then(() => t.end());
    })
);

test('server rejections reach mini without changing connection state or command completion', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const cases = [
        ['world.setBlock', () => blocks.setBlock({X: 0, Y: 320, Z: 0, BLOCK: 'stone'}),
            -32000, {reason: 'out_of_bounds', bounds: {y_min: -64, y_max: 319}, violating: {x: 0, y: 320, z: 0}}],
        ['world.setBlocks', () => blocks.setBlocks({
            X1: 0, Y1: 0, Z1: 0, X2: 32, Y2: 32, Z2: 32, BLOCK: 'stone'
        }), -32000, {reason: 'block_count_limit_exceeded', requested: 35937, limit: 32768}],
        ['world.setBlock', () => blocks.setBlock({X: 100, Y: 63, Z: 0, BLOCK: 'stone'}),
            -32000, {reason: 'build_range_exceeded',
                bounds: {build_range: 50, center: {x: 0, z: 0}},
                violating: {x: 100, y: 63, z: 0}}],
        ['world.spawnEntity', () => blocks.spawnEntity({
            ENTITY: 'minecraft:allay', X: 0, Y: 63, Z: 0, VARIABLE: {id: 'var', name: 'entity'}
        }, {target: {lookupOrCreateVariable: () => ({value: '', isCloud: false})}}), -32601,
        {reason: 'method_not_found'}],
        ['world.spawnParticle', () => blocks.spawnParticle({PARTICLE: 'minecraft:flame'}),
            -32601, undefined],
        ['player.setDirection', () => blocks.setPlayerDirection({X: 0, Y: 0, Z: 0}),
            -32602, {reason: 'zero_direction'}]
    ];
    let previousErrorId = latestObservation(runtime).lastOperationErrorId;
    for (const [method, run, code, data] of cases) {
        const completion = run();
        const request = socket.lastSent();
        t.equal(request.method, method);
        socket.fireMessage({jsonrpc: '2.0', id: request.id, error: {code, message: 'Rejected', data}});
        await completion;
        const observed = latestObservation(runtime);
        t.equal(observed.status, 'connected');
        t.equal(observed.lastError, null, 'operation errors are separate from the connection error');
        t.match(observed.lastOperationError, {method, code});
        t.equal(observed.lastOperationErrorId, ++previousErrorId, 'one ID per rejected operation');
        if (data) {
            const {reason, ...details} = data;
            t.equal(observed.lastOperationError.reason, reason);
            if (Object.keys(details).length) t.same(observed.lastOperationError.data, details);
        }
    }
    const operationError = latestObservation(runtime).lastOperationError;
    socket.fireMessage({jsonrpc: '2.0', id: 9999, error: {code: -32603, message: 'Unmatched reply'}});
    t.same(latestObservation(runtime).lastOperationError, operationError);
    const monitor = blocks.getBlock({X: 0, Y: 320, Z: 0}, {thread: {updateMonitor: true}});
    socket.fireMessage({
        jsonrpc: '2.0',
        id: socket.lastSent().id,
        error: {code: -32000, message: 'Outside world', data: {reason: 'out_of_bounds'}}
    });
    t.equal(await monitor, '⟦mcr-error:remote_error⟧');
    t.same(latestObservation(runtime).lastOperationError, operationError,
        'a background monitor cannot replace the last operation error');
    const next = blocks.postToChat({MSG: 'Still connected'});
    const request = socket.lastSent();
    t.equal(request.method, 'chat.post');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: null});
    await next;
    t.same(latestObservation(runtime).lastOperationError, operationError, 'success does not erase the last failure');
    t.equal(latestObservation(runtime).lastOperationErrorId, previousErrorId, 'other frames keep the same error ID');
    t.same(actionableErrors(runtime).map(error => error.reason), ['zero_direction'],
        'only the direction command emits its existing toast');
    socket.fireClose({code: 1000});
    const connecting = blocks.connect();
    const newSocket = FakeWebSocket.instances[1];
    newSocket.fireOpen();
    newSocket.fireMessage({jsonrpc: '2.0', id: 1, result: {protocol: McRemote.PROTOCOL_VERSION}});
    await connecting;
    t.equal(latestObservation(runtime).lastOperationError, null, 'new connection clears the previous operation');
});

test('FAST mode is applied after a flush fence and sends setters as notifications', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const changingMode = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0.25});
        const flush = socket.lastSent();
        t.equal(flush.method, 'connection.flush');
        t.same(flush.params, []);
        t.type(flush.id, 'number');

        const settingBlock = blocks.setBlock({X: 1, Y: 2, Z: 3, BLOCK: 'stone', STATE: ''});
        t.equal(socket.sent.length, 2, 'later setter is fenced until flush succeeds');
        socket.fireMessage({jsonrpc: '2.0', id: flush.id, result: null});

        return changingMode.then(() => settingBlock).then(() => {
            const notification = socket.lastSent();
            t.equal(notification.method, 'world.setBlock');
            t.equal(notification.id, void 0, 'FAST omits the JSON-RPC id');
            t.same(notification.params, [1, 2, 3, {block_id: 'stone', state: {}}]);
            t.end();
        });
    })
);

test('FAST disconnect warns about writes sent after the last flush request', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const mode = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0});
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: null});
    await mode;
    const place = () => blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone'});
    await place();
    const flushing = blocks.flushBuildCommands();
    const flushId = socket.lastSent().id;
    await place();
    socket.fireMessage({jsonrpc: '2.0', id: flushId, result: null});
    await flushing;

    socket.fireClose({code: 1006});
    t.match(actionableErrors(runtime).at(-1), {deliveryFailure: true, completionUnknown: true});
    t.match(latestObservation(runtime).lastOperationError, {completionUnknown: true});
});

test('FAST disconnect after the final flush has no unconfirmed writes', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const mode = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0});
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: null});
    await mode;
    await blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone'});
    const flushing = blocks.flushBuildCommands();
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: null});
    await flushing;

    socket.fireClose({code: 1006});
    t.same(actionableErrors(runtime), []);
});

test('an expired active token makes the connect block start a fresh pairing', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const command = blocks.strikeLightning({X: 0, Y: 0, Z: 0});
    socket.fireMessage({
        jsonrpc: '2.0',
        id: socket.lastSent().id,
        error: {code: -32000, message: 'expired', data: {reason: 'token_expired'}}
    });
    await command;
    const guidance = actionableErrors(runtime).filter(error => error.localReason === 'pairing_required');
    t.equal(guidance.length, 1);
    t.equal(guidance[0].reason, 'token_expired');

    const opening = blocks.connect().catch(error => error);
    const replacement = FakeWebSocket.instances[1];
    replacement.fireOpen();
    replacement.fireMessage({
        jsonrpc: '2.0',
        id: replacement.lastSent().id,
        error: {code: -32000, message: 'authentication required', data: {reason: 'auth_required'}}
    });
    await waitFor(() => replacement.lastSent().method === 'auth.pairBegin');
    t.equal(replacement.lastSent().method, 'auth.pairBegin');
    replacement.fireClose({code: 1006});
    await opening;
});

test('TRACE waits once after a successful setter response', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const delays = [];
        blocks._delay = ms => {
            delays.push(ms);
            return Promise.resolve();
        };
        const changingMode = blocks.setBuildMode({MODE: 'TRACE', TRACE_DELAY: 0.25});
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return changingMode.then(() => {
            const settingBlocks = blocks.setBlocks({
                X1: 0, Y1: 0, Z1: 0, X2: 2, Y2: 2, Z2: 2, BLOCK: 'stone', STATE: ''
            });
            const request = socket.lastSent();
            t.equal(request.method, 'world.setBlocks');
            t.type(request.id, 'number');
            t.same(delays, [], 'TRACE waits only after success');
            socket.fireMessage({jsonrpc: '2.0', id: request.id, result: null});
            return settingBlocks;
        }).then(() => {
            t.same(delays, [250], 'one setBlocks call causes one delay');
            t.end();
        });
    })
);

test('TRACE reports a setter error immediately without applying its delay', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const delays = [];
        blocks._delay = ms => {
            delays.push(ms);
            return Promise.resolve();
        };
        const changingMode = blocks.setBuildMode({MODE: 'TRACE', TRACE_DELAY: 0.25});
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return changingMode.then(() => {
            const settingBlock = blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone', STATE: ''});
            const request = socket.lastSent();
            socket.fireMessage({
                jsonrpc: '2.0',
                id: request.id,
                error: {code: -32602, message: 'invalid block', data: {reason: 'invalid_block_state'}}
            });
            return settingBlock;
        }).then(() => {
            t.same(delays, [], 'failed setter does not delay the calling Scratch thread');
            t.end();
        });
    })
);

test('invalid TRACE delay leaves the current mode unchanged', t =>
    newConnectedBlocks(newRuntime()).then(({blocks, socket}) => {
        const result = blocks.setBuildMode({MODE: 'TRACE', TRACE_DELAY: 'not-a-number'});
        return result.then(() => {
            t.equal(socket.sent.length, 1, 'invalid input does not send connection.flush');
            const settingBlock = blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone', STATE: ''});
            const request = socket.lastSent();
            t.type(request.id, 'number', 'DEBUG remains active');
            socket.fireMessage({jsonrpc: '2.0', id: request.id, result: null});
            return settingBlock;
        }).then(() => t.end());
    })
);

test('TRACE delay accepts the inclusive 0 to 2 second range and rejects a larger value', t =>
    newConnectedBlocks(newRuntime()).then(({blocks, socket}) => {
        const acceptedZero = blocks.setBuildMode({MODE: 'DEBUG', TRACE_DELAY: 0});
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return acceptedZero.then(() => {
            t.equal(blocks._traceDelaySeconds, 0);
            const acceptedUpper = blocks.setBuildMode({MODE: 'TRACE', TRACE_DELAY: 2});
            return nextTurn().then(() => {
                const flush = socket.lastSent();
                t.equal(flush.method, 'connection.flush');
                socket.fireMessage({jsonrpc: '2.0', id: flush.id, result: null});
                return acceptedUpper;
            });
        }).then(() => {
            t.equal(blocks._traceDelaySeconds, 2);
            const before = socket.sent.length;
            return blocks.setBuildMode({MODE: 'DEBUG', TRACE_DELAY: 2.1}).then(() => {
                t.equal(socket.sent.length, before, 'out-of-range delay sends no flush');
                t.equal(blocks._buildMode, 'TRACE');
                t.equal(blocks._traceDelaySeconds, 2);
                return blocks.setBuildMode({MODE: 'DEBUG', TRACE_DELAY: -0.1});
            })
                .then(() => {
                    t.equal(socket.sent.length, before, 'negative delay sends no flush');
                    t.equal(blocks._buildMode, 'TRACE');
                    t.equal(blocks._traceDelaySeconds, 2);
                    t.end();
                });
        });
    })
);

test('failed mode transition retains DEBUG and releases later registrations', t =>
    newConnectedBlocks(newRuntime()).then(({blocks, socket}) => {
        const changingMode = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0.25});
        const flush = socket.lastSent();
        const settingBlock = blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone', STATE: ''});
        socket.fireMessage({jsonrpc: '2.0',
            id: flush.id,
            error: {code: -32000, message: 'flush failed', data: {reason: 'transport_lost'}}});
        return changingMode.then(() => {
            const request = socket.lastSent();
            t.equal(request.method, 'world.setBlock');
            t.type(request.id, 'number', 'old DEBUG mode remains active');
            t.equal(latestObservation(blocks.runtime).lastOperationError.reason, 'transport_lost');
            socket.fireMessage({jsonrpc: '2.0', id: request.id, result: null});
            return settingBlock;
        }).then(() => t.end());
    })
);

test('FAST applies finite WebSocket backpressure without dropping the notification', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const changingMode = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0.25});
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return changingMode.then(() => {
            socket.bufferedAmount = 1024 * 1024;
            const settingBlock = blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone', STATE: ''});
            t.equal(socket.sent.length, 2, 'notification waits while the browser buffer is full');
            socket.bufferedAmount = 0;
            return settingBlock;
        }).then(() => {
            const notification = socket.lastSent();
            t.equal(notification.method, 'world.setBlock');
            t.equal(notification.id, void 0);
            t.end();
        });
    })
);

test('a saturated outbound registration queue closes the connection without silent drops', t => {
    const runtime = newRuntime();
    return newConnectedBlocks(runtime).then(({blocks, socket}) => {
        const changingMode = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0.25});
        let x = 0;
        const placements = Array.from({length: 257}, () => blocks.setBlock({
            X: x++,
            Y: 0,
            Z: 0,
            BLOCK: 'stone',
            STATE: ''
        }));

        return Promise.all([changingMode, ...placements]).then(() => {
            t.equal(socket.closeCode, 1011);
            t.equal(socket.closeReason, 'backpressure');
            t.equal(blocks._connectionStatus, 'closed');
            t.equal(actionableErrors(runtime).length, 1, 'the unsent write warning is emitted once');
            t.equal(actionableErrors(runtime)[0].reason, undefined, 'transport reason is not a request error');
            t.equal(actionableErrors(runtime)[0].deliveryFailure, true);
            t.equal(actionableErrors(runtime)[0].notSent, true);
            t.end();
        });
    });
});

test('FAST notification is observable with a null request id and no synthetic response', t =>
    newConnectedBlocks(newRuntime()).then(({blocks, socket}) => {
        const changingMode = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0.25});
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return changingMode.then(() => blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'stone', STATE: ''})).then(() => {
            const frames = blocks._frameLog;
            const notification = frames[frames.length - 1];
            t.equal(notification.direction, 'send');
            t.equal(notification.id, void 0);
            t.equal(notification.method, 'world.setBlock');
            t.same(notification.payload, {
                jsonrpc: '2.0',
                method: 'world.setBlock',
                params: [0, 0, 0, {block_id: 'stone', state: {}}]
            });
            t.end();
        });
    })
);

test('flushBuildCommands sends the exact connection.flush request', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.flushBuildCommands();
        const request = socket.lastSent();
        t.equal(request.method, 'connection.flush');
        t.same(request.params, []);
        t.type(request.id, 'number');
        socket.fireMessage({jsonrpc: '2.0', id: request.id, result: null});
        return result.then(() => t.end());
    })
);

test('leaving FAST flushes earlier notifications before applying DEBUG', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const enteringFast = blocks.setBuildMode({MODE: 'FAST', TRACE_DELAY: 0.25});
        socket.fireMessage({jsonrpc: '2.0', id: 2, result: null});
        return enteringFast
            .then(() => blocks.setBlock({
                X: 0, Y: 0, Z: 0, BLOCK: 'stone', STATE: ''
            }))
            .then(() => {
                const notification = socket.lastSent();
                t.equal(notification.method, 'world.setBlock');
                t.equal(notification.id, void 0);

                const leavingFast = blocks.setBuildMode({MODE: 'DEBUG', TRACE_DELAY: 0.25});
                const flush = socket.lastSent();
                t.equal(flush.method, 'connection.flush');
                t.ok(socket.sent.indexOf(JSON.stringify(notification)) < socket.sent.length - 1,
                    'notification precedes the transition flush');
                socket.fireMessage({jsonrpc: '2.0', id: flush.id, result: null});
                return leavingFast;
            })
            .then(() => {
                t.equal(blocks._buildMode, 'DEBUG');
                t.end();
            });
    })
);

test('getBlock makes one request and resolves to canonical BlockInfoText', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.getBlock({X: 0, Y: 0, Z: 0});
        const msg = socket.lastSent();
        t.equal(msg.method, 'world.getBlock');
        t.equal(msg.id, 2, 'second request on the connection');
        socket.fireMessage({
            jsonrpc: '2.0', id: 2, result: {block_id: 'minecraft:oak_log', state: {axis: 'y'}}
        });
        return result.then(value => {
            t.equal(value, 'minecraft:oak_log[axis=y]');
            t.end();
        });
    })
);

test('getBlocks atomically replaces the selected list with ordered BlockInfoText values', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const list = {value: ['previous'], _monitorUpToDate: true};
        const util = {
            target: {
                lookupOrCreateList (id, name) {
                    t.equal(id, 'list-id');
                    t.equal(name, 'block list');
                    return list;
                }
            }
        };
        const result = blocks.getBlocks({
            X1: 1,
            Y1: 2,
            Z1: 3,
            X2: 1,
            Y2: 2,
            Z2: 4,
            LIST: {id: 'list-id', name: 'block list'}
        }, util);
        const request = socket.lastSent();
        t.equal(request.method, 'world.getBlocks');
        t.same(request.params, [1, 2, 3, 1, 2, 4]);
        t.same(list.value, ['previous'], 'destination is unchanged while the response is pending');
        socket.fireMessage({
            jsonrpc: '2.0',
            id: request.id,
            result: [
                {block_id: 'minecraft:stone', state: {}},
                {block_id: 'minecraft:oak_log', state: {axis: 'z'}}
            ]
        });
        return result.then(() => {
            t.same(list.value, ['minecraft:stone', 'minecraft:oak_log[axis=z]']);
            t.equal(list._monitorUpToDate, false);
            t.end();
        });
    })
);

test('getBlocks preserves the selected list when any returned block value is malformed', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const list = {value: ['last known good'], _monitorUpToDate: true};
        const util = {target: {lookupOrCreateList: () => list}};
        const result = blocks.getBlocks({
            X1: 0,
            Y1: 0,
            Z1: 0,
            X2: 0,
            Y2: 0,
            Z2: 1,
            LIST: {id: 'list-id', name: 'block list'}
        }, util);
        const request = socket.lastSent();
        socket.fireMessage({
            jsonrpc: '2.0',
            id: request.id,
            result: [
                {block_id: 'minecraft:stone', state: {}},
                {block_id: 'minecraft:oak_log'}
            ]
        });
        return result.then(() => {
            t.same(list.value, ['last known good']);
            t.equal(list._monitorUpToDate, true);
            t.end();
        });
    })
);

test('getSign makes one request and resolves to a SignInfoText usable by the line accessors', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.getSign({X: 1, Y: 2, Z: 3});
        const msg = socket.lastSent();
        t.equal(msg.method, 'world.getSign');
        const front = [
            {text: 'Hi', color: 'red', decorations: ['bold']},
            {text: '', color: 'black', decorations: []},
            {text: '', color: 'black', decorations: []},
            {text: '', color: 'black', decorations: []}
        ];
        const back = [
            {text: '', color: 'black', decorations: []},
            {text: '', color: 'black', decorations: []},
            {text: '', color: 'black', decorations: []},
            {text: '', color: 'black', decorations: []}
        ];
        socket.fireMessage({jsonrpc: '2.0', id: msg.id, result: {front, back, waxed: false}});
        return result.then(signInfo => {
            t.equal(blocks.signLineText({SIGN_INFO: signInfo, FACE: 'front', LINE: '0'}), 'Hi');
            t.equal(blocks.signLineColor({SIGN_INFO: signInfo, FACE: 'front', LINE: '0'}), 'red');
            t.ok(blocks.signLineHasDecoration({SIGN_INFO: signInfo, FACE: 'front', LINE: '0', DECORATION: 'bold'}));
            t.notOk(blocks.signIsWaxed({SIGN_INFO: signInfo}));
            t.end();
        });
    })
);

test('setSign replaces one face with plain-text lines and waits for a null result', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setSign({
            X: 1, Y: 2, Z: 3, FACE: 'front', LINE0: 'a', LINE1: 'b', LINE2: 'c', LINE3: 'd'
        });
        const msg = socket.lastSent();
        t.equal(msg.method, 'world.setSign');
        t.same(msg.params, [1, 2, 3, {front: ['a', 'b', 'c', 'd']}]);
        socket.fireMessage({jsonrpc: '2.0', id: msg.id, result: null});
        return result.then(() => t.end());
    })
);

test('updateSignLine sends the exact one-line PATCH shape', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.updateSignLine({X: 1, Y: 2, Z: 3, FACE: 'back', LINE: '2', TEXT: 'hi'});
        const msg = socket.lastSent();
        t.equal(msg.method, 'world.updateSignLine');
        t.same(msg.params, [1, 2, 3, 'back', 2, 'hi']);
        socket.fireMessage({jsonrpc: '2.0', id: msg.id, result: null});
        return result.then(() => t.end());
    })
);

test('a sign write error resolves the command block without rejecting the calling thread', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setSign({
            X: 1, Y: 2, Z: 3, FACE: 'front', LINE0: 'a', LINE1: '', LINE2: '', LINE3: ''
        });
        const msg = socket.lastSent();
        socket.fireMessage({
            jsonrpc: '2.0',
            id: msg.id,
            error: {code: -32000, message: 'sign is waxed', data: {reason: 'sign_waxed'}}
        });
        return result.then(() => t.end());
    })
);

test('getHeight returns an integer and uses the optional maxY as an inclusive third parameter', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.getHeightBelow({X: 7, Z: 9, MAX_Y: 20}, {});
        const request = socket.lastSent();
        t.equal(request.method, 'world.getHeight');
        t.same(request.params, [7, 9, 20]);
        socket.fireMessage({jsonrpc: '2.0', id: request.id, result: -1});
        return result.then(value => {
            t.equal(value, -1, 'negative relative heights remain valid values');
            t.end();
        });
    })
);

test('getHeight returns ErrorText and emits one actionable hint for height_not_found', t => {
    const runtime = newRuntime();
    return newConnectedBlocks(runtime).then(({blocks, socket}) => {
        const first = blocks.getHeight({X: 7, Z: 9}, {});
        let request = socket.lastSent();
        t.same(request.params, [7, 9]);
        socket.fireMessage({
            jsonrpc: '2.0',
            id: request.id,
            error: {code: -32000, message: 'not found', data: {reason: 'height_not_found'}}
        });
        return first.then(value => {
            t.equal(value, '⟦mcr-error:height_not_found⟧');
            const second = blocks.getHeight({X: 7, Z: 9}, {});
            request = socket.lastSent();
            socket.fireMessage({
                jsonrpc: '2.0',
                id: request.id,
                error: {code: -32000, message: 'not found', data: {reason: 'height_not_found'}}
            });
            return second;
        }).then(value => {
            t.equal(value, '⟦mcr-error:height_not_found⟧');
            t.equal(actionableErrors(runtime).filter(error => error.reason === 'height_not_found').length, 1);
            t.end();
        });
    });
});

test('one connection poller dispatches mixed b6 events with per-thread context and visible loss', async t => {
    const runtime = newEventRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const firstPoll = socket.lastSent();
    t.equal(firstPoll.method, 'events.poll');
    t.same(firstPoll.params, eventFixture.poll_requests.default,
        'Scratch omits options and delegates the default limit to the server');

    socket.fireMessage({jsonrpc: '2.0', id: firstPoll.id, result: eventFixture.poll_result});
    await waitFor(() => runtime.startedEventThreads.length === 3);
    t.equal(blocks._frameLog.filter(frame => frame.id === firstPoll.id).length, 2,
        'a poll that delivers events remains visible in WireScope');
    t.same(runtime.startedHats, [
        'mcremote_whenPickaxePoke',
        'mcremote_whenChatPosted',
        'mcremote_whenProjectileHit'
    ], 'mixed events preserve FIFO hat dispatch');
    const [clickThread, chatThread, projectileThread] = runtime.startedEventThreads;
    t.equal(blocks.eventValue({PROPERTY: 'dimension'}, {thread: clickThread}), 'minecraft:overworld');
    t.equal(blocks.eventValue({PROPERTY: 'block'}, {thread: clickThread}), 'minecraft:stone');
    t.equal(blocks.eventValue({PROPERTY: 'item'}, {thread: clickThread}), 'minecraft:diamond_pickaxe');
    t.equal(blocks.eventValue({PROPERTY: 'message'}, {thread: chatThread}), 'hello');
    t.equal(blocks.eventValue({PROPERTY: 'target_block'}, {thread: projectileThread}),
        'minecraft:oak_log[axis=z]');
    t.equal(blocks.eventValue({PROPERTY: 'message'}, {thread: Object.assign({}, chatThread, {updateMonitor: true})}),
        '', 'monitor evaluation cannot reuse a hat thread event');
    t.not(clickThread.extensionContext, chatThread.extensionContext, 'each thread owns a distinct context object');

    await waitFor(() => socket.lastSent().method === 'events.poll' && socket.lastSent().id !== firstPoll.id);
    const secondPoll = socket.lastSent();
    t.same(secondPoll.params, [3]);
    socket.fireMessage({
        jsonrpc: '2.0',
        id: secondPoll.id,
        result: {
            events: [],
            through_sequence: 4,
            latest_sequence: 4,
            filtered_out: 0,
            overflow_dropped_total: 0,
            capacity_dropped_total: 1,
            explicitly_discarded_total: 0
        }
    });
    await waitFor(() => blocks.eventStatus({PROPERTY: 'capacity'}) === 1);
    t.equal(blocks._frameLog.filter(frame => frame.id === secondPoll.id).length, 2,
        'an empty poll with changed loss counters remains visible in WireScope');
    t.equal(blocks.eventStatus({PROPERTY: 'cursor'}), 4);
    t.equal(blocks.eventStatus({PROPERTY: 'total_loss'}), 1);
    t.equal(actionableErrors(runtime).slice(-1)[0].reason, 'event_loss');

    socket.fireClose({code: 1000, reason: ''});
    t.equal(blocks.eventStatus({PROPERTY: 'cursor'}), 0, 'disconnect clears the epoch cursor');
    t.equal(clickThread.extensionContext, null, 'disconnect clears event context on active threads');
    const reconnected = blocks.connect();
    const nextSocket = FakeWebSocket.instances[1];
    nextSocket.fireOpen();
    nextSocket.fireMessage({
        jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash: null,
            world_constants: {y_sea: 63}
        }
    });
    await reconnected;
    t.same(nextSocket.lastSent().params, [0], 'the new connection epoch starts from cursor zero');
    t.end();
});

test('the connect block resumes failed event reception from the existing cursor', async t => {
    const runtime = newEventRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const firstPoll = socket.lastSent();
    socket.fireMessage({jsonrpc: '2.0', id: firstPoll.id, result: eventFixture.poll_result});
    await waitFor(() => socket.lastSent().id !== firstPoll.id);
    const failedPoll = socket.lastSent();
    socket.fireMessage({jsonrpc: '2.0', id: failedPoll.id, result: {}});
    await waitFor(() => actionableErrors(runtime).length > 0);
    t.match(actionableErrors(runtime).at(-1), {method: 'events.poll', reason: 'invalid_event_response'});
    t.equal(blocks._connectionStatus, 'connected');

    await blocks.connect();
    t.equal(FakeWebSocket.instances.length, 1);
    t.equal(socket.lastSent().method, 'events.poll');
    t.same(socket.lastSent().params, [3]);
    t.equal(latestObservation(runtime).lastError, null);
    socket.fireClose({code: 1000});
});

test('build context updates only from a valid setter result and guards event dispatch', async t => {
    const runtime = newEventRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const oldContext = blocks._buildContext;
    const malformed = blocks.setDimension({DIMENSION: 'myworld:world'});
    const malformedRequest = socket.lastSent();
    socket.fireMessage({jsonrpc: '2.0',
        id: malformedRequest.id,
        result: {
            dimension: 'myworld:world'
        }});
    await t.rejects(malformed, {reason: 'invalid_params'});
    t.equal(blocks._buildContext, oldContext, 'malformed success does not change the context');

    const changed = blocks.setDimension({DIMENSION: 'myworld:world'});
    const changedRequest = socket.lastSent();
    socket.fireMessage({jsonrpc: '2.0', id: changedRequest.id, result: dimensionFixture.custom_build_context});
    await changed;
    t.same(blocks._buildContext, dimensionFixture.custom_build_context);

    blocks._dispatchEvent(eventFixture.poll_result.events[0]);
    t.equal(runtime.startedEventThreads.length, 0, 'an event captured under the old context is ignored');
    blocks._dispatchEvent(Object.assign({}, eventFixture.poll_result.events[0], dimensionFixture.custom_build_context));
    t.equal(runtime.startedEventThreads.length, 1, 'the matching dimension and origin start the hat');
});

test('unknown-only events advance the poller cursor and a later known event still starts its hat', async t => {
    const runtime = newEventRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    blocks._delay = () => Promise.resolve();
    const poll = socket.lastSent();
    const unknownOnly = eventCompatibilityFixture.event_batches.cases.find(item => item.id === 'B9-E02');
    socket.fireMessage({jsonrpc: '2.0', id: poll.id, result: unknownOnly.result});
    await waitFor(() => socket.lastSent().id !== poll.id);
    const nextPoll = socket.lastSent();
    t.same(nextPoll.params, [1], 'cursor advances past the unknown event');
    t.equal(runtime.startedEventThreads.length, 0, 'unknown events do not start hats');
    t.equal(blocks.eventStatus({PROPERTY: 'cursor'}), 1);
    socket.fireMessage({
        jsonrpc: '2.0',
        id: nextPoll.id,
        result: Object.assign({}, unknownOnly.result, {
            events: [eventFixture.poll_result.events[1]],
            through_sequence: 2,
            latest_sequence: 2
        })
    });
    await waitFor(() => runtime.startedEventThreads.length === 1);
    t.same(runtime.startedHats, ['mcremote_whenChatPosted']);
    t.end();
});

test('a malformed event result stops only the poller without advancing its cursor', async t => {
    const runtime = newEventRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const poll = socket.lastSent();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: poll.id,
        result: Object.assign({}, eventFixture.poll_result, {unknown: true})
    });
    await waitFor(() => actionableErrors(runtime).some(error => error.reason === 'invalid_event_response'));
    t.equal(blocks.eventStatus({PROPERTY: 'cursor'}), 0);
    const command = blocks.getHeight({X: 1, Z: 2}, {});
    const request = socket.lastSent();
    t.equal(request.method, 'world.getHeight', 'Minecraft control remains usable');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: 10});
    t.equal(await command, 10);
    t.end();
});

test('spawnEntity writes its epoch handle or ErrorText to the selected scalar variable', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const variable = {value: 'previous', isCloud: false};
        const util = {target: {lookupOrCreateVariable: () => variable}};
        const args = {
            ENTITY: 'minecraft:allay',
            X: 1.25,
            Y: 2.5,
            Z: 3.75,
            VARIABLE: {id: 'variable-id', name: 'spawned entity'}
        };
        const success = blocks.spawnEntity(args, util);
        let request = socket.lastSent();
        t.equal(request.method, 'world.spawnEntity');
        t.same(request.params, spawnFixture.spawn_entity.params);
        t.equal(variable.value, 'previous', 'output changes only after the response');
        // protocol 23 handles use the mcr_eh_ prefix; spawnFixture.spawn_entity.result is the
        // protocol-22-labeled mceh_ example and is reused here only for params, not the result.
        socket.fireMessage({jsonrpc: '2.0', id: request.id, result: 'mcr_eh_example'});
        return success.then(() => {
            t.equal(variable.value, 'mcr_eh_example');
            const failure = blocks.spawnEntity(args, util);
            request = socket.lastSent();
            socket.fireMessage({
                jsonrpc: '2.0',
                id: request.id,
                error: {code: -32000, message: 'capacity', data: {reason: 'entity_capacity_exhausted'}}
            });
            return failure;
        }).then(() => {
            t.equal(variable.value, '⟦mcr-error:entity_capacity_exhausted⟧');
            t.end();
        });
    })
);

test('spawnEntity treats a protocol-22 mceh_ handle from the server as a remote_error', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const variable = {value: 'previous', isCloud: false};
        const util = {target: {lookupOrCreateVariable: () => variable}};
        const result = blocks.spawnEntity({
            ENTITY: 'minecraft:allay',
            X: 1.25,
            Y: 2.5,
            Z: 3.75,
            VARIABLE: {id: 'variable-id', name: 'spawned entity'}
        }, util);
        const request = socket.lastSent();
        socket.fireMessage({jsonrpc: '2.0', id: request.id, result: 'mceh_legacy'});
        return result.then(() => {
            t.equal(variable.value, '⟦mcr-error:remote_error⟧');
            t.end();
        });
    })
);

test('spawnParticle sends coordinate-first params and preserves optional force', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const particleCases = directionLightningFixture.particle_builder_regression.cases;
        const defaultForceCase = particleCases.find(item => item.id === 'B7-P01');
        const explicitFalseCase = particleCases.find(item => item.id === 'B7-P02');
        const baseArgs = {
            X: 1.25,
            Y: 2.5,
            Z: 3.75,
            OFFSET_X: 0,
            OFFSET_Y: 0.5,
            OFFSET_Z: 0,
            PARTICLE: 'minecraft:flame',
            SPEED: 0.1,
            COUNT: 4
        };
        const omitted = blocks.spawnParticle(baseArgs);
        let request = socket.lastSent();
        t.equal(request.method, directionLightningFixture.particle_builder_regression.method);
        t.same(request.params, defaultForceCase.params);
        socket.fireMessage({
            jsonrpc: '2.0',
            id: request.id,
            result: defaultForceCase.result
        });
        return omitted.then(() => {
            const explicit = blocks.spawnParticle(Object.assign({}, baseArgs, {FORCE: 'false'}));
            request = socket.lastSent();
            t.same(request.params, explicitFalseCase.params);
            socket.fireMessage({
                jsonrpc: '2.0',
                id: request.id,
                result: explicitFalseCase.result
            });
            return explicit;
        }).then(() => t.end());
    })
);

test('getBlock returns allowlisted ErrorText for a JSON-RPC error', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.getBlock({X: 0, Y: 0, Z: 0});
        socket.fireMessage({jsonrpc: '2.0',
            id: 2,
            error: {
                code: -32602,
                message: 'invalid params',
                data: {reason: 'unknown_block', block_id: 'minecraft:nope'}
            }});
        return result.then(value => {
            t.equal(value, '⟦mcr-error:unknown_block⟧');
            t.end();
        });
    })
);

test('B8 particle data error keeps its stable reason in ErrorText', t => {
    t.equal(
        remoteErrorText({reason: 'particle_data_unsupported'}),
        '⟦mcr-error:particle_data_unsupported⟧'
    );
    t.end();
});

test('getBlock folds unknown remote reasons without reflecting server messages', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.getBlock({X: 0, Y: 0, Z: 0});
        socket.fireMessage({jsonrpc: '2.0',
            id: 2,
            error: {
                code: -32000,
                message: 'secret server detail',
                data: {reason: 'future_reason'}
            }});
        return result.then(value => {
            t.equal(value, '⟦mcr-error:remote_error⟧');
            t.equal(value.indexOf('secret'), -1);
            t.end();
        });
    })
);

test('block information accessors are pure and never send another request', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const before = socket.sent.length;
        const info = 'minecraft:repeater[delay=3,facing=east,locked=false,powered=true]';
        t.equal(blocks.blockInfoId({BLOCK_INFO: info}), 'minecraft:repeater');
        t.equal(blocks.blockInfoState({BLOCK_INFO: info}), 'delay=3,facing=east,locked=false,powered=true');
        t.equal(blocks.blockInfoStateProperty({BLOCK_INFO: info, PROPERTY: 'facing'}), 'east');
        t.equal(blocks.blockInfoHasStateProperty({BLOCK_INFO: info, PROPERTY: 'powered'}), true);
        const shortInfo = 'repeater[delay=3,facing=east,locked=false,powered=true]';
        t.equal(blocks.blockInfoId({BLOCK_INFO: shortInfo}), 'minecraft:repeater');
        t.equal(blocks.blockInfoState({BLOCK_INFO: shortInfo}), 'delay=3,facing=east,locked=false,powered=true');
        t.equal(blocks.blockInfoStateProperty({BLOCK_INFO: shortInfo, PROPERTY: 'facing'}), 'east');
        t.equal(blocks.blockInfoHasStateProperty({BLOCK_INFO: shortInfo, PROPERTY: 'powered'}), true);
        t.equal(blocks.isMcRemoteError({VALUE: info}), false);
        t.equal(blocks.isMcRemoteError({VALUE: '⟦mcr-error:unknown_block⟧'}), true);
        t.equal(socket.sent.length, before);
        t.end();
    })
);

test('getBlock coalesces monitor requests but explicit calls always fetch', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const monitor = {thread: {updateMonitor: true}};
        const first = blocks.getBlock({X: 1, Y: 2, Z: 3}, monitor);
        const second = blocks.getBlock({X: 1, Y: 2, Z: 3}, monitor);
        t.equal(socket.sent.length, 2, 'hello plus one coalesced getBlock request');
        socket.fireMessage({
            jsonrpc: '2.0',
            id: 2,
            result: {block_id: 'minecraft:stone', state: {}}
        });
        return Promise.all([first, second]).then(values => {
            t.same(values, ['minecraft:stone', 'minecraft:stone']);
            const explicit = blocks.getBlock({X: 1, Y: 2, Z: 3}, {thread: {updateMonitor: false}});
            t.equal(socket.sent.length, 3, 'explicit call bypasses the monitor cache');
            socket.fireMessage({
                jsonrpc: '2.0',
                id: 3,
                result: {block_id: 'minecraft:gold_block', state: {}}
            });
            return explicit.then(value => {
                t.equal(value, 'minecraft:gold_block');
                t.end();
            });
        });
    })
);

test('disconnect clears block information monitor cache and pending requests', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const monitor = {thread: {updateMonitor: true}};
        const result = blocks.getBlock({X: 1, Y: 2, Z: 3}, monitor);
        t.equal(blocks._blockInfoMonitorPending.size, 1);
        socket.fireMessage({
            jsonrpc: '2.0',
            id: 2,
            result: {block_id: 'minecraft:stone', state: {}}
        });
        return result.then(() => {
            t.equal(blocks._blockInfoMonitorCache.size, 1);
            socket.fireClose();
            t.equal(blocks._blockInfoMonitorCache.size, 0);
            t.equal(blocks._blockInfoMonitorPending.size, 0);
            t.end();
        });
    })
);

test('an in-flight monitor response cannot repopulate cache after disconnect', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.getBlock({X: 1, Y: 2, Z: 3}, {thread: {updateMonitor: true}});
        t.equal(blocks._blockInfoMonitorPending.size, 1);
        socket.fireClose();
        return result.then(value => {
            t.equal(value, '⟦mcr-error:remote_error⟧');
            t.equal(blocks._blockInfoMonitorCache.size, 0);
            t.equal(blocks._blockInfoMonitorPending.size, 0);
            t.end();
        });
    })
);

test('malformed StateText is not sent and emits an actionable local reason', t =>
    newConnectedBlocks(newRuntime()).then(({blocks, socket}) => {
        blocks._catalogState = {status: 'current', catalog: catalogBody};
        const before = socket.sent.length;
        return blocks.setBlock({X: 0, Y: 0, Z: 0, BLOCK: 'oak_log', STATE: 'axis=z,'}).then(() => {
            t.equal(socket.sent.length, before);
            t.equal(latestObservation(blocks.runtime).lastOperationError.reason, 'invalid_block_state');
            t.end();
        });
    })
);

test('playerAttribute reports dimension and position from player.getPos', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.playerAttribute({PROPERTY: 'x'});
        const msg = socket.lastSent();
        t.equal(msg.method, 'player.getPos');
        t.same(msg.params, []);
        socket.fireMessage({jsonrpc: '2.0',
            id: msg.id,
            result: {
                dimension: 'minecraft:overworld', pos: [5, 6, 7]
            }});
        return result.then(value => {
            t.equal(value, 5);
            t.end();
        });
    })
);

test('playerAttribute resolves the canonical dimension property', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.playerAttribute({PROPERTY: 'dimension'});
        const msg = socket.lastSent();
        socket.fireMessage({jsonrpc: '2.0',
            id: msg.id,
            result: {
                dimension: 'minecraft:the_nether', pos: [0, 64, 0]
            }});
        return result.then(value => {
            t.equal(value, 'minecraft:the_nether');
            t.end();
        });
    })
);

test('playerAttribute rejects a non-canonical dimension result', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.playerAttribute({PROPERTY: 'dimension'});
        const msg = socket.lastSent();
        socket.fireMessage({jsonrpc: '2.0',
            id: msg.id,
            result: {
                dimension: 'overworld', pos: [0, 64, 0]
            }});
        return result.then(value => {
            t.equal(value, '');
            t.end();
        });
    })
);

test('playerAttribute reports yaw and pitch from player.getPose', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const yaw = blocks.playerAttribute({PROPERTY: 'yaw'});
        const yawMessage = socket.lastSent();
        t.equal(yawMessage.method, 'player.getPose');
        t.same(yawMessage.params, []);
        socket.fireMessage({
            jsonrpc: '2.0',
            id: yawMessage.id,
            result: {dimension: 'minecraft:overworld', pos: [5, 6, 7], yaw: 135, pitch: -20}
        });
        return yaw.then(yawValue => {
            t.equal(yawValue, 135);
            const pitch = blocks.playerAttribute({PROPERTY: 'pitch'});
            const pitchMessage = socket.lastSent();
            t.equal(pitchMessage.method, 'player.getPose');
            socket.fireMessage({
                jsonrpc: '2.0',
                id: pitchMessage.id,
                result: {dimension: 'minecraft:overworld', pos: [5, 6, 7], yaw: 135, pitch: -20}
            });
            return pitch.then(pitchValue => {
                t.equal(pitchValue, -20);
                t.end();
            });
        });
    })
);

test('playerAttribute swallows a JSON-RPC error into empty string', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.playerAttribute({PROPERTY: 'y'});
        const msg = socket.lastSent();
        socket.fireMessage({jsonrpc: '2.0',
            id: msg.id,
            error: {code: -32000, message: 'player offline', data: {reason: 'player_offline'}}});
        return result.then(value => {
            t.equal(value, '');
            t.end();
        });
    })
);

test('playerAttribute throttles monitor-driven polls to one bridge request', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const monitorUtil = {thread: {updateMonitor: true}};
        const first = blocks.playerAttribute({PROPERTY: 'x'}, monitorUtil);
        const requestMsg = socket.lastSent();
        socket.fireMessage({jsonrpc: '2.0',
            id: requestMsg.id,
            result: {
                dimension: 'minecraft:overworld', pos: [5, 6, 7]
            }});
        return first.then(value => {
            t.equal(value, 5);
            const sentBefore = socket.sent.length;
            const second = blocks.playerAttribute({PROPERTY: 'y'}, monitorUtil);
            t.equal(socket.sent.length, sentBefore, 'cached result reused, no new bridge request sent');
            return second.then(secondValue => {
                t.equal(secondValue, 6, 'cached pos still answers a different property');
                t.end();
            });
        });
    })
);

test('playerAttribute throttles monitor-driven pose polls separately from position polls', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const monitorUtil = {thread: {updateMonitor: true}};
        const first = blocks.playerAttribute({PROPERTY: 'yaw'}, monitorUtil);
        const requestMsg = socket.lastSent();
        t.equal(requestMsg.method, 'player.getPose');
        socket.fireMessage({
            jsonrpc: '2.0',
            id: requestMsg.id,
            result: {dimension: 'minecraft:overworld', pos: [5, 6, 7], yaw: 90, pitch: 15}
        });
        return first.then(value => {
            t.equal(value, 90);
            const sentBefore = socket.sent.length;
            const second = blocks.playerAttribute({PROPERTY: 'pitch'}, monitorUtil);
            t.equal(socket.sent.length, sentBefore, 'cached pose reused, no new bridge request sent');
            return second.then(secondValue => {
                t.equal(secondValue, 15);
                const position = blocks.playerAttribute({PROPERTY: 'x'}, monitorUtil);
                const positionMessage = socket.lastSent();
                t.equal(positionMessage.method, 'player.getPos', 'position retains the existing wire method');
                socket.fireMessage({
                    jsonrpc: '2.0',
                    id: positionMessage.id,
                    result: {dimension: 'minecraft:overworld', pos: [8, 9, 10]}
                });
                return position.then(positionValue => {
                    t.equal(positionValue, 8);
                    t.end();
                });
            });
        });
    })
);

test('playerAttribute does not throttle explicit (non-monitor) calls', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const first = blocks.playerAttribute({PROPERTY: 'dimension'});
        const firstMsg = socket.lastSent();
        socket.fireMessage({jsonrpc: '2.0',
            id: firstMsg.id,
            result: {
                dimension: 'minecraft:overworld', pos: [0, 0, 0]
            }});
        return first.then(() => {
            const second = blocks.playerAttribute({PROPERTY: 'dimension'});
            const secondMsg = socket.lastSent();
            t.not(secondMsg.id, firstMsg.id, 'a second explicit call sends its own request');
            socket.fireMessage({jsonrpc: '2.0',
                id: secondMsg.id,
                result: {
                    dimension: 'minecraft:the_nether', pos: [0, 0, 0]
                }});
            return second.then(value => {
                t.equal(value, 'minecraft:the_nether');
                t.end();
            });
        });
    })
);

test('direction reporters use exact methods and accept only finite triples', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    const playerCase = directionLightningFixture.direction.method_cases.find(item => item.id === 'B7-D30');
    let result = blocks.playerDirection({AXIS: 'z'});
    let request = socket.lastSent();
    t.equal(request.method, playerCase.method);
    t.same(request.params, playerCase.params);
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: playerCase.result});
    t.equal(await result, playerCase.result[2]);

    const entityCase = directionLightningFixture.direction.method_cases.find(item => item.id === 'B7-D35');
    result = blocks.entityDirection({HANDLE: entityCase.params[0], AXIS: 'x'});
    request = socket.lastSent();
    t.equal(request.method, entityCase.method);
    t.same(request.params, entityCase.params, 'opaque handle is sent unchanged');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: entityCase.result});
    t.equal(await result, entityCase.result[0]);

    for (const invalid of [[1, 2], [1, 2, 3, 4], [1, '2', 3], [1, NaN, 3], [1, Infinity, 3]]) {
        result = blocks.playerDirection({AXIS: 'x'});
        request = socket.lastSent();
        socket.fireMessage({jsonrpc: '2.0', id: request.id, result: invalid});
        t.equal(await result, '⟦mcr-error:remote_error⟧', `${JSON.stringify(invalid)} is rejected`);
    }
    t.end();
});

test('setDirection preserves inputs and validates the post-read direction', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const playerCase = directionLightningFixture.direction.method_cases.find(item => item.id === 'B7-D31');
    const roundingCase = directionLightningFixture.direction.valid_vectors.find(item => item.id === 'B7-D14');
    const exactInput = roundingCase.post_read;
    let completion = blocks.setPlayerDirection({X: exactInput[0], Y: exactInput[1], Z: exactInput[2]});
    let request = socket.lastSent();
    t.equal(request.method, playerCase.method);
    t.same(request.params, exactInput, 'Scratch does not normalize, round, or replace zero components');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: roundingCase.result});
    await completion;
    t.equal(actionableErrors(runtime).length, 0);

    const entityCase = directionLightningFixture.direction.method_cases.find(item => item.id === 'B7-D36');
    completion = blocks.setEntityDirection({
        HANDLE: entityCase.params[0],
        X: entityCase.params[1],
        Y: entityCase.params[2],
        Z: entityCase.params[3]
    });
    request = socket.lastSent();
    t.equal(request.method, entityCase.method);
    t.same(request.params, entityCase.params, 'entity handle remains opaque');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: [1, 0, 0]});
    await completion;

    completion = blocks.setPlayerDirection({X: 1, Y: 2, Z: 3});
    request = socket.lastSent();
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: null});
    await completion;
    t.equal(actionableErrors(runtime).slice(-1)[0].reason, 'invalid_response',
        'malformed post-read result uses the actionable error path');
    t.end();
});

test('direction errors remain observable and a zero vector reaches the server', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const zeroCase = directionLightningFixture.direction.invalid_vectors.find(item => item.id === 'B7-D20');
    let completion = blocks.setPlayerDirection({X: 0, Y: 0, Z: 0});
    let request = socket.lastSent();
    t.same(request.params, zeroCase.params);
    socket.fireMessage({
        jsonrpc: '2.0',
        id: request.id,
        error: {code: -32602, message: zeroCase.reason, data: {reason: zeroCase.reason}}
    });
    await completion;
    t.equal(actionableErrors(runtime).slice(-1)[0].reason, zeroCase.reason);

    const handleReasons = [
        directionLightningFixture.handles.terminal_transitions[0].first_reason,
        directionLightningFixture.handles.terminal_transitions[1].first_reason,
        directionLightningFixture.handles.unresolved_strings[0].reason
    ];
    for (const reason of handleReasons) {
        const value = blocks.entityDirection({HANDLE: 'mcr_eh_fixture-current', AXIS: 'y'});
        request = socket.lastSent();
        socket.fireMessage({
            jsonrpc: '2.0',
            id: request.id,
            error: {code: -32000, message: reason, data: {reason}}});
        t.equal(await value, `⟦mcr-error:${reason}⟧`);
    }
    t.end();
});

test('full lightning is an id-bearing request with null success and actionable failures', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const lightningCase = directionLightningFixture.lightning.wire_cases.find(item => item.id === 'B7-L01');
    let completion = blocks.strikeLightning({
        X: lightningCase.params[0],
        Y: lightningCase.params[1],
        Z: lightningCase.params[2]
    });
    let request = socket.lastSent();
    t.equal(request.method, lightningCase.method);
    t.same(request.params, lightningCase.params);
    t.type(request.id, 'number', 'lightning is not notification-only');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: lightningCase.result});
    await completion;

    const failureCases = [
        directionLightningFixture.session_admission.admission_matrix.find(item => item.id === 'B7-A10'),
        directionLightningFixture.lightning.rate_cases.find(item => item.id === 'B7-L21'),
        directionLightningFixture.lightning.work_cases.find(item => item.id === 'B7-L32'),
        directionLightningFixture.lightning.paper_cases.find(item => item.id === 'B7-L52'),
        directionLightningFixture.lightning.paper_cases.find(item => item.id === 'B7-L55')
    ];
    for (const failureCase of failureCases) {
        const {reason} = failureCase;
        completion = blocks.strikeLightning({X: 1, Y: 2, Z: 3});
        request = socket.lastSent();
        socket.fireMessage({
            jsonrpc: '2.0',
            id: request.id,
            error: {code: -32000, message: reason, data: {reason}}});
        await completion;
        t.ok(actionableErrors(runtime).some(error => error.reason === reason), `${failureCase.id} is actionable`);
    }
    t.end();
});

test('server backpressure leaves lightning connected and allows a later explicit retry', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    const first = blocks.strikeLightning({X: 1, Y: 2, Z: 3});
    const request = socket.lastSent();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: request.id,
        error: {code: -32000, message: 'backpressure', data: {reason: 'backpressure'}}
    });
    await first;
    t.equal(socket.readyState, FakeWebSocket.OPEN);
    t.match(actionableErrors(runtime).slice(-1)[0], {reason: 'backpressure', origin: 'server'});
    t.notOk(blocks._buildDeliveryNoticeShown, 'server rejection is not a stopped outbound transport');

    const second = blocks.strikeLightning({X: 1, Y: 2, Z: 3});
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: null});
    await second;
    t.equal(socket.readyState, FakeWebSocket.OPEN);
    t.end();
});

test('setPlayerPos is an acknowledged request with an explicit dimension', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setPlayerPos({DIMENSION: 'the_nether', X: 10, Y: 20, Z: 30});
        const msg = socket.lastSent();
        t.equal(msg.method, 'player.setPos');
        t.same(msg.params, ['the_nether', 10, 20, 30]);
        socket.fireMessage({jsonrpc: '2.0',
            id: msg.id,
            result: {
                dimension: 'minecraft:the_nether', pos: [10, 20, 30]
            }});
        return result.then(() => t.end());
    })
);

test('setPlayerPose sends dimension, position, yaw and pitch in one acknowledged request', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setPlayerPose({
            DIMENSION: 'the_nether',
            X: 10,
            Y: 20,
            Z: 30,
            YAW: 135,
            PITCH: -20
        });
        const msg = socket.lastSent();
        t.equal(msg.method, 'player.setPose');
        t.same(msg.params, ['the_nether', 10, 20, 30, 135, -20]);
        socket.fireMessage({
            jsonrpc: '2.0',
            id: msg.id,
            result: {dimension: 'minecraft:the_nether', pos: [10, 20, 30], yaw: 135, pitch: -20}
        });
        return result.then(() => t.end());
    })
);

test('setPlayerXYZ fetches the current dimension before teleporting', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const result = blocks.setPlayerXYZ({X: 10, Y: 20, Z: 30});
        const getPosMsg = socket.lastSent();
        t.equal(getPosMsg.method, 'player.getPos');
        t.same(getPosMsg.params, []);
        socket.fireMessage({jsonrpc: '2.0',
            id: getPosMsg.id,
            result: {
                dimension: 'minecraft:the_nether', pos: [1, 2, 3]
            }});
        return nextTurn().then(() => {
            const setPosMsg = socket.lastSent();
            t.equal(setPosMsg.method, 'player.setPos');
            t.same(setPosMsg.params, ['minecraft:the_nether', 10, 20, 30]);
            socket.fireMessage({jsonrpc: '2.0',
                id: setPosMsg.id,
                result: {
                    dimension: 'minecraft:the_nether', pos: [10, 20, 30]
                }});
            return result.then(() => t.end());
        });
    })
);

test('a closed socket rejects pending requests instead of hanging', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        const pending = blocks._request('world.getBlock', [0, 0, 0]);
        socket.fireClose();
        return pending.then(
            () => t.fail('should have rejected'),
            err => {
                t.match(err.message, /closed/);
                t.end();
            }
        );
    })
);

test('socket error settles every pending request locally without a server code or reason', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    const requests = [blocks._request('world.getBlock', [0, 0, 0]), blocks._request('world.getBlock', [1, 0, 0])];
    socket._emit('error');
    t.equal(blocks._pending.size, 0, 'all response waits are cleared on error');
    if (blocks._pending.size) socket.fireClose();
    const results = await Promise.allSettled(requests);
    for (const result of results) {
        t.equal(result.status, 'rejected');
        t.equal(result.reason.origin, 'client');
        t.equal(result.reason.completionUnknown, true);
        t.equal(result.reason.code, undefined);
        t.equal(result.reason.reason, undefined);
    }
    t.equal(blocks._pending.size, 0);
    t.equal(socket.sent.length, 3, 'no automatic resend');
});

test('socket error settles pending requests without waiting for a close event', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    const request = blocks._request('world.getBlock', [0, 0, 0]);
    socket._emit('error');
    t.equal(blocks._pending.size, 0, 'error handler clears the response wait');
    if (blocks._pending.size) socket.fireClose();
    const result = await Promise.allSettled([request]);
    t.equal(result[0].status, 'rejected');
    t.equal(result[0].reason.origin, 'client');
    t.equal(result[0].reason.completionUnknown, true);
    t.equal(result[0].reason.code, undefined);
    t.equal(result[0].reason.reason, undefined);
});

test('socket error preserves the connection failure instead of replacing it with a close failure', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const blocks = new McRemote({});
    const connection = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket._emit('error');
    await connection.then(() => t.fail('connection should reject'), error => {
        t.equal(error.message, 'bridge connection error');
        t.equal(error.completionUnknown, undefined, 'connection failure is separate from pending requests');
    });
});

test('client protocol mismatch closes the socket while retaining the existing error observation', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const connection = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0', id: 1, result: {protocol: '23.3.0'}});
    await t.rejects(connection, {reason: 'protocol_mismatch'});
    t.equal(socket.readyState, 3, 'incompatible connection is closed');
    t.equal(blocks._socket, null);
    t.equal(socket.sent.length, 1, 'no request after hello');
    t.equal(latestObservation(runtime).status, 'error');
    t.equal(latestObservation(runtime).lastError.reason, 'protocol_mismatch');
});

test('a closed socket emits a closed McRemote observation', t => {
    const runtime = newRuntime();
    return newConnectedBlocks(runtime).then(({socket}) => {
        socket.fireClose({code: 1011, reason: 'sandbox_unreachable'});
        const closed = latestObservation(runtime);
        t.equal(closed.status, 'closed');
        t.equal(closed.displayAlias, '');
        t.match(closed.lastError.message, /closed/);
        t.equal(closed.lastError.code, 1011);
        t.equal(closed.lastError.reason, 'sandbox_unreachable');
        t.end();
    });
});

test('replies for unknown ids are dropped', t =>
    newConnectedBlocks().then(({blocks, socket}) => {
        // Should not throw when no pending entry matches.
        socket.fireMessage({jsonrpc: '2.0', id: 999, result: 'ignored'});
        t.equal(blocks._pending.size, 0);
        t.end();
    })
);

test('hello uses a validated hash-matched catalog cache without a network request', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    blocks._catalogCache = {
        get: hash => Promise.resolve({catalog: catalogResult, fetchedAt: 1234, hash}),
        set: () => Promise.resolve(true)
    };
    const catalogReady = nextCatalogStatus(runtime, 'current');

    const connected = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash,
            world_constants: {y_sea: 63}
        }
    });

    await connected;
    await catalogReady;
    t.equal(socket.sent.length, 1, 'catalog.get is skipped on a valid cache hit');
    t.equal(latestCatalog(runtime).source, 'cache');
    t.equal(latestCatalog(runtime).fetchedAt, 1234);
    t.same(latestCatalog(runtime).catalog, catalogResult);
});

test('catalog cache miss fetches after hello without delaying connection', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const writes = [];
    const blocks = new McRemote(runtime);
    blocks._catalogCache = {
        get: () => Promise.resolve(null),
        set: (hash, record) => {
            writes.push({hash, record});
            return Promise.resolve(true);
        }
    };

    const connected = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash,
            world_constants: {y_sea: 63}
        }
    });

    await connected;
    t.equal(latestCatalog(runtime).status, 'not_acquired', 'connect resolves before catalog response');
    await waitFor(() => socket.sent.some(payload => JSON.parse(payload).method === 'catalog.get'));
    const request = socket.sent.map(payload => JSON.parse(payload))
        .find(message => message.method === 'catalog.get');
    t.same(request.params, []);
    const catalogReady = nextCatalogStatus(runtime, 'current');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: catalogResult});

    await catalogReady;
    t.equal(latestCatalog(runtime).source, 'network');
    t.equal(writes.length, 1);
    t.equal(writes[0].hash, catalogHash);
    t.same(writes[0].record.catalog, catalogResult);
});

test('invalid catalog is unavailable but leaves the connection usable', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    blocks._catalogCache = {
        get: () => Promise.resolve(null),
        set: () => Promise.resolve(true)
    };

    const connected = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash,
            world_constants: {y_sea: 63}
        }
    });
    await connected;
    await waitFor(() => socket.sent.some(payload => JSON.parse(payload).method === 'catalog.get'));
    const request = socket.sent.map(payload => JSON.parse(payload))
        .find(message => message.method === 'catalog.get');
    const changedCatalog = Object.assign({}, catalogResult, {
        particle: {'minecraft:campfire_cosy_smoke': {}}
    });
    const catalogUnavailable = nextCatalogStatus(runtime, 'unavailable');
    socket.fireMessage({jsonrpc: '2.0', id: request.id, result: changedCatalog});

    await catalogUnavailable;
    t.equal(latestObservation(runtime).status, 'connected');
    t.equal(blocks._socket, socket);
});

test('disconnect hides catalog data and ignores an in-flight acquisition', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    blocks._catalogCache = {
        get: () => Promise.resolve(null),
        set: () => Promise.resolve(true)
    };

    const connected = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash,
            world_constants: {y_sea: 63}
        }
    });
    await connected;
    await waitFor(() => socket.sent.some(payload => JSON.parse(payload).method === 'catalog.get'));
    socket.fireClose({code: 1006, reason: 'network_lost'});

    await nextTurn();
    t.equal(latestCatalog(runtime).status, 'not_acquired');
    t.equal(latestCatalog(runtime).catalog, null);
});

const RealRuntime = require('../../src/engine/runtime');

const enabledConfig = {
    bridgeUrl: 'wss://bridge.example.test',
    defaultSandbox: DEFAULT_SANDBOX_ROUTE,
    connectionEnabled: true,
    releaseIdentity: 'test-build'
};

const disabledRuntime = () => Object.assign(newRuntime(), {
    getMcRemoteRuntimeConfig: () => Object.assign({}, enabledConfig, {connectionEnabled: false})
});

test('disableMcRemoteConnection turns the connection off for the life of the runtime', t => {
    const runtime = new RealRuntime();
    t.equal(runtime.getMcRemoteRuntimeConfig().connectionEnabled, true);
    runtime.disableMcRemoteConnection();
    t.equal(runtime.getMcRemoteRuntimeConfig().connectionEnabled, false);
    t.end();
});

test('runtime config cannot re-enable a connection disabled at build time', t => {
    const runtime = new RealRuntime();
    runtime.disableMcRemoteConnection();
    runtime.setMcRemoteRuntimeConfig(enabledConfig);
    t.equal(runtime.getMcRemoteRuntimeConfig().connectionEnabled, false);
    t.end();
});

test('connect on a disabled deployment opens no socket and reads no token', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    global.localStorage.setItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE), 'stored-token');
    const blocks = new McRemote(disabledRuntime());
    return blocks.connect().then(
        () => t.fail('connect should reject on a disabled deployment'),
        error => {
            t.equal(FakeWebSocket.instances.length, 0);
            t.equal(error.reason, 'connection_disabled');
            t.equal(global.localStorage.getItem(sessionTokenKey(DEFAULT_SANDBOX_ROUTE)), 'stored-token');
            t.end();
        }
    );
});

test('a disabled deployment is reported as disabled rather than as not connected', t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = disabledRuntime();
    const blocks = new McRemote(runtime);
    return blocks._request('chat.post', ['hi']).then(
        () => t.fail('request should reject on a disabled deployment'),
        error => {
            t.equal(error.reason, 'connection_disabled');
            t.notMatch(error.message, /not connected to bridge/);
            t.end();
        }
    );
});

test('a disabled deployment emits showcase guidance instead of a connect prompt', async t => {
    const runtime = disabledRuntime();
    const blocks = new McRemote(runtime);

    await blocks.postToChat({MSG: 'hi'});
    await blocks.postToChat({MSG: 'again'});

    t.equal(actionableErrors(runtime).length, 1);
    t.equal(actionableErrors(runtime)[0].reason, 'connection_disabled');
});

test('a disabled deployment still shows every block', t => {
    const enabled = new McRemote(newRuntime()).getInfo();
    const disabled = new McRemote(disabledRuntime()).getInfo();
    t.same(disabled.blocks.map(block => block.opcode), enabled.blocks.map(block => block.opcode));
    t.end();
});

test('B8 nearby list stores complete snapshots atomically and clears on an empty result', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    const example = entityParticleFixture.nearby.cases.find(item => item.id === 'B8-N02');
    const list = {value: ['previous'], _monitorUpToDate: true};
    const args = {X: 0, Y: 0, Z: 0, RADIUS: 5, MAX_ENTITIES: 2, LIST: {id: 'entities', name: 'entities'}};
    const util = {target: {lookupOrCreateList: () => list}};
    let completion = blocks.getNearbyEntities(args, util);
    t.same(socket.lastSent().params, example.params);
    t.same(list.value, ['previous']);
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: example.result});
    await completion;
    t.equal(list._monitorUpToDate, false);
    const sent = socket.sent.length;
    const properties = {handle: 'mcr_eh_cow', type: 'minecraft:cow', x: 3, y: 4, z: 0};
    for (const [property, expected] of Object.entries(properties)) {
        t.equal(blocks.entityInfo({ENTITY_INFO: list.value[0], PROPERTY: property}), expected);
    }
    t.equal(socket.sent.length, sent, 'accessors do not request live data');
    const snapshot = list.value.slice();
    completion = blocks.getNearbyEntities(args, util);
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: [example.result[0], {handle: 'raw-uuid'}]});
    await completion;
    t.same(list.value, snapshot, 'a malformed item preserves the whole previous list');
    completion = blocks.getNearbyEntities(args, util);
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: []});
    await completion;
    t.same(list.value, []);
});

test('B8 entity lifecycle maps owner fixture params and propagates handle errors', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    const cases = entityParticleFixture.entity_lifecycle.cases;
    const get = cases.find(item => item.id === 'B8-E01');
    let completion = blocks.getEntityPose({HANDLE: get.params[0]});
    t.equal(socket.lastSent().method, get.method);
    t.same(socket.lastSent().params, get.params);
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: get.result});
    const pose = await completion;
    for (const [property, expected] of Object.entries({dimension: 'minecraft:overworld',
        x: 1.235,
        y: 64.556,
        z: 3,
        yaw: -170,
        pitch: 45.36})) {
        t.equal(blocks.entityPoseInfo({POSE: pose, PROPERTY: property}), expected);
    }
    const set = cases.find(item => item.id === 'B8-E02');
    const [handle, dimension, x, y, z, yaw, pitch] = set.params;
    completion = blocks.setEntityPose({HANDLE: handle,
        DIMENSION: dimension,
        X: x,
        Y: y,
        Z: z,
        YAW: yaw,
        PITCH: pitch});
    t.equal(socket.lastSent().method, set.method);
    t.same(socket.lastSent().params, set.params, 'preserves input precision');
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: set.result});
    await completion;
    completion = blocks.removeEntity({HANDLE: handle});
    t.equal(socket.lastSent().method, 'entity.remove');
    t.same(socket.lastSent().params, [handle]);
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: null});
    await completion;
    completion = blocks.getEntityPose({HANDLE: handle});
    socket.fireMessage({jsonrpc: '2.0',
        id: socket.lastSent().id,
        error: {code: -32000, message: 'removed', data: {reason: 'entity_not_found'}}});
    t.equal(await completion, '⟦mcr-error:entity_not_found⟧');
});

test('B8 particle constructors send structured data and preserve explicit force', async t => {
    const {blocks, socket} = await newConnectedBlocks();
    blocks._catalogState = {status: 'current', catalog: catalogBody};
    for (const [spec, expected] of [
        [blocks.particleSpec({PARTICLE: 'minecraft:flame', RECEIVER: 'self'}),
            {particle_id: 'minecraft:flame', receiver: 'self'}],
        [blocks.dustParticleSpec({RED: 0, GREEN: 255, BLUE: 10, SIZE: 0.01, RECEIVER: 'world'}),
            {particle_id: 'minecraft:dust', receiver: 'world', data: {color: [0, 255, 10], size: 0.01}}],
        [blocks.blockParticleSpec({BLOCK: 'minecraft:oak_log', STATE: 'axis=y', RECEIVER: 'self'}),
            {particle_id: 'minecraft:block',
                receiver: 'self',
                data: {block_id: 'minecraft:oak_log', state: {axis: 'y'}}}]
    ]) {
        const completion = blocks.spawnParticle({X: 1,
            Y: 2,
            Z: 3,
            OFFSET_X: 0,
            OFFSET_Y: 0,
            OFFSET_Z: 0,
            PARTICLE: spec,
            SPEED: 0,
            COUNT: 4,
            FORCE: 'false'});
        t.same(socket.lastSent().params, [1, 2, 3, 0, 0, 0, expected, 0, 4, false]);
        socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: 4});
        await completion;
    }
    t.equal(blocks.dustParticleSpec({RED: 256, GREEN: 0, BLUE: 0, SIZE: 1, RECEIVER: 'self'}),
        '⟦mcr-error:invalid_params⟧');
    const sent = socket.sent.length;
    blocks.spawnParticle({PARTICLE: '⟦mcr-error:invalid_params⟧'});
    t.equal(socket.sent.length, sent, 'constructor errors are not sent as particle IDs');
});

test('B8 sound blocks expose both methods and the numeric-or-note height input', t => {
    const info = new McRemote({}).getInfo();
    const blocks = Object.fromEntries(info.blocks
        .filter(block => typeof block !== 'string')
        .map(block => [block.opcode, block]));
    t.equal(blocks.playSound.blockType, 'command');
    t.equal(blocks.playBlockSound.blockType, 'command');
    t.equal(blocks.soundOptions.blockType, 'reporter');
    t.same(info.menus.soundKinds.items.map(item => item.value), ['place', 'hit', 'break', 'step', 'fall']);
    t.same(info.menus.soundReceivers.items.map(item => item.value), ['world', 'self']);
    const sound = new McRemote({});
    t.equal(sound.soundOptions({VOLUME: '', HEIGHT: '', RECEIVER: 'world'}), '{}');
    t.same(JSON.parse(sound.soundOptions({VOLUME: '0', HEIGHT: '0.5', RECEIVER: 'self'})),
        {volume: 0, pitch: 0.5, receiver: 'self'});
    t.same(JSON.parse(sound.soundOptions({VOLUME: '1', HEIGHT: 'N24', RECEIVER: 'world'})),
        {volume: 1, note: 24});
    for (const height of ['N25', 'N01', '0.49', '2.01', 'nope']) {
        t.equal(sound.soundOptions({VOLUME: '', HEIGHT: height, RECEIVER: 'world'}),
            '⟦mcr-error:invalid_params⟧');
    }
    t.equal(sound.soundOptions({VOLUME: '1.01', HEIGHT: '', RECEIVER: 'world'}),
        '⟦mcr-error:invalid_params⟧');
    t.end();
});

test('B8 sound commands use fixture params and surface server and local errors', async t => {
    const runtime = newRuntime();
    const {blocks, socket} = await newConnectedBlocks(runtime);
    for (const id of ['B8-S01', 'B8-S03', 'B8-S06', 'B8-S08']) {
        const soundCase = protocolFixture.sound.cases.find(item => item.id === id);
        const [x, y, z, sound, options] = soundCase.params;
        const args = {X: x, Y: y, Z: z, OPTIONS: options ? JSON.stringify(options) : ''};
        args[soundCase.method === 'world.playSound' ? 'SOUND' : 'KIND'] = sound;
        const completion = blocks[soundCase.method === 'world.playSound' ? 'playSound' : 'playBlockSound'](args);
        const request = socket.lastSent();
        t.equal(request.method, soundCase.method);
        t.same(request.params, soundCase.params);
        t.type(request.id, 'number');
        socket.fireMessage({jsonrpc: '2.0', id: request.id, result: null});
        await completion;
    }
    const sent = socket.sent.length;
    await blocks.playSound({
        X: 0, Y: 0, Z: 0, SOUND: 'entity.cow.ambient', OPTIONS: '{"note":24,"pitch":1}'
    });
    await blocks.playSound({
        X: 0,
        Y: 0,
        Z: 0,
        SOUND: 'entity.cow.ambient',
        OPTIONS: '⟦mcr-error:invalid_params⟧'
    });
    await blocks.playBlockSound({X: 1.5, Y: 2, Z: 3, KIND: 'place', OPTIONS: ''});
    t.equal(socket.sent.length, sent, 'invalid local inputs are not sent');
    t.equal(actionableErrors(runtime).slice(-1)[0].reason, 'invalid_params');

    const missing = protocolFixture.sound.cases.find(item => item.id === 'B8-S20');
    const completion = blocks.playBlockSound({X: 1, Y: 2, Z: 3, KIND: 'place', OPTIONS: ''});
    const request = socket.lastSent();
    socket.fireMessage({
        jsonrpc: '2.0',
        id: request.id,
        error: {code: missing.code, message: missing.reason, data: {reason: missing.reason}}
    });
    await completion;
    t.equal(actionableErrors(runtime).slice(-1)[0].reason, 'no_block');
    t.end();
});

test('B8 entity commands remain acknowledged in FAST and report invalid results and remote errors', async t => {
    const runtime = {emit: () => {}, emitted: []};
    runtime.emit = (event, payload) => runtime.emitted.push({event, payload});
    const {blocks, socket} = await newConnectedBlocks(runtime);
    blocks._buildMode = 'FAST';
    let completion = blocks.setEntityPose({HANDLE: 'mcr_eh_pose',
        DIMENSION: 'overworld',
        X: 1,
        Y: 2,
        Z: 3,
        YAW: 0,
        PITCH: 0});
    t.type(socket.lastSent().id, 'number', 'a pose setter has a response even in FAST');
    socket.fireMessage({jsonrpc: '2.0', id: socket.lastSent().id, result: null});
    await completion;
    t.equal(actionableErrors(runtime).pop().reason, 'invalid_response');
    completion = blocks.removeEntity({HANDLE: 'mcr_eh_pose'});
    t.type(socket.lastSent().id, 'number', 'removal is acknowledged in FAST');
    socket.fireMessage({jsonrpc: '2.0',
        id: socket.lastSent().id,
        error: {code: -32000, message: 'unloaded', data: {reason: 'entity_unavailable'}}});
    await completion;
    t.equal(actionableErrors(runtime).pop().reason, 'entity_unavailable');
    const list = {value: ['previous']};
    completion = blocks.getNearbyEntities({X: 0,
        Y: 0,
        Z: 0,
        RADIUS: 33,
        MAX_ENTITIES: 1,
        LIST: {id: 'entities', name: 'entities'}}, {target: {lookupOrCreateList: () => list}});
    socket.fireMessage({jsonrpc: '2.0',
        id: socket.lastSent().id,
        error: {code: -32602, message: 'runtime radius cap', data: {reason: 'invalid_params'}}});
    await completion;
    t.same(list.value, ['previous'], 'runtime policy rejection preserves the previous list');
    t.equal(actionableErrors(runtime).pop().reason, 'invalid_params');
    t.equal(blocks.entityPoseInfo({POSE: '⟦mcr-error:entity_not_found⟧', PROPERTY: 'x'}),
        '⟦mcr-error:entity_not_found⟧');
    t.equal(blocks.entityInfo({ENTITY_INFO: 'raw-uuid', PROPERTY: 'handle'}), '⟦mcr-error:invalid_params⟧');
});

test('connect block is hidden from palette without leading separator and tracks connecting state', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const info = blocks.getInfo();
    const connectBlock = info.blocks.find(block => block.opcode === 'connect');
    t.equal(connectBlock.hideFromPalette, true, 'connect block is hidden from the block palette');
    const firstVisible = info.blocks.find(block => block === '---' || !block.hideFromPalette);
    t.equal(firstVisible.opcode, 'setDimension', 'no leading separator precedes the first visible block');

    const result = blocks.connect();
    t.equal(latestObservation(runtime).status, 'disconnected');
    t.equal(latestObservation(runtime).connecting, true, 'connecting is true while dialing');

    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: McRemote.PROTOCOL_VERSION,
            mc_version: '1.21.11',
            catalogHash: null,
            world_constants: {y_sea: 63}
        }});
    await result;
    t.equal(latestObservation(runtime).status, 'connected');
    t.equal(latestObservation(runtime).connecting, false, 'connecting resets to false once connected');
    t.end();
});

test('hello ignores unknown top-level fields such as dimension_constants on 24.1.0 servers', async t => {
    FakeWebSocket.instances = [];
    global.localStorage.clear();
    const runtime = newRuntime();
    const blocks = new McRemote(runtime);
    const result = blocks.connect();
    const socket = FakeWebSocket.instances[0];
    socket.fireOpen();
    socket.fireMessage({jsonrpc: '2.0',
        id: 1,
        result: {
            protocol: '24.1.0',
            mc_version: '1.21.11',
            supported_mc_versions: ['1.21.11'],
            catalogHash: null,
            world_constants: {y_sea: 62},
            dimension_constants: {
                'minecraft:overworld': {
                    y_min: -64,
                    y_max: 319,
                    min_y: -64,
                    height: 384,
                    logical_height: 384,
                    coordinate_scale: 1,
                    ultrawarm: false,
                    natural: true,
                    y_sea: 62,
                    y_ground: 63
                }
            },
            future_top_level: {nested: true}
        }});
    await result;
    const observation = latestObservation(runtime);
    t.equal(observation.status, 'connected');
    t.equal(observation.hello.protocol, '24.1.0');
    t.same(observation.hello.world_constants, {y_sea: 62});
    t.equal(observation.hello.dimension_constants, void 0);
    t.equal(observation.hello.future_top_level, void 0);
    t.end();
});

test('forgetSessionToken tracks hasSessionToken, clears only the selected target, and requires fresh pairing',
    async t => {
        FakeWebSocket.instances = [];
        global.localStorage.clear();
        const runtime = new Runtime();
        runtime.setMcRemoteRuntimeConfig({
            targetRouting: 'id',
            defaultSandbox: 'minecraft',
            bridgeUrl: 'ws://127.0.0.1:8602',
            connectionEnabled: true,
            releaseIdentity: '2400.2.0'
        });
        const blocks = new McRemote(runtime);
        let latest;
        runtime.on(Runtime.MCREMOTE_OBSERVATION_UPDATE, snapshot => {
            latest = snapshot;
        });

        global.localStorage.setItem('mcremote.sessionToken.v2:minecraft', 'prev-player-token');
        global.localStorage.setItem('mcremote.sessionToken.v2:unity', 'other-target-token');

        // Simulates a classroom PC still holding the previous player's token: hello fails with permission_denied
        // and MUST NOT automatically discard the token.
        const rejectedConnect = blocks.connect();
        const firstSocket = FakeWebSocket.instances[0];
        firstSocket.fireOpen();
        t.equal(firstSocket.lastSent().params.auth.token, 'prev-player-token');
        firstSocket.fireMessage({
            jsonrpc: '2.0',
            id: 1,
            error: {code: -32003, message: 'permission denied', data: {reason: 'permission_denied'}}
        });
        await t.rejects(rejectedConnect, {reason: 'permission_denied'});
        t.equal(global.localStorage.getItem('mcremote.sessionToken.v2:minecraft'), 'prev-player-token');
        t.equal(latest.hasSessionToken, true, 'observation reports a saved token without exposing its value');
        t.equal(JSON.stringify(latest).includes('prev-player-token'), false);

        // Selecting another target and forgetting clears only that target and keeps its unrelated state scoped.
        runtime.setMcRemoteConnectionTarget({sandboxRoute: 'unity', label: '.NET箱庭'});
        t.equal(latest.hasSessionToken, true);
        blocks.forgetSessionToken();
        t.equal(global.localStorage.getItem('mcremote.sessionToken.v2:unity'), null);
        t.equal(global.localStorage.getItem('mcremote.sessionToken.v2:minecraft'), 'prev-player-token');
        t.equal(latest.hasSessionToken, false);

        // Switching back to minecraft and forgetting drops any active connection on minecraft and clears its token.
        runtime.setMcRemoteConnectionTarget({sandboxRoute: 'minecraft', label: 'Minecraft'});
        t.equal(latest.hasSessionToken, true);
        const connectedAttempt = blocks.connect();
        const secondSocket = FakeWebSocket.instances[1];
        secondSocket.fireOpen();
        secondSocket.fireMessage({
            jsonrpc: '2.0',
            id: 1,
            result: {
                protocol: McRemote.PROTOCOL_VERSION,
                mc_version: '26.3',
                catalogHash: null,
                world_constants: {y_sea: 63}
            }
        });
        await connectedAttempt;
        t.equal(latest.status, 'connected');

        blocks.forgetSessionToken();
        t.equal(global.localStorage.getItem('mcremote.sessionToken.v2:minecraft'), null);
        t.equal(latest.status, 'disconnected');
        t.equal(latest.connecting, false);
        t.equal(latest.hasSessionToken, false);
        t.equal(latest.lastError, null);
        t.equal(FakeWebSocket.instances.length, 2, 'forget closes without reconnecting');

        // Next connect on the forgotten target enters pairing rather than sending an old token.
        blocks.connect();
        const thirdSocket = FakeWebSocket.instances[2];
        thirdSocket.fireOpen();
        t.equal(thirdSocket.lastSent().params.auth, void 0);
        thirdSocket.fireMessage({
            jsonrpc: '2.0',
            id: 1,
            error: {code: -32000, message: 'auth required', data: {reason: 'auth_required'}}
        });
        await nextTurn();
        t.equal(thirdSocket.lastSent().method, 'auth.pairBegin');
        t.equal(latest.status, 'pairing');
        t.end();
    });
