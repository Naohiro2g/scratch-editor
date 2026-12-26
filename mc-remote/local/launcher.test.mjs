import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {createServer, request} from 'node:http';
import {once} from 'node:events';
import WebSocket, {WebSocketServer} from 'ws';
import {detectLanIpv4Candidates} from './lan-network.mjs';
import {browserCommands, createLocalServer, validateTarget} from './launcher.mjs';

const singleTarget = (host, port) => ({
    schema_version: 1, default_target_id: 'local', targets: [{id: 'local', label: 'Minecraft', host, port}]
});

test('target accepts loopback/LAN hostnames and rejects URLs, lists and invalid ports', () => {
    for (const host of ['127.0.0.1', '192.168.1.2', 'minecraft.local', '::1']) {
        assert.deepEqual(validateTarget({host, port: 25575}), {host, port: 25575});
    }
    for (const host of ['', 'http://localhost', 'server,other', 'a\nb', '-host', 'a/b']) {
        assert.throws(() => validateTarget({host, port: 25575}));
    }
    for (const port of [0, 65536, 1.5, '25575']) {
        assert.throws(() => validateTarget({host: 'localhost', port}));
    }
    assert.throws(() => validateTarget({host: 'localhost', port: 25575, token: 'secret'}));
});

const setup = async t => {
    const root = await mkdtemp(join(tmpdir(), 'scratch-local-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    await mkdir(join(root, 'data/scratch'), {recursive: true});
    await mkdir(join(root, 'data/wirescope/assets'), {recursive: true});
    await writeFile(join(root, 'data/wirescope/index.html'), '<h1>WireScope</h1>');
    await writeFile(join(root, 'data/wirescope/assets/app.js'), 'console.log("WireScope");');
    await writeFile(join(root, 'data/scratch/index.html'), '<h1>Scratch</h1>');
    await writeFile(join(root, 'data/scratch/worker.js'), 'self.onmessage = () => {};');
    await writeFile(join(root, 'data/identity.json'), JSON.stringify({version: '2320.0.0b10'}));
    const calls = [];
    const server = await createLocalServer({
        root,
        webPort: 0,
        bridgePort: 8602,
        wireScopePort: 0,
        startBridge: async target => {
            calls.push(target);
            return async () => {};
        }
    });
    t.after(() => server.close());
    return {root, server, calls, url: server.url};
};

test('serves editor and runtime settings on loopback and preserves pairing storage origin', async t => {
    const {url} = await setup(t);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const editor = await fetch(`${url}/editor/`);
    assert.equal(await editor.text(), '<h1>Scratch</h1>');
    const worker = await fetch(`${url}/editor/worker.js`);
    assert.match(worker.headers.get('content-type'), /javascript/);
    const r = await fetch(`${url}/editor/mc-remote-runtime-config.json`);
    const config = await r.json();
    assert.equal(config.bridge_url, 'ws://127.0.0.1:8602');
    assert.equal(config.default_target_id, 'minecraft');
    assert.equal(config.connection_enabled, true);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(`${url}/identity.json`)).status, 200);
    assert.equal((await (await fetch(`${url}/target`)).json()).saved, false);
});

test('serves three local target IDs and sends the same list to Bridge', async t => {
    const {url, calls} = await setup(t);
    const config = await (await fetch(`${url}/editor/mc-remote-runtime-config.json`)).json();
    assert.equal(config.schema_version, 2);
    assert.equal(config.default_target_id, 'minecraft');
    assert.deepEqual(config.connection_targets.map(({id, host, port}) => ({id, host, port})), [
        {id: 'minecraft', host: '127.0.0.1', port: 25575},
        {id: 'unity', host: '127.0.0.1', port: 25585},
        {id: 'python', host: '127.0.0.1', port: 25525}
    ]);
    assert.deepEqual(calls[0].targets, config.connection_targets);
});

