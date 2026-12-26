import {spawn} from 'node:child_process';
import {defaultConnectionTargets, validateConnectionTargets} from './connection-targets.mjs';
import {
    detectLanIpv4Candidates,
    isLoopbackAddress,
    listLocalIpv4Addresses,
    normalizeIpAddress
} from './lan-network.mjs';
import {generateQrSvg} from './qr-svg.mjs';
import {createReadStream} from 'node:fs';
import {access, readdir, readFile, realpath, rename, stat, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createConnection, createServer as createTcpServer} from 'node:net';
import {basename, dirname, extname, join, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {once} from 'node:events';

const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.wasm': 'application/wasm',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg'
};

const TOOL_PARENT_DIR = 'mc-remote-scratch-LAN';
const VERSION_DIR_PATTERN = /^\d+\.\d+\.\d+[a-z0-9.-]*$/i;
const VERSION_PARSE_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:[-.]?([a-zA-Z]+)[-.]?(\d+)?)?$/;
const PRERELEASE_RANK = {a: 1, alpha: 1, b: 2, beta: 2, rc: 3};
const RESERVED_SETTINGS_KEYS = new Set([
    'schema_version',
    'default_target_id',
    'targets',
    'host',
    'port',
    'lan_open',
    'token'
]);
const FAVICON_NAMES = new Set(['/favicon.svg', '/favicon.ico', '/apple-touch-icon.png']);

export const validateTarget = (target, {allowUnknownKeys = false} = {}) => {
    if (
        !target ||
        typeof target !== 'object' ||
        Array.isArray(target) ||
        (!allowUnknownKeys && Object.keys(target).some(key => !['host', 'port'].includes(key))) ||
        typeof target.host !== 'string' ||
        !/^(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|[a-f0-9]*:[a-f0-9:]+)$/i.test(target.host) ||
        target.host.length > 253 ||
        !Number.isInteger(target.port) ||
        target.port < 1 ||
        target.port > 65535
    ) {
        throw new Error('接続先はホスト名またはIPアドレス、ポートは1〜65535の整数を指定してください。');
    }
    return {host: target.host, port: target.port};
};

export const normalizeSettings = (value, options = {}) => {
    if (value && typeof value === 'object' && !Array.isArray(value) && 'host' in value && !('targets' in value)) {
        const endpoint = validateTarget(value, options);
        return {schema_version: 1,
            default_target_id: 'local',
            targets: [{id: 'local', label: 'Minecraft', ...endpoint}]};
    }
    return validateConnectionTargets(value, options);
};

const compareVersionDirs = (a, b) => {
    const matchA = VERSION_PARSE_PATTERN.exec(a);
    const matchB = VERSION_PARSE_PATTERN.exec(b);
    if (!matchA || !matchB) return a.localeCompare(b, 'en', {numeric: true});
    for (let i = 1; i <= 3; i++) {
        const diff = Number(matchA[i]) - Number(matchB[i]);
        if (diff !== 0) return diff;
    }
    const tagA = matchA[4];
    const tagB = matchB[4];
    if (!tagA && !tagB) return 0;
    if (!tagA) return 1;
    if (!tagB) return -1;
    const rankA = PRERELEASE_RANK[tagA.toLowerCase()] || 0;
    const rankB = PRERELEASE_RANK[tagB.toLowerCase()] || 0;
    if (rankA !== rankB) return rankA - rankB;
    const tagDiff = tagA.toLowerCase().localeCompare(tagB.toLowerCase());
    if (tagDiff !== 0) return tagDiff;
    return Number(matchA[5] || 0) - Number(matchB[5] || 0);
};

const isRegularFile = async filePath => {
    try {
        return (await stat(filePath)).isFile();
    } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false;
        throw error;
    }
};

const extractPreservedExtra = raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !('targets' in raw)) return {};
    const extra = {};
    for (const [key, value] of Object.entries(raw)) {
        if (!RESERVED_SETTINGS_KEYS.has(key)) extra[key] = value;
    }
    return extra;
};

const parseSettingsFile = async filePath => {
    try {
        const raw = JSON.parse(await readFile(filePath, 'utf8'));
        const target = normalizeSettings(raw, {allowUnknownKeys: true});
        return {target, preservedExtra: extractPreservedExtra(raw)};
    } catch (error) {
        throw new Error(`settings.jsonを読み取れません: ${error.message}`, {cause: error});
    }
};

