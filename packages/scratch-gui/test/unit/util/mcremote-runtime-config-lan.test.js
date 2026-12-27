/**
 * @jest-environment-options {"url": "http://192.168.1.25:8601/editor/"}
 */
jest.mock('@scratch/scratch-vm', () => ({MCREMOTE_CLIENT_VERSION: '2400.2.0'}), {virtual: true});

const validLanConfig = require('../../../contracts/runtime-config/fixtures/valid-v2-lan-http.json');

const productValue = {
    schema_version: 1,
    homepage_url: 'https://mc-remote.com/',
    notices: []
};

describe('McRemote runtime config on non-loopback HTTP LAN origin', () => {
    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn(url => Promise.resolve({
            ok: true,
            json: () => Promise.resolve(url.includes('mc-remote-product-config.json') ? productValue : validLanConfig)
        }));
    });

    afterEach(() => {
        delete global.fetch;
    });

    test('loads valid-v2-lan-http fixture end-to-end on http://192.168.1.25:8601/editor/', async () => {
        const {loadMcRemoteRuntimeConfig} = require('../../../src/lib/mcremote-runtime-config.js');
        await expect(loadMcRemoteRuntimeConfig()).resolves.toMatchObject({
            connectionEnabled: true,
            targetRouting: 'id',
            bridgeUrl: 'ws://192.168.1.25:8601/ws',
            wireScopeUrl: 'http://192.168.1.25:8603/',
            defaultSandbox: 'unity',
            storagePersistEnabled: true
        });
    });

    test('fails closed when lan_http_mode is absent on non-loopback HTTP origin', async () => {
        const withoutFlag = {...validLanConfig};
        delete withoutFlag.lan_http_mode;
        global.fetch.mockImplementation(url => Promise.resolve({
            ok: true,
            json: () => Promise.resolve(url.includes('mc-remote-product-config.json') ? productValue : withoutFlag)
        }));
        const log = require('../../../src/lib/log.js').default;
        const warn = jest.spyOn(log, 'warn').mockImplementation(() => {});
        const {loadMcRemoteRuntimeConfig} = require('../../../src/lib/mcremote-runtime-config.js');

        await expect(loadMcRemoteRuntimeConfig()).resolves.toMatchObject({connectionEnabled: false});
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});