test('changing targets updates both Bridge and editor and persists stable IDs', async t => {
    const {url, root, calls} = await setup(t);
    const r = await fetch(`${url}/target`, {
        method: 'POST',
        headers: {'Origin': url, 'Content-Type': 'application/json'},
        body: JSON.stringify(singleTarget('minecraft.local', 25576))
    });
    assert.equal(r.status, 200);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls.at(-1), singleTarget('minecraft.local', 25576));
    assert.deepEqual(JSON.parse(await readFile(join(root, 'settings.json'))), calls.at(-1));
    assert.equal((await (await fetch(`${url}/target`)).json()).saved, true);
    const config = await (await fetch(`${url}/editor/mc-remote-runtime-config.json`)).json();
    assert.equal(config.default_target_id, 'local');
    assert.deepEqual(config.connection_targets, singleTarget('minecraft.local', 25576).targets);
});

test('first launch opens setup, and saved settings open setup followed by the editor with McRemote', async t => {
    const {url, root, server} = await setup(t);
    assert.deepEqual(server.openUrls, [url]);
    await server.close();
    await writeFile(join(root, 'settings.json'), JSON.stringify({host: 'minecraft.local', port: 25576}));
    const restarted = await createLocalServer({
        root,
        webPort: 0,
        bridgePort: 8602,
        wireScopePort: 0,
        startBridge: async () => async () => {}
    });
    t.after(() => restarted.close());
    assert.deepEqual(restarted.openUrls, [
        `${restarted.url}/?scratch=opening`, `${restarted.url}/editor/?extension=mcremote`
    ]);
    const migrated = await (await fetch(`${restarted.url}/target`)).json();
    assert.deepEqual(migrated.targets, singleTarget('minecraft.local', 25576).targets);
    assert.deepEqual(JSON.parse(await readFile(join(root, 'settings.json'))), {host: 'minecraft.local', port: 25576});
});

test('opens each URL through the OS browser handler in order', () => {
    const urls = ['http://127.0.0.1:8601/', 'http://127.0.0.1:8601/editor/?extension=mcremote'];
    assert.deepEqual(browserCommands('darwin', urls), [['open', urls]]);
    assert.deepEqual(browserCommands('win32', urls), urls.map(url => [
        'cmd.exe', ['/d', '/c', `start "" "${url}"`]
    ]));
    assert.deepEqual(browserCommands('linux', urls), urls.map(url => ['xdg-open', [url]]));
});

test('serves setup and editor tab helpers without exposing the application directory', async t => {
    const {url} = await setup(t);
    for (const name of ['setup.mjs', 'editor-tab.mjs']) {
        const response = await fetch(`${url}/${name}`);
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type'), /javascript/);
    }
    for (const name of ['extension-card.png', 'wirescope-mini.png']) {
        const response = await fetch(`${url}/guide-images/${name}`);
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type'), /image\/png/);
    }
    assert.equal((await fetch(`${url}/launcher.mjs`)).status, 404);
    assert.equal((await fetch(`${url}/guide-images/launcher.mjs`)).status, 404);
});

test('serves WireScope at a distinct loopback origin and exposes its URL to Scratch', async t => {
    const {url, server} = await setup(t);
    const config = await (await fetch(`${url}/editor/mc-remote-runtime-config.json`)).json();
    const wireScope = new URL(config.wirescope_url);
    assert.equal(wireScope.protocol, 'http:');
    assert.equal(wireScope.hostname, '127.0.0.1');
    assert.notEqual(wireScope.origin, new URL(url).origin);
    const page = await fetch(wireScope);
    assert.equal(await page.text(), '<h1>WireScope</h1>');
    assert.equal(page.headers.get('cross-origin-opener-policy'), null);
    const asset = await fetch(new URL('/assets/app.js', wireScope));
    assert.match(asset.headers.get('content-type'), /javascript/);
    assert.equal(await asset.text(), 'console.log("WireScope");');
    assert.equal((await fetch(new URL('/settings.json', wireScope))).status, 404);
    assert.equal((await fetch(new URL('/editor/', wireScope))).status, 404);
    assert.equal((await fetch(wireScope, {method: 'POST'})).status, 405);
    const rejectedHost = await new Promise((resolve, reject) => {
        request(wireScope, {headers: {Host: 'other.example'}}, response => {
            response.resume();
            resolve(response.statusCode);
        })
            .on('error', reject)
            .end();
    });
    assert.equal(rejectedHost, 403);
    assert.equal((await fetch(`${wireScope.origin}/..%2fidentity.json`)).status, 404);
    await server.close();
    const probe = createServer();
    probe.listen(Number(wireScope.port), '127.0.0.1');
    await once(probe, 'listening');
    await new Promise(resolveClose => probe.close(resolveClose));
});