const writeSettingsAtomic = async (settingsPath, targetValue, extraTopLevel = {}) => {
    const tmpPath = `${settingsPath}.tmp`;
    await writeFile(tmpPath, `${JSON.stringify({...extraTopLevel, ...targetValue}, null, 2)}\n`, {
        mode: 0o600
    });
    await rename(tmpPath, settingsPath);
};

const loadInitialSettings = async root => {
    const resolvedRoot = resolve(root);
    const parentDir = dirname(resolvedRoot);
    const localSettingsPath = join(resolvedRoot, 'settings.json');
    const parentSettingsPath = join(parentDir, 'settings.json');
    const parentHasSettings = parentDir !== resolvedRoot && await isRegularFile(parentSettingsPath);
    const useParent = parentDir !== resolvedRoot && (basename(parentDir) === TOOL_PARENT_DIR || parentHasSettings);
    const settingsPath = useParent ? parentSettingsPath : localSettingsPath;
    if (await isRegularFile(settingsPath)) {
        const {target, preservedExtra} = await parseSettingsFile(settingsPath);
        return {settingsPath, target, preservedExtra, saved: true};
    }
    if (useParent) {
        let candidatePath = null;
        if (await isRegularFile(localSettingsPath)) {
            candidatePath = localSettingsPath;
        } else if (basename(parentDir) === TOOL_PARENT_DIR) {
            const currentName = basename(resolvedRoot);
            const entries = await readdir(parentDir, {withFileTypes: true});
            const candidates = [];
            for (const entry of entries) {
                if (!entry.isDirectory() || entry.name === currentName || !VERSION_DIR_PATTERN.test(entry.name)) {
                    continue;
                }
                const siblingSettings = join(parentDir, entry.name, 'settings.json');
                if (await isRegularFile(siblingSettings)) {
                    candidates.push({name: entry.name, path: siblingSettings});
                }
            }
            candidates.sort((a, b) => compareVersionDirs(b.name, a.name));
            if (candidates.length > 0) candidatePath = candidates[0].path;
        }
        if (candidatePath) {
            const {target, preservedExtra} = await parseSettingsFile(candidatePath);
            await writeSettingsAtomic(parentSettingsPath, target, preservedExtra);
            return {settingsPath, target, preservedExtra, saved: true};
        }
    }
    return {settingsPath, target: null, preservedExtra: {}, saved: false};
};

const readJsonBody = async request => {
    let body = '';
    for await (const chunk of request) {
        body += chunk;
        if (Buffer.byteLength(body) > 65536) {
            const error = new Error('入力が長すぎます。');
            error.statusCode = 413;
            throw error;
        }
    }
    return JSON.parse(body);
};

const sendJson = (response, status, value) => {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    response.end(JSON.stringify(value));
};

const serveFile = async (request, response, root, relative) => {
    let file;
    try {
        file = await realpath(resolve(root, decodeURIComponent(relative) || 'index.html'));
        if (!file.startsWith(`${root}${sep}`) || !(await stat(file)).isFile()) {
            return sendJson(response, 404, {error: '見つかりません。'});
        }
    } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes(error.code) || error instanceof URIError) {
            return sendJson(response, 404, {error: '見つかりません。'});
        }
        throw error;
    }
    response.writeHead(200, {'Content-Type': mime[extname(file)] || 'application/octet-stream'});
    if (request.method === 'HEAD') return response.end();
    createReadStream(file)
        .on('error', error => response.destroy(error))
        .pipe(response);
};

const isLoopbackHostHeader = (host, port) => {
    const normalized = (host || '').toLowerCase();
    return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(normalized);
};

const isAdminLoopbackRequest = (request, port) =>
    isLoopbackAddress(request.socket.remoteAddress) && isLoopbackHostHeader(request.headers.host, port);

const isAllowedAdminOrigin = (origin, port) => {
    const normalized = (origin || '').toLowerCase();
    return [`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`].includes(normalized);
};

const ADMIN_STATIC_PATHS = new Set([
    '/setup.mjs',
    '/connection-targets.mjs',
    '/guide-images/extension-card.png',
    '/guide-images/wirescope-mini.png'
]);

