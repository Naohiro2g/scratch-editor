import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
    detectLanIpv4Candidates,
    isLikelyVirtualInterface,
    isLoopbackAddress,
    listLocalIpv4Addresses
} from './lan-network.mjs';
import {encodeQrMatrix, generateQrSvg} from './qr-svg.mjs';

test('isLoopbackAddress handles IPv4, IPv6, and IPv4-mapped loopback addresses', () => {
    for (const addr of ['127.0.0.1', '127.0.1.1', '::1', '::ffff:127.0.0.1', '::FFFF:127.255.255.254']) {
        assert.equal(isLoopbackAddress(addr), true, addr);
    }
    for (const addr of ['192.168.1.10', '::ffff:192.168.1.10', '10.0.0.2', '', null, void 0]) {
        assert.equal(isLoopbackAddress(addr), false, String(addr));
    }
});

test('detectLanIpv4Candidates excludes virtual interfaces when a physical NIC exists', () => {
    const interfaces = {
        lo: [{address: '127.0.0.1', family: 'IPv4', internal: true}],
        docker0: [{address: '172.17.0.1', family: 'IPv4', internal: false}],
        veth1234: [{address: '172.18.0.2', family: 'IPv4', internal: false}],
        tailscale0: [{address: '100.64.0.1', family: 'IPv4', internal: false}],
        wsl0: [{address: '172.24.16.1', family: 'IPv4', internal: false}],
        en0: [
            {address: '169.254.1.2', family: 'IPv4', internal: false},
            {address: '10.0.0.5', family: 'IPv4', internal: false}
        ],
        wlan0: [{address: '192.168.10.25', family: 'IPv4', internal: false}]
    };
    const candidates = detectLanIpv4Candidates(interfaces);
    assert.deepEqual(candidates, [
        {ip: '192.168.10.25', interfaceName: 'wlan0', isVirtual: false},
        {ip: '10.0.0.5', interfaceName: 'en0', isVirtual: false}
    ]);
    assert.equal(isLikelyVirtualInterface('vEthernet (WSL)'), true);
    assert.equal(isLikelyVirtualInterface('Wi-Fi'), false);
    assert.equal(listLocalIpv4Addresses(interfaces).has('172.17.0.1'), true);
    assert.equal(listLocalIpv4Addresses(interfaces).has('127.0.0.1'), false);
});

test('detectLanIpv4Candidates falls back to virtual interfaces if no physical IPv4 exists', () => {
    const candidates = detectLanIpv4Candidates({
        docker0: [{address: '172.17.0.1', family: 'IPv4', internal: false}]
    });
    assert.deepEqual(candidates, [{ip: '172.17.0.1', interfaceName: 'docker0', isVirtual: true}]);
});

test('QR encoder produces valid ISO/IEC 18004 finder patterns, dark module, and SVG across versions 1..6', () => {
    const payloads = [
        'http://1.2.3.4',
        'http://192.168.1.25:8601/',
        'http://192.168.100.200:8601/editor/?extension=mcremote',
        'x'.repeat(106)
    ];
    for (const payload of payloads) {
        const matrix = encodeQrMatrix(payload);
        const size = matrix.length;
        assert.ok(size >= 21 && size <= 41 && (size - 17) % 4 === 0, `valid matrix size ${size}`);
        assert.equal(matrix[0][0], true);
        assert.equal(matrix[0][6], true);
        assert.equal(matrix[6][0], true);
        assert.equal(matrix[3][3], true);
        assert.equal(matrix[1][1], false);
        assert.equal(matrix[size - 8][8], true);
        const svg = generateQrSvg(payload, 2);
        const expectedView = size + 4;
        assert.ok(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${expectedView} ${expectedView}"`));
        assert.ok(svg.includes('<path fill="#000000" d="M'));
    }
    assert.throws(() => encodeQrMatrix('x'.repeat(107)), /too long/);
});