test('occupied WireScope port aborts startup, releases Scratch and preserves existing service', async t => {
    const {root, url, server} = await setup(t);
    await server.close();
    const occupied = createServer((incoming, response) => response.end('existing service'));
    occupied.listen(0, '127.0.0.1');
    await once(occupied, 'listening');
    t.after(() => new Promise(resolveClose => occupied.close(resolveClose)));
    await assert.rejects(createLocalServer({
        root,
        webPort: Number(new URL(url).port),
        bridgePort: 8602,
        wireScopePort: occupied.address().port,
        startBridge: async () => assert.fail('Bridge must not start without WireScope')
    }), {code: 'EADDRINUSE'});
    const probe = createServer();
    probe.listen(Number(new URL(url).port), '127.0.0.1');
    await once(probe, 'listening');
    await new Promise(resolveClose => probe.close(resolveClose));
    assert.equal(await (await fetch(`http://127.0.0.1:${occupied.address().port}`)).text(), 'existing service');
});

test('refuses cross-origin writes, rebinding hosts, unknown fields and private files', async t => {
    const {url, calls} = await setup(t);
    const body = JSON.stringify({host: 'other.local', port: 25575});
    for (const origin of [null, 'https://other.example']) {
        const headers = {'Content-Type': 'application/json', ...(origin ? {Origin: origin} : {})};
        assert.equal((await fetch(`${url}/target`, {method: 'POST', headers, body})).status, 403);
    }
    const status = await new Promise((resolve, reject) => {
        request(url, {headers: {Host: 'other.example'}}, response => {
            response.resume();
            resolve(response.statusCode);
        })
            .on('error', reject)
            .end();
    });
    assert.equal(status, 403);
    assert.equal((await fetch(`${url}/settings.json`)).status, 404);
    assert.equal((await fetch(`${url}/editor/%2e%2e%2fsettings.json`)).status, 404);
    assert.equal(
        (
            await fetch(`${url}/target`, {
                method: 'POST',
                headers: {'Origin': url, 'Content-Type': 'application/json'},
                body: body.replace('25575}', '25575,"token":"x"}')
            })
        ).status,
        400
    );
    assert.equal(calls.length, 1);
});

test('restores target after restart and leaves broken user settings visible', async t => {
    const {root, server} = await setup(t);
    await server.close();
    await writeFile(join(root, 'settings.json'), '{bad json');
    await assert.rejects(
        createLocalServer({root, webPort: 0, bridgePort: 8602, startBridge: async () => async () => {}}),
        /settings.json/
    );
});

test('stops the replacement Bridge when shutdown occurs during a target change', async t => {
    const {root, server} = await setup(t);
    await server.close();
    let releaseStart;
    let changed;
    const starting = new Promise(resolve => {
        changed = resolve;
    });
    const release = new Promise(resolve => {
        releaseStart = resolve;
    });
    const stopped = [];
    const local = await createLocalServer({
        root,
        webPort: 0,
        bridgePort: 8602,
        wireScopePort: 0,
        startBridge: async target => {
            if (target.targets[0].host === 'other.local') {
                changed();
                await release;
            }
            return async () => {
                stopped.push(target.targets[0].host);
            };
        }
    });
    t.after(() => local.close());
    const update = fetch(`${local.url}/target`, {
        method: 'POST',
        headers: {'Origin': local.url, 'Content-Type': 'application/json'},
        body: JSON.stringify(singleTarget('other.local', 25575))
    });
    await starting;
    const shutdown = local.close();
    releaseStart();
    await shutdown;
    await update.catch(() => {});
    assert.deepEqual(stopped, ['127.0.0.1', 'other.local']);
});