const WS_FORWARD_HEADERS = [
    'sec-websocket-key',
    'sec-websocket-version',
    'sec-websocket-protocol',
    'sec-websocket-extensions'
];

const closeHttpServer = service => {
    if (!service || !service.listening) return Promise.resolve();
    service.closeAllConnections();
    return new Promise(resolveClose => service.close(resolveClose));
};

const closeForRebind = service => {
    if (!service || !service.listening) return Promise.resolve();
    const closedPromise = new Promise(resolveClose => service.close(resolveClose));
    service.closeIdleConnections();
    return closedPromise;
};

const rejectUpgrade = (socket, status, text) => {
    if (!socket.destroyed) {
        socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    }
};

export const createLocalServer = async ({
    root,
    webPort,
    bridgePort,
    wireScopePort,
    startBridge,
    networkInterfaces
}) => {
    const {
        settingsPath,
        target: savedTarget,
        preservedExtra,
        saved: initialSaved
    } = await loadInitialSettings(root);
    let target = savedTarget || defaultConnectionTargets();
    let targetSaved = initialSaved;
    let stopBridge;
    let changing = false;
    let changeComplete;
    let closed = false;
    let lanOpen = false;
    let actualWebPort = webPort;
    let actualWireScopePort = wireScopePort;
    const wsConnections = new Set();
    const appDir = dirname(fileURLToPath(import.meta.url));
    const faviconsDir = await realpath(join(appDir, 'favicons'));
    const scratchRoot = await realpath(join(root, 'data/scratch'));
    const wireScopeRoot = await realpath(join(root, 'data/wirescope'));
    const page = await readFile(join(appDir, 'setup.html'));
    const getInterfaces = () => (typeof networkInterfaces === 'function' ? networkInterfaces() : networkInterfaces);

    const isAllowedHost = (request, port, currentLanOpen) => {
        const host = request.headers.host;
        if (typeof host !== 'string' || !host) return false;
        if (isLoopbackHostHeader(host, port)) return isLoopbackAddress(request.socket.remoteAddress);
        if (!currentLanOpen) return false;
        const normalizedHost = host.toLowerCase();
        const localAddress = normalizeIpAddress(request.socket.localAddress);
        if (localAddress && normalizedHost === `${localAddress}:${port}`) return true;
        for (const ip of listLocalIpv4Addresses(getInterfaces())) {
            if (normalizedHost === `${ip}:${port}`) return true;
        }
        return false;
    };

    const buildLanStatus = () => {
        const candidates = detectLanIpv4Candidates(getInterfaces()).map(candidate => {
            const webUrl = `http://${candidate.ip}:${actualWebPort}/`;
            return {
                ip: candidate.ip,
                interface_name: candidate.interfaceName,
                is_virtual: candidate.isVirtual,
                web_url: webUrl,
                wirescope_url: `http://${candidate.ip}:${actualWireScopePort}/`,
                qr_svg: generateQrSvg(webUrl)
            };
        });
        return {
            lan_open: lanOpen,
            bind_host: lanOpen ? '0.0.0.0' : '127.0.0.1',
            web_port: actualWebPort,
            wirescope_port: actualWireScopePort,
            local_url: `http://127.0.0.1:${actualWebPort}/`,
            candidates
        };
    };

    const destroyWsEntry = entry => {
        wsConnections.delete(entry);
        if (!entry.socket.destroyed) entry.socket.destroy();
        if (entry.upstream && !entry.upstream.destroyed) entry.upstream.destroy();
    };

    const handleWireScopeRequest = (request, response) => {
        if (!isAllowedHost(request, actualWireScopePort, lanOpen)) {
            return sendJson(response, 403, {error: '接続元が不正です。'});
        }
        if (!['GET', 'HEAD'].includes(request.method)) {
            return sendJson(response, 405, {error: '対応していない操作です。'});
        }
        const pathname = new URL(request.url, `http://127.0.0.1:${actualWireScopePort}`).pathname;
        serveFile(request, response, wireScopeRoot, pathname.slice(1)).catch(error => {
            console.error(`Scratch Local WireScope: ${request.method} ${request.url}: ${error.message}`);
            if (response.headersSent) response.destroy(error);
            else sendJson(response, 500, {error: '処理に失敗しました。起動画面のエラーを確認してください。'});
        });
    };

    const handleUpgrade = (request, socket, head) => {
        if (closed) return rejectUpgrade(socket, 503, 'Service Unavailable');
        let pathname;
        try {
            if (typeof request.url !== 'string' || /[\r\n]/.test(request.url)) {
                return rejectUpgrade(socket, 400, 'Bad Request');
            }
            pathname = new URL(request.url, `http://127.0.0.1:${actualWebPort}`).pathname;
        } catch {
            return rejectUpgrade(socket, 400, 'Bad Request');
        }
        if (pathname !== '/ws') return rejectUpgrade(socket, 404, 'Not Found');
        if (!isAllowedHost(request, actualWebPort, lanOpen)) return rejectUpgrade(socket, 403, 'Forbidden');
        const expectedOrigin = `http://${(request.headers.host || '').toLowerCase()}`;
        if ((request.headers.origin || '').toLowerCase() !== expectedOrigin) {
            return rejectUpgrade(socket, 403, 'Forbidden');
        }
        const upstream = createConnection({host: '127.0.0.1', port: bridgePort});
        const entry = {socket, upstream, isLoopback: isLoopbackAddress(socket.remoteAddress)};
        wsConnections.add(entry);
        const cleanup = () => destroyWsEntry(entry);
        socket.on('error', cleanup);
        socket.on('close', cleanup);
        upstream.on('error', () => {
            rejectUpgrade(socket, 502, 'Bad Gateway');
            cleanup();
        });
        upstream.on('close', cleanup);
        upstream.on('connect', () => {
            if (socket.destroyed || closed) {
                cleanup();
                return;
            }
            const lines = [
                `GET ${request.url} HTTP/1.1`,
                `Host: 127.0.0.1:${bridgePort}`,
                `Origin: http://127.0.0.1:${actualWebPort}`,
                'Upgrade: websocket',
                'Connection: Upgrade'
            ];
            for (const header of WS_FORWARD_HEADERS) {
                const value = request.headers[header];
                if (typeof value === 'string' && !/[\r\n]/.test(value)) {
                    lines.push(`${header}: ${value}`);
                }
            }
            upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
            if (head && head.length > 0) upstream.write(head);
            socket.pipe(upstream);
            upstream.pipe(socket);
        });
    };

    let server;
    let wireScope;
    let url;
    let wireScopeUrl;
    let handle;

    const createMainServer = () => {
        const instance = createServer((request, response) => {
            handle(request, response).catch(error => {
                console.error(`Scratch Local: ${request.method} ${request.url}: ${error.message}`);
                if (response.headersSent) response.destroy(error);
                else sendJson(response, 500, {error: '処理に失敗しました。起動画面のエラーを確認してください。'});
            });
        });
        instance.on('upgrade', handleUpgrade);
        return instance;
    };

    const createWireScopeServer = () => createServer(handleWireScopeRequest);

    const rebindServers = async nextLanOpen => {
        const prevHost = lanOpen ? '0.0.0.0' : '127.0.0.1';
        const nextHost = nextLanOpen ? '0.0.0.0' : '127.0.0.1';
        const prevServer = server;
        const prevWireScope = wireScope;
        const serverClosed = closeForRebind(prevServer);
        const wireScopeClosed = closeForRebind(prevWireScope);
        let nextServer;
        let nextWireScope;
        try {
            nextWireScope = createWireScopeServer();
            nextWireScope.listen(actualWireScopePort, nextHost);
            await once(nextWireScope, 'listening');
            nextServer = createMainServer();
            nextServer.listen(actualWebPort, nextHost);
            await once(nextServer, 'listening');
            server = nextServer;
            wireScope = nextWireScope;
            lanOpen = nextLanOpen;
            if (!nextLanOpen) {
                for (const entry of Array.from(wsConnections)) {
                    if (!entry.isLoopback) destroyWsEntry(entry);
                }
            }
            void serverClosed;
            void wireScopeClosed;
        } catch (error) {
            await Promise.all([closeHttpServer(nextServer), closeHttpServer(nextWireScope)]);
            const rollbackWireScope = createWireScopeServer();
            rollbackWireScope.listen(actualWireScopePort, prevHost);
            await once(rollbackWireScope, 'listening');
            const rollbackServer = createMainServer();
            rollbackServer.listen(actualWebPort, prevHost);
            await once(rollbackServer, 'listening');
            server = rollbackServer;
            wireScope = rollbackWireScope;
            throw error;
        }
    };

    handle = async (request, response) => {
        if (!isAllowedHost(request, actualWebPort, lanOpen)) {
            return sendJson(response, 403, {error: '接続元が不正です。'});
        }
        const isAdmin = isAdminLoopbackRequest(request, actualWebPort);
        const pathname = new URL(request.url, url).pathname;
        if (closed) return sendJson(response, 503, {error: '終了中です。'});

        if (request.method === 'POST' && pathname === '/target') {
            if (!isAdmin || !isAllowedAdminOrigin(request.headers.origin, actualWebPort)) {
                return sendJson(response, 403, {error: '接続元が不正です。'});
            }
            if (request.headers['content-type'] !== 'application/json') {
                return sendJson(response, 415, {error: 'JSONで指定してください。'});
            }
            if (changing) return sendJson(response, 409, {error: '設定を変更中です。'});
            let next;
            try {
                next = validateConnectionTargets(await readJsonBody(request));
            } catch (error) {
                return sendJson(response, error.statusCode || 400, {error: error.message});
            }
            const bridgeOrigins = [url, `http://localhost:${actualWebPort}`];
            changing = true;
            let finishChange;
            changeComplete = new Promise(resolveChange => {
                finishChange = resolveChange;
            });
            try {
                await stopBridge();
                stopBridge = await startBridge(next, bridgeOrigins);
                await writeSettingsAtomic(settingsPath, next, preservedExtra);
                target = next;
                targetSaved = true;
                return sendJson(response, 200, target);
            } catch (error) {
                if (stopBridge) await stopBridge();
                stopBridge = await startBridge(target, bridgeOrigins);
                throw error;
            } finally {
                changing = false;
                finishChange();
                changeComplete = null;
            }
        }

        if (request.method === 'POST' && pathname === '/lan-mode') {
            if (!isAdmin || !isAllowedAdminOrigin(request.headers.origin, actualWebPort)) {
                return sendJson(response, 403, {error: '接続元が不正です。'});
            }
            if (request.headers['content-type'] !== 'application/json') {
                return sendJson(response, 415, {error: 'JSONで指定してください。'});
            }
            if (changing) return sendJson(response, 409, {error: '設定を変更中です。'});
            let nextLanOpen;
            try {
                const parsed = await readJsonBody(request);
                if (
                    !parsed ||
                    typeof parsed !== 'object' ||
                    Array.isArray(parsed) ||
                    Object.keys(parsed).length !== 1 ||
                    typeof parsed.lan_open !== 'boolean'
                ) {
                    throw new Error('lan_openにはtrueまたはfalseを指定してください。');
                }
                nextLanOpen = parsed.lan_open;
            } catch (error) {
                return sendJson(response, error.statusCode || 400, {error: error.message});
            }
            changing = true;
            let finishChange;
            changeComplete = new Promise(resolveChange => {
                finishChange = resolveChange;
            });
            try {
                if (nextLanOpen !== lanOpen) {
                    await rebindServers(nextLanOpen);
                }
                response.setHeader('Connection', 'close');
                return sendJson(response, 200, buildLanStatus());
            } finally {
                changing = false;
                finishChange();
                changeComplete = null;
            }
        }

        if (!['GET', 'HEAD'].includes(request.method)) {
            return sendJson(response, 405, {error: '対応していない操作です。'});
        }

        if (FAVICON_NAMES.has(pathname)) {
            const iconName = pathname.slice(1);
            if (isAdmin) {
                return serveFile(request, response, faviconsDir, iconName);
            }
            return serveFile(request, response, scratchRoot, `static/${iconName}`);
        }
        if (pathname === '/target') {
            if (!isAdmin) return sendJson(response, 403, {error: '接続元が不正です。'});
            return sendJson(response, 200, {...target, saved: targetSaved});
        }
        if (pathname === '/lan-status') {
            if (!isAdmin) return sendJson(response, 403, {error: '接続元が不正です。'});
            return sendJson(response, 200, buildLanStatus());
        }
        if (ADMIN_STATIC_PATHS.has(pathname)) {
            if (!isAdmin) return sendJson(response, 403, {error: '接続元が不正です。'});
            return serveFile(request, response, appDir, pathname.slice(1));
        }
        if (pathname === '/identity.json') {
            return sendJson(response, 200, JSON.parse(await readFile(join(root, 'data/identity.json'))));
        }
        if (pathname === '/editor-tab.mjs') {
            return serveFile(request, response, appDir, 'editor-tab.mjs');
        }
        if (pathname === '/editor/mc-remote-runtime-config.json') {
            if (lanOpen) {
                const reqHost = request.headers.host;
                const reqHostname = new URL(`http://${reqHost}`).hostname;
                return sendJson(response, 200, {
                    schema_version: 2,
                    connection_enabled: true,
                    lan_http_mode: true,
                    bridge_url: `ws://${reqHost}/ws`,
                    wirescope_url: `http://${reqHostname}:${actualWireScopePort}/`,
                    default_target_id: target.default_target_id,
                    connection_targets: target.targets,
                    storage_persist_enabled: true
                });
            }
            return sendJson(response, 200, {
                schema_version: 2,
                connection_enabled: true,
                bridge_url: `ws://127.0.0.1:${bridgePort}`,
                wirescope_url: wireScopeUrl,
                default_target_id: target.default_target_id,
                connection_targets: target.targets,
                storage_persist_enabled: true
            });
        }
        if (pathname === '/') {
            if (!isAdmin) {
                response.writeHead(302, {
                    'Location': '/editor/?extension=mcremote',
                    'Cache-Control': 'no-store'
                });
                return response.end();
            }
            response.writeHead(200, {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store'
            });
            if (request.method === 'HEAD') return response.end();
            return response.end(page);
        }
        if (!pathname.startsWith('/editor/')) return sendJson(response, 404, {error: '見つかりません。'});
        return serveFile(request, response, scratchRoot, pathname.slice('/editor/'.length));
    };

    server = createMainServer();
    server.listen(webPort, '127.0.0.1');
    await once(server, 'listening');
    actualWebPort = server.address().port;
    url = `http://127.0.0.1:${actualWebPort}`;
    const close = async () => {
        if (closed) return;
        closed = true;
        for (const entry of Array.from(wsConnections)) destroyWsEntry(entry);
        if (changeComplete) await changeComplete;
        if (stopBridge) await stopBridge();
        await Promise.all([closeHttpServer(server), closeHttpServer(wireScope)]);
    };
    try {
        wireScope = createWireScopeServer();
        wireScope.listen(wireScopePort, '127.0.0.1');
        await once(wireScope, 'listening');
        actualWireScopePort = wireScope.address().port;
        wireScopeUrl = `http://127.0.0.1:${actualWireScopePort}/`;
        stopBridge = await startBridge(target, [url, `http://localhost:${actualWebPort}`]);
    } catch (error) {
        await close();
        throw error;
    }
    const openUrls = savedTarget ? [`${url}/?scratch=opening`, `${url}/editor/?extension=mcremote`] : [url];
    return {url, openUrls, close};
};

