import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import {setupPage} from './setup.mjs';
import {trackEditor} from './editor-tab.mjs';
import {generateQrSvg} from './qr-svg.mjs';

const page = await readFile(new URL('./setup.html', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

const setup = async (t, {opening = false, blocked = false, failSave = false, saved = false} = {}) => {
    const listeners = new Set();
    class Channel {
        constructor () {
            listeners.add(this);
        }
        postMessage (data) {
            for (const listener of listeners) {
                if (listener !== this) queueMicrotask(() => listener.onmessage?.({data}));
            }
        }
        close () {
            listeners.delete(this);
        }
    }
    const dom = new JSDOM(page, {url: `http://127.0.0.1:8601/${opening ? '?scratch=opening' : ''}`});
    const {window} = dom;
    window.BroadcastChannel = Channel;
    Object.defineProperty(window, 'crypto', {value: webcrypto});
    const calls = [];
    let lanOpen = false;
    let releaseSave;
    const save = new Promise(resolve => {
        releaseSave = resolve;
    });
    const lanPayload = () => ({
        lan_open: lanOpen,
        bind_host: lanOpen ? '0.0.0.0' : '127.0.0.1',
        web_port: 8601,
        wirescope_port: 8603,
        local_url: 'http://127.0.0.1:8601/',
        candidates: [{
            ip: '192.168.1.25',
            interface_name: 'wlan0',
            is_virtual: false,
            web_url: 'http://192.168.1.25:8601/',
            wirescope_url: 'http://192.168.1.25:8603/',
            qr_svg: generateQrSvg('http://192.168.1.25:8601/')
        }]
    });
    window.fetch = async (url, options) => {
        calls.push({url, options});
        if (!options) {
            if (url === '/identity.json') return {json: async () => ({version: '2320.0.0b10'})};
            if (url === '/lan-status') return {json: async () => lanPayload()};
            return {json: async () => ({schema_version: 1,
                default_target_id: 'minecraft',
                targets: [
                    {id: 'minecraft', label: 'Minecraft', host: 'minecraft.local', port: 25575},
                    {id: 'unity', label: '.NET箱庭', host: '127.0.0.1', port: 25585}
                ],
                saved})};
        }
        if (url === '/lan-mode') {
            lanOpen = JSON.parse(options.body).lan_open;
            return {ok: true, json: async () => lanPayload()};
        }
        await save;
        return {ok: !failSave, json: async () => (failSave ? {error: '保存できません。'} : {})};
    };
    let opens = 0;
    let focused = 0;
    const child = {closed: false,
        location: {href: ''},
        focus: () => focused++,
        close () {
            this.closed = true;
        }};
    window.open = url => {
        opens++;
        child.location.href = url;
        return blocked ? null : child;
    };
    const ready = setupPage(window);
    await ready;
    t.after(() => window.close());
    const form = window.document.getElementById('target');
    const saveButton = window.document.getElementById('save-target');
    const openButton = window.document.getElementById('open-scratch');
    const submit = () => form.dispatchEvent(new window.Event('submit', {cancelable: true}));
    const open = () => openButton.click();
    const editor = () => {
        const other = new JSDOM('<h1>Scratch</h1>', {url: 'http://127.0.0.1:8601/editor/'});
        Object.defineProperty(other.window, 'crypto', {value: webcrypto});
        other.window.BroadcastChannel = Channel;
        other.window.focus = () => focused++;
        trackEditor(other.window);
        t.after(() => other.window.close());
        return other.window;
    };
    return {window,
        calls,
        releaseSave,
        child,
        saveButton,
        openButton,
        submit,
        open,
        editor,
        opens: () => opens,
        focused: () => focused};
};

test('saves a target once and opens Scratch only after saving', async t => {
    const fixture = await setup(t);
    assert.equal(fixture.window.document.getElementById('version').textContent, 'mc-remote Scratch 2320.0.0b10');
    assert.equal(fixture.window.document.querySelectorAll('#target-list fieldset').length, 2);
    assert.equal(fixture.openButton.disabled, true);
    fixture.submit();
    fixture.submit();
    assert.equal(fixture.opens(), 0);
    assert.equal(fixture.saveButton.disabled, true);
    assert.equal(fixture.calls.filter(call => call.options).length, 1);
    fixture.releaseSave();
    await flush();
    assert.equal(fixture.openButton.disabled, false);
    fixture.open();
    assert.equal(fixture.opens(), 1);
    assert.equal(fixture.child.location.href, '/editor/?extension=mcremote');
    fixture.editor();
    await flush();
    fixture.open();
    assert.equal(fixture.opens(), 1);
    assert.equal(fixture.focused(), 1);
    assert.equal(fixture.calls.filter(call => call.options).length, 1);
});

test('adds a third target with a stable ID and allows selecting a default', async t => {
    const {window} = await setup(t);
    const document = window.document;
    document.getElementById('add-target').click();
    const rows = document.querySelectorAll('#target-list fieldset');
    assert.equal(rows.length, 3);
    const id = rows[2].dataset.id;
    assert.match(id, /^target-/);
    assert.equal(document.activeElement, rows[2].querySelector('[data-field="label"]'));
    assert.equal(document.getElementById('add-target').compareDocumentPosition(rows[0]) &
        window.Node.DOCUMENT_POSITION_FOLLOWING, window.Node.DOCUMENT_POSITION_FOLLOWING);
    rows[2].querySelector('[data-field="label"]').value = '教室';
    const host = rows[2].querySelector('[data-field="host"]');
    host.value = 'classroom.example';
    host.dispatchEvent(new window.Event('input'));
    assert.equal(rows[2].dataset.id, id);
    rows[2].querySelector('input[type="radio"]').click();
    assert.equal(document.querySelector('input[name="default-target"]:checked').value, id);
    rows[2].querySelector('.remove-target').click();
    assert.equal(document.querySelectorAll('#target-list fieldset').length, 2);
    assert.equal(document.querySelector('input[name="default-target"]:checked').value, 'minecraft');
});

test('editing a saved target requires another save before Scratch can open', async t => {
    const fixture = await setup(t, {saved: true});
    assert.equal(fixture.openButton.disabled, false);
    const host = fixture.window.document.querySelector('[data-field="host"]');
    host.value = 'another.local';
    host.dispatchEvent(new fixture.window.Event('input'));
    assert.equal(fixture.openButton.disabled, true);
    assert.equal(fixture.saveButton.disabled, false);
});

test('recognizes an editor opened by the launcher, returns to it, and unlocks settings when closed', async t => {
    const fixture = await setup(t, {opening: true, saved: true});
    const status = fixture.window.document.getElementById('scratch-status');
    assert.equal(fixture.openButton.disabled, true);
    assert.equal(status.textContent, 'Scratchを開いています。開いたタブを確認してください。');
    const editor = fixture.editor();
    await flush();
    assert.equal(fixture.openButton.textContent, 'Scratchに戻る');
    assert.equal(fixture.window.document.querySelector('[data-field="host"]').readOnly, true);
    assert.equal(status.textContent,
        'いずれかのタブでScratchが既に開いています。接続先を変えるときは、Scratchのタブを閉じてください。');
    assert.equal(status.classList.contains('editor-open'), true);
    fixture.open();
    await flush();
    assert.equal(fixture.opens(), 0);
    assert.equal(fixture.focused(), 1);
    editor.dispatchEvent(new editor.Event('pagehide'));
    await flush();
    assert.equal(fixture.openButton.textContent, '改造版のScratchを開く');
    assert.equal(fixture.window.document.querySelector('[data-field="host"]').readOnly, false);
    assert.equal(status.classList.contains('editor-open'), false);
    assert.equal(fixture.calls.length, 3);
});

test('shows a blocked popup without saving or restarting Bridge', async t => {
    const fixture = await setup(t, {blocked: true, saved: true});
    fixture.open();
    await flush();
    assert.match(fixture.window.document.getElementById('error').textContent, /ポップアップ/);
    assert.equal(fixture.calls.length, 3);
    assert.equal(fixture.openButton.disabled, false);
});

test('leaves Scratch closed on a save error and allows another attempt', async t => {
    const fixture = await setup(t, {failSave: true});
    fixture.submit();
    fixture.releaseSave();
    await flush();
    assert.equal(fixture.opens(), 0);
    assert.equal(fixture.window.document.getElementById('error').textContent, '保存できません。');
    assert.equal(fixture.saveButton.disabled, false);
    assert.equal(fixture.openButton.disabled, true);
});

test('toggles LAN mode ON to display QR SVG, LAN URL, and HTTP limitations, then OFF again', async t => {
    const {window} = await setup(t, {saved: true});
    const document = window.document;
    const toggle = document.getElementById('toggle-lan');
    const openPanel = document.getElementById('lan-open-panel');
    const closedPanel = document.getElementById('lan-closed-panel');
    assert.equal(openPanel.classList.contains('hidden'), true);
    assert.equal(closedPanel.classList.contains('hidden'), false);
    assert.equal(toggle.textContent, 'LANに公開する');
    toggle.click();
    await flush();
    assert.equal(openPanel.classList.contains('hidden'), false);
    assert.equal(closedPanel.classList.contains('hidden'), true);
    assert.equal(toggle.textContent, 'このPCのみに戻す');
    assert.equal(document.getElementById('lan-url').textContent, 'http://192.168.1.25:8601/');
    assert.ok(document.getElementById('lan-qr').querySelector('svg'));
    const notice = openPanel.textContent;
    for (const term of ['カメラ', 'マイク', '音声認識', 'navigator.clipboard', 'storage.persist()',
        'File System Access API', '.sb3']) {
        assert.ok(notice.includes(term), `notice mentions ${term}`);
    }
    toggle.click();
    await flush();
    assert.equal(openPanel.classList.contains('hidden'), true);
    assert.equal(closedPanel.classList.contains('hidden'), false);
});

test('trackEditor works on non-secure HTTP origins without crypto.randomUUID', t => {
    const dom = new JSDOM('<h1>Scratch</h1>', {url: 'http://192.168.1.25:8601/editor/'});
    const {window} = dom;
    t.after(() => window.close());
    const messages = [];
    window.BroadcastChannel = class {
        postMessage (data) {
            messages.push(data);
        }
    };
    Object.defineProperty(window, 'crypto', {
        value: {getRandomValues: bytes => webcrypto.getRandomValues(bytes)}
    });
    assert.equal(typeof window.crypto.randomUUID, 'undefined');
    assert.doesNotThrow(() => trackEditor(window));
    assert.equal(messages.length, 1);
    assert.equal(messages[0].type, 'opened');
    assert.match(messages[0].id, /^[0-9a-f]{32}$/);
    window.dispatchEvent(new window.Event('pagehide'));
    assert.equal(messages[1].type, 'closed');
    assert.equal(messages[1].id, messages[0].id);
});
