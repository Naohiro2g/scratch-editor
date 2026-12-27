import os from 'node:os';

const VIRTUAL_PREFIXES = [
    'docker', 'br-', 'veth', 'virbr', 'wsl', 'vboxnet', 'vmnet',
    'tailscale', 'tun', 'tap', 'utun', 'wg', 'zt', 'ham', 'lo'
];

const VIRTUAL_KEYWORDS = [
    'vethernet', 'virtualbox', 'vmware', 'hyper-v', 'wsl', 'loopback',
    'tailscale', 'zerotier', 'wireguard', 'npcap'
];

export const normalizeIpAddress = address => {
    if (typeof address !== 'string') return '';
    const trimmed = address.trim().toLowerCase();
    return trimmed.startsWith('::ffff:') ? trimmed.slice('::ffff:'.length) : trimmed;
};

export const isLoopbackAddress = address => {
    const normalized = normalizeIpAddress(address);
    if (normalized === '::1') return true;
    const parts = normalized.split('.');
    if (parts.length !== 4) return false;
    const nums = parts.map(part => Number(part));
    return nums[0] === 127 && nums.every(num => Number.isInteger(num) && num >= 0 && num <= 255);
};

export const isLikelyVirtualInterface = (name, description = '') => {
    const n = (name || '').trim().toLowerCase();
    const d = (description || '').trim().toLowerCase();
    if (VIRTUAL_PREFIXES.some(prefix => n.startsWith(prefix))) return true;
    return VIRTUAL_KEYWORDS.some(keyword => n.includes(keyword) || d.includes(keyword));
};

const isIpv4Entry = entry => entry && (entry.family === 'IPv4' || entry.family === 4);

const addressPriority = ip => {
    const parts = ip.split('.').map(part => Number(part));
    if (parts.length !== 4 || parts.some(num => !Number.isInteger(num))) return 9;
    if (parts[0] === 192 && parts[1] === 168) return 0;
    if (parts[0] === 10) return 1;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return 2;
    return 3;
};

const collectIpv4Candidates = interfaces => {
    const all = [];
    const seen = new Set();
    for (const [interfaceName, entries] of Object.entries(interfaces || {})) {
        if (!Array.isArray(entries)) continue;
        const isVirtual = isLikelyVirtualInterface(interfaceName);
        for (const entry of entries) {
            if (!isIpv4Entry(entry) || entry.internal) continue;
            const ip = normalizeIpAddress(entry.address);
            if (!ip || ip === '0.0.0.0') continue;
            const parts = ip.split('.').map(part => Number(part));
            if (parts.length !== 4 || parts.some(num => !Number.isInteger(num) || num < 0 || num > 255)) continue;
            if (parts[0] === 127) continue;
            if (parts[0] === 169 && parts[1] === 254) continue;
            if (!seen.has(ip)) {
                seen.add(ip);
                all.push({ip, interfaceName, isVirtual});
            }
        }
    }
    return all;
};

export const detectLanIpv4Candidates = (interfaces = os.networkInterfaces()) => {
    const all = collectIpv4Candidates(interfaces);
    const hasNonVirtual = all.some(candidate => !candidate.isVirtual);
    const filtered = hasNonVirtual ? all.filter(candidate => !candidate.isVirtual) : all;
    return filtered.sort((a, b) => {
        const virtualDiff = (a.isVirtual ? 1 : 0) - (b.isVirtual ? 1 : 0);
        if (virtualDiff !== 0) return virtualDiff;
        const priorityDiff = addressPriority(a.ip) - addressPriority(b.ip);
        if (priorityDiff !== 0) return priorityDiff;
        const nameDiff = a.interfaceName.toLowerCase().localeCompare(b.interfaceName.toLowerCase());
        if (nameDiff !== 0) return nameDiff;
        return a.ip.localeCompare(b.ip);
    });
};

export const listLocalIpv4Addresses = (interfaces = os.networkInterfaces()) => {
    const addresses = new Set();
    for (const entries of Object.values(interfaces || {})) {
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
            if (!isIpv4Entry(entry) || entry.internal) continue;
            const ip = normalizeIpAddress(entry.address);
            if (ip && ip !== '0.0.0.0' && !isLoopbackAddress(ip)) addresses.add(ip);
        }
    }
    return addresses;
};