export const browserCommands = (platform, urls) => {
    if (platform === 'darwin') return [['open', urls]];
    if (platform === 'win32') {
        // cmd's start command opens URLs with the user's default browser.
        return urls.map(url => ['cmd.exe', ['/d', '/c', `start "" "${url}"`]]);
    }
    return urls.map(url => ['xdg-open', [url]]);
};

export const runBridge = async ({root, port, target, origins, onExit}) => {
    const probe = createTcpServer();
    probe.listen(port, '127.0.0.1');
    await once(probe, 'listening');
    await new Promise(resolveClose => probe.close(resolveClose));
    const targetsFile = join(root, 'bridge-targets.json');
    await writeFile(targetsFile, `${JSON.stringify(target, null, 2)}\n`, {mode: 0o600});
    const child = spawn(process.execPath, [join(root, 'bridge/dist/main.js')], {
        cwd: join(root, 'bridge'),
        stdio: ['ignore', 'inherit', 'inherit'],
        env: {
            ...Object.fromEntries(Object.entries(process.env).filter(([key]) =>
                !['BRIDGE_SANDBOX_ALLOWLIST', 'BRIDGE_DEFAULT_SANDBOX', 'BRIDGE_SANDBOX_PORT'].includes(key))),
            BRIDGE_WS_HOST: '127.0.0.1',
            BRIDGE_WS_PORT: String(port),
            BRIDGE_ORIGIN_ALLOWLIST: origins.join(','),
            BRIDGE_TARGETS_FILE: targetsFile
        }
    });
    let stopped = false;
    let failed;
    child.on('error', error => {
        failed = error;
    });
    child.on('exit', (code, signal) => {
        if (!stopped) {
            failed = new Error(`Bridgeが停止しました（code=${code}, signal=${signal}）。`);
            onExit(failed);
        }
    });
    const stop = async () => {
        if (stopped) return;
        stopped = true;
        if (child.exitCode !== null || child.signalCode !== null || failed) return;
        const exit = once(child, 'exit');
        child.kill('SIGTERM');
        const force = setTimeout(() => child.kill('SIGKILL'), 2000);
        try {
            await exit;
        } finally {
            clearTimeout(force);
        }
    };
    try {
        for (let attempt = 0; attempt < 100; attempt++) {
            if (failed) throw failed;
            const ready = await new Promise(resolveReady => {
                const socket = createConnection({host: '127.0.0.1', port});
                socket.once('connect', () => {
                    socket.destroy();
                    resolveReady(true);
                });
                socket.once('error', () => {
                    socket.destroy();
                    resolveReady(false);
                });
            });
            if (ready) return stop;
            await new Promise(resolveWait => setTimeout(resolveWait, 50));
        }
        throw new Error('Bridgeの起動を確認できませんでした。');
    } catch (error) {
        await stop();
        throw error;
    }
};