const rawRequest = ({hostname, port, path, method = 'GET', headers = {}, localAddress}) =>
    new Promise((resolve, reject) => {
        const req = request({hostname, port, path, method, headers, localAddress}, response => {
            const chunks = [];
            response.on('data', chunk => chunks.push(chunk));
            response.on('end', () => resolve({
                status: response.statusCode,
                headers: response.headers,
                body: Buffer.concat(chunks).toString('utf8')
            }));
        });
        req.on('error', reject);
        req.end();
    });

test('toggles LAN mode with loopback admin boundary, same-origin /ws relay, and DNS rebinding rejection', async t => {
    const root = await mkdtemp(join(tmpdir(), 'scratch-local-lan-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    await mkdir(join(root, 'data/scratch'), {recursive: true});
    await mkdir(join(root, 'data/wirescope'), {recursive: true});
    await writeFile(join(root, 'data/wirescope/index.html'), '<h1>WireScope</h1>');
    await writeFile(join(root, 'data/scratch/index.html'), '<h1>Scratch</h1>');
    await writeFile(join(root, 'data/identity.json'), JSON.stringify({version: '2400.2.0'}));

    const seenUpgrades = [];
    const wss = new WebSocketServer({host: '127.0.0.1', port: 0});
    await once(wss, 'listening');
    t.after(() => new Promise(resolveClose => wss.close(resolveClose)));
    const bridgePort = wss.address().port;
    wss.on('connection', (ws, req) => {
        seenUpgrades.push({
            url: req.url,
            origin: req.headers.origin,
            protocol: ws.protocol
        });
        ws.on('message', data => ws.send(`echo:${data.toString()}`));
    });

    const lanCandidate = detectLanIpv4Candidates()[0] || null;
    const server = await createLocalServer({
        root,
        webPort: 0,
        bridgePort,
        wireScopePort: 0,
        startBridge: async () => async () => {}
    });
    t.after(() => server.close());

    const webPort = Number(new URL(server.url).port);
    const defaultStatus = await (await fetch(`${server.url}/lan-status`)).json();
    assert.equal(defaultStatus.lan_open, false);
    assert.equal(defaultStatus.bind_host, '127.0.0.1');
    const wireScopePort = defaultStatus.wirescope_port;

    const badLanBody = await fetch(`${server.url}/lan-mode`, {
        method: 'POST',
        headers: {'Origin': server.url, 'Content-Type': 'application/json'},
        body: JSON.stringify({lan_open: 'yes'})
    });
    assert.equal(badLanBody.status, 400);

    const badOrigin = await fetch(`${server.url}/lan-mode`, {
        method: 'POST',
        headers: {'Origin': 'http://evil.example', 'Content-Type': 'application/json'},
        body: JSON.stringify({lan_open: true})
    });
    assert.equal(badOrigin.status, 403);

    const enabled = await (await fetch(`${server.url}/lan-mode`, {
        method: 'POST',
        headers: {'Origin': server.url, 'Content-Type': 'application/json'},
        body: JSON.stringify({lan_open: true})
    })).json();
    assert.equal(enabled.lan_open, true);
    assert.equal(enabled.bind_host, '0.0.0.0');
    assert.equal(enabled.web_port, webPort);
    assert.equal(enabled.wirescope_port, wireScopePort);
    if (lanCandidate) {
        assert.equal(enabled.candidates[0].web_url, `http://${lanCandidate.ip}:${webPort}/`);
        assert.ok(enabled.candidates[0].qr_svg.startsWith('<svg '));
    }

    // Verify same-origin /ws relay preserves sandbox query and subprotocol, and rejects mismatched Origin.
    const wsTargetHost = lanCandidate ? lanCandidate.ip : '127.0.0.1';
    const wsOrigin = `http://${wsTargetHost}:${webPort}`;
    const socket = new WebSocket(`ws://${wsTargetHost}:${webPort}/ws?sandbox=unity`, 'mcremote.bridge.one-shot.v1', {
        origin: wsOrigin
    });
    await once(socket, 'open');
    const reply = once(socket, 'message');
    socket.send('ping');
    assert.equal((await reply)[0].toString(), 'echo:ping');
    assert.deepEqual(seenUpgrades[0], {
        url: '/ws?sandbox=unity',
        origin: `http://127.0.0.1:${webPort}`,
        protocol: 'mcremote.bridge.one-shot.v1'
    });

    const badWsOrigin = new WebSocket(`ws://${wsTargetHost}:${webPort}/ws?sandbox=unity`, {
        origin: 'http://evil.example'
    });
    const [badWsErr] = await once(badWsOrigin, 'unexpected-response');
    assert.equal(badWsErr.statusCode ?? 403, 403);

    if (lanCandidate) {
        const lanIp = lanCandidate.ip;
        const rootRedirect = await rawRequest({hostname: lanIp, port: webPort, path: '/', localAddress: lanIp});
        assert.equal(rootRedirect.status, 302);
        assert.equal(rootRedirect.headers.location, '/editor/?extension=mcremote');
        assert.ok(!rootRedirect.body.includes('toggle-lan'));

        for (const [method, path] of [
            ['GET', '/target'],
            ['GET', '/lan-status'],
            ['GET', '/setup.mjs'],
            ['POST', '/target'],
            ['POST', '/lan-mode']
        ]) {
            const adminRes = await rawRequest({
                hostname: lanIp,
                port: webPort,
                path,
                method,
                localAddress: lanIp,
                headers: method === 'POST' ?
                    {'Origin': `http://${lanIp}:${webPort}`, 'Content-Type': 'application/json'} : {}
            });
            assert.equal(adminRes.status, 403, `${method} ${path} must fail closed on LAN IP`);
        }

        const forgedLoopback = await rawRequest({
            hostname: lanIp,
            port: webPort,
            path: '/target',
            localAddress: lanIp,
            headers: {Host: `127.0.0.1:${webPort}`}
        });
        assert.equal(forgedLoopback.status, 403);

        const rebindRes = await rawRequest({
            hostname: lanIp,
            port: webPort,
            path: '/editor/',
            localAddress: lanIp,
            headers: {Host: `evil.example:${webPort}`}
        });
        assert.equal(rebindRes.status, 403);

        const rebindWsRes = await rawRequest({
            hostname: lanIp,
            port: wireScopePort,
            path: '/',
            localAddress: lanIp,
            headers: {Host: `evil.example:${wireScopePort}`}
        });
        assert.equal(rebindWsRes.status, 403);

        const lanConfigRes = await rawRequest({
            hostname: lanIp,
            port: webPort,
            path: '/editor/mc-remote-runtime-config.json',
            localAddress: lanIp
        });
        assert.equal(lanConfigRes.status, 200);
        const lanConfig = JSON.parse(lanConfigRes.body);
        assert.equal(lanConfig.lan_http_mode, true);
        assert.equal(lanConfig.bridge_url, `ws://${lanIp}:${webPort}/ws`);
        assert.equal(lanConfig.wirescope_url, `http://${lanIp}:${wireScopePort}/`);

        const wireScopeRes = await rawRequest({hostname: lanIp, port: wireScopePort, path: '/', localAddress: lanIp});
        assert.equal(wireScopeRes.status, 200);
        assert.equal(wireScopeRes.body, '<h1>WireScope</h1>');
    }

    const closedPromise = lanCandidate ? once(socket, 'close') : null;
    const disabled = await (await fetch(`${server.url}/lan-mode`, {
        method: 'POST',
        headers: {'Origin': server.url, 'Content-Type': 'application/json'},
        body: JSON.stringify({lan_open: false})
    })).json();
    assert.equal(disabled.lan_open, false);
    assert.equal(disabled.bind_host, '127.0.0.1');
    if (closedPromise) await closedPromise;
    else socket.close();

    if (lanCandidate) {
        await assert.rejects(rawRequest({
            hostname: lanCandidate.ip,
            port: webPort,
            path: '/editor/',
            localAddress: lanCandidate.ip
        }));
    }
});

const createVersionedRoot = async (parentDir, name) => {
    const root = join(parentDir, name);
    await mkdir(join(root, 'data/scratch/static'), {recursive: true});
    await mkdir(join(root, 'data/wirescope'), {recursive: true});
    await writeFile(join(root, 'data/wirescope/index.html'), '<h1>WireScope</h1>');
    await writeFile(join(root, 'data/scratch/index.html'), '<h1>Scratch</h1>');
    await writeFile(join(root, 'data/scratch/static/favicon.svg'), '<svg id="editor-cat"></svg>');
    await writeFile(join(root, 'data/scratch/static/favicon.ico'), Buffer.from('editor-ico'));
    await writeFile(join(root, 'data/scratch/static/apple-touch-icon.png'), Buffer.from('editor-apple'));
    await writeFile(join(root, 'data/identity.json'), JSON.stringify({version: name}));
    return root;
};

test('uses parent settings.json under mc-remote-scratch-LAN, inherits newest sibling, and tolerates unknown keys',
    async t => {
        const base = await mkdtemp(join(tmpdir(), 'scratch-parent-'));
        t.after(() => rm(base, {recursive: true, force: true}));
        const toolDir = join(base, 'mc-remote-scratch-LAN');
        const oldB9 = await createVersionedRoot(toolDir, '2320.0.0b9');
        const oldB10 = await createVersionedRoot(toolDir, '2320.0.0b10');
        const oldLatest = await createVersionedRoot(toolDir, '2400.2.0');
        const current = await createVersionedRoot(toolDir, '2400.4.0');

        const legacyPayload = {
            ...singleTarget('b9.local', 25575)
        };
        await writeFile(join(oldB9, 'settings.json'), JSON.stringify(legacyPayload));
        await writeFile(join(oldB10, 'settings.json'), JSON.stringify(singleTarget('b10.local', 25575)));
        const latestPayload = {
            ...singleTarget('latest.local', 25579),
            future_key: 'keep-me',
            lan_open: true,
            token: 'drop-me',
            targets: [{
                id: 'local',
                label: 'Minecraft',
                host: 'latest.local',
                port: 25579,
                target_extra: 'strip-from-runtime'
            }]
        };
        await writeFile(join(oldLatest, 'settings.json'), JSON.stringify(latestPayload));

        const server = await createLocalServer({
            root: current,
            webPort: 0,
            bridgePort: 8602,
            wireScopePort: 0,
            startBridge: async () => async () => {}
        });
        t.after(() => server.close());

        const parentSettings = JSON.parse(await readFile(join(toolDir, 'settings.json'), 'utf8'));
        assert.equal(parentSettings.targets[0].host, 'latest.local');
        assert.equal(parentSettings.targets[0].port, 25579);
        assert.equal(parentSettings.future_key, 'keep-me');
        assert.equal('lan_open' in parentSettings, false);
        assert.equal('token' in parentSettings, false);
        assert.equal('target_extra' in parentSettings.targets[0], false);
        assert.deepEqual(JSON.parse(await readFile(join(oldLatest, 'settings.json'), 'utf8')), latestPayload);
        const lanStatus = await (await fetch(`${server.url}/lan-status`)).json();
        assert.equal(lanStatus.lan_open, false);

        const config = await (await fetch(`${server.url}/editor/mc-remote-runtime-config.json`)).json();
        assert.equal('future_key' in config, false);
        assert.equal('target_extra' in config.connection_targets[0], false);

        await rm(oldLatest, {recursive: true, force: true});
        const updated = singleTarget('saved-parent.local', 25580);
        const saveRes = await fetch(`${server.url}/target`, {
            method: 'POST',
            headers: {'Origin': server.url, 'Content-Type': 'application/json'},
            body: JSON.stringify(updated)
        });
        assert.equal(saveRes.status, 200);
        const afterSave = JSON.parse(await readFile(join(toolDir, 'settings.json'), 'utf8'));
        assert.equal(afterSave.future_key, 'keep-me');
        assert.deepEqual(afterSave.targets, updated.targets);
        await assert.rejects(readFile(join(current, 'settings.json')));
        assert.equal((await fetch(`${server.url}/settings.json`)).status, 404);
        assert.equal((await fetch(`${server.url}/..%2fsettings.json`)).status, 404);
    });

test('falls back to local settings.json in unrelated parent dir unless parent settings.json already exists',
    async t => {
        const base = await mkdtemp(join(tmpdir(), 'scratch-downloads-'));
        t.after(() => rm(base, {recursive: true, force: true}));
        const downloads = join(base, 'Downloads');
        const current = await createVersionedRoot(downloads, '2400.4.0');

        const server = await createLocalServer({
            root: current,
            webPort: 0,
            bridgePort: 8602,
            wireScopePort: 0,
            startBridge: async () => async () => {}
        });
        const payload = singleTarget('local-only.example', 25575);
        assert.equal((await fetch(`${server.url}/target`, {
            method: 'POST',
            headers: {'Origin': server.url, 'Content-Type': 'application/json'},
            body: JSON.stringify(payload)
        })).status, 200);
        assert.deepEqual(JSON.parse(await readFile(join(current, 'settings.json'), 'utf8')), payload);
        await assert.rejects(readFile(join(downloads, 'settings.json')));
        await server.close();

        const customParent = join(base, 'CustomParent');
        const customVersion = await createVersionedRoot(customParent, '2400.4.0');
        await writeFile(
            join(customParent, 'settings.json'),
            JSON.stringify(singleTarget('preexisting.example', 25575))
        );
        const customServer = await createLocalServer({
            root: customVersion,
            webPort: 0,
            bridgePort: 8602,
            wireScopePort: 0,
            startBridge: async () => async () => {}
        });
        t.after(() => customServer.close());
        const target = await (await fetch(`${customServer.url}/target`)).json();
        assert.equal(target.saved, true);
        assert.equal(target.targets[0].host, 'preexisting.example');
    });

test('serves launcher favicons on loopback root and editor favicons under /editor/static and LAN root', async t => {
    const base = await mkdtemp(join(tmpdir(), 'scratch-favicons-'));
    t.after(() => rm(base, {recursive: true, force: true}));
    const current = await createVersionedRoot(base, '2400.4.0');
    const server = await createLocalServer({
        root: current,
        webPort: 0,
        bridgePort: 8602,
        wireScopePort: 0,
        startBridge: async () => async () => {}
    });
    t.after(() => server.close());

    const expectedSetupSvg = await readFile(new URL('./favicons/favicon.svg', import.meta.url), 'utf8');
    const rootSvg = await fetch(`${server.url}/favicon.svg`);
    assert.equal(rootSvg.status, 200);
    assert.match(rootSvg.headers.get('content-type'), /image\/svg\+xml/);
    assert.equal(await rootSvg.text(), expectedSetupSvg);

    const rootIco = await fetch(`${server.url}/favicon.ico`);
    assert.equal(rootIco.status, 200);
    assert.match(rootIco.headers.get('content-type'), /image\/x-icon/);

    const rootApple = await fetch(`${server.url}/apple-touch-icon.png`);
    assert.equal(rootApple.status, 200);
    assert.match(rootApple.headers.get('content-type'), /image\/png/);

    const editorSvg = await fetch(`${server.url}/editor/static/favicon.svg`);
    assert.equal(editorSvg.status, 200);
    assert.equal(await editorSvg.text(), '<svg id="editor-cat"></svg>');

    const lanCandidate = detectLanIpv4Candidates()[0] || null;
    if (lanCandidate) {
        const webPort = Number(new URL(server.url).port);
        await fetch(`${server.url}/lan-mode`, {
            method: 'POST',
            headers: {'Origin': server.url, 'Content-Type': 'application/json'},
            body: JSON.stringify({lan_open: true})
        });
        const lanRootSvg = await rawRequest({
            hostname: lanCandidate.ip,
            port: webPort,
            path: '/favicon.svg',
            localAddress: lanCandidate.ip
        });
        assert.equal(lanRootSvg.status, 200);
        assert.equal(lanRootSvg.body, '<svg id="editor-cat"></svg>');
    }
});