const main = async () => {
    let local;
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const webPort = Number(process.env.MCREMOTE_LOCAL_WEB_PORT || 8601);
    const bridgePort = Number(process.env.MCREMOTE_LOCAL_BRIDGE_PORT || 8602);
    const wireScopePort = Number(process.env.MCREMOTE_LOCAL_WIRESCOPE_PORT || 8603);
    const ports = [webPort, bridgePort, wireScopePort];
    for (const port of ports) {
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new Error('localhostのポートは1〜65535の整数を指定してください。');
        }
    }
    if (new Set(ports).size !== ports.length) {
        throw new Error('Scratch、Bridge、WireScopeには別のポートを指定してください。');
    }
    await access(join(root, 'data/identity.json'));
    const server = await createLocalServer({
        root,
        webPort,
        bridgePort,
        wireScopePort,
        startBridge: (target, origins) =>
            runBridge({
                root: join(root, 'data'),
                port: bridgePort,
                target,
                origins,
                onExit: error => {
                    console.error(`Scratch Local: ${error.message}`);
                    process.exitCode = 1;
                    if (local) {
                        void local
                            .close()
                            .catch(problem =>
                                console.error(`Scratch Local: 終了できません: ${problem.message}`)
                            );
                    }
                }
            })
    });
    local = server;
    console.log(`mc-remote Scratch: ${server.url}/editor/?extension=mcremote\n` +
        `接続先の設定: ${server.url}/\n` +
        'この画面を開いたまま使ってください。終了するにはCtrl+Cを押します。');
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.once(signal, () => {
            void server
                .close()
                .catch(error => console.error(`Scratch Local: 終了できません: ${error.message}`));
        });
    }
    if (process.argv.includes('--open')) {
        for (const [command, args] of browserCommands(process.platform, server.openUrls)) {
            try {
                const browser = spawn(command, args, {
                    stdio: 'ignore',
                    windowsVerbatimArguments: process.platform === 'win32'
                });
                await once(browser, 'spawn');
                browser.unref();
            } catch (error) {
                console.warn(`Scratch Local: ${command}: ${error.message}; ` +
                    `${server.url}/をブラウザで開いてください。`);
            }
        }
    }
};
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    main().catch(error => {
        console.error(`Scratch Local: 起動できません: ${error.message}`);
        process.exitCode = 1;
    });
}
