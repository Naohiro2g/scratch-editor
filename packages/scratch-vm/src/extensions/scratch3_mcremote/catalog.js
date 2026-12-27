let TextEncoderImplementation;
if (typeof TextEncoder === 'undefined') {
    TextEncoderImplementation = require('text-encoding').TextEncoder;
} else {
    TextEncoderImplementation = TextEncoder;
}

const DATABASE_NAME = 'mcremote-catalogs-v1';
const DATABASE_VERSION = 1;
const CATALOG_STORE = 'catalogs';
const RESOURCE_ID_PATTERN = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

const CatalogStatus = {
    NOT_ACQUIRED: 'not_acquired',
    CURRENT: 'current',
    UNAVAILABLE: 'unavailable'
};

const CatalogSource = {
    CACHE: 'cache',
    NETWORK: 'network'
};

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const catalogError = (message, reason) => {
    const error = new Error(message);
    error.reason = reason;
    return error;
};

/**
 * Serialize a JSON value with recursively sorted object keys and compact separators.
 * Arrays retain their wire order.
 * @param {unknown} value JSON value to serialize.
 * @returns {string} canonical JSON.
 */
const canonicalStringify = value => {
    if (Array.isArray(value)) {
        return `[${value.map(canonicalStringify).join(',')}]`;
    }
    if (isObject(value)) {
        return `{${Object.keys(value).sort()
            .map(key => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`)
            .join(',')}}`;
    }
    return JSON.stringify(value);
};

const SHA256_H0 = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
];

const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

const rotr = (value, bits) => (value >>> bits) | (value << (32 - bits));

/**
 * Pure-JS FIPS 180-4 SHA-256 fallback used when Web Crypto subtle digest is unavailable (e.g. plain HTTP LAN).
 * @param {Uint8Array} bytes UTF-8 input bytes.
 * @returns {string} lower-case SHA-256 hex digest.
 */
const sha256BytesHex = bytes => {
    const bitLength = bytes.length * 8;
    const totalWords = ((bytes.length + 9 + 63) >> 6) << 4;
    const padded = new Uint8Array(totalWords * 4);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000), false);
    view.setUint32(padded.length - 4, bitLength >>> 0, false);

    let h0 = SHA256_H0[0];
    let h1 = SHA256_H0[1];
    let h2 = SHA256_H0[2];
    let h3 = SHA256_H0[3];
    let h4 = SHA256_H0[4];
    let h5 = SHA256_H0[5];
    let h6 = SHA256_H0[6];
    let h7 = SHA256_H0[7];
    const w = new Uint32Array(64);

    for (let offset = 0; offset < padded.length; offset += 64) {
        for (let i = 0; i < 16; i++) {
            w[i] = view.getUint32(offset + (i * 4), false);
        }
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let a = h0;
        let b = h1;
        let c = h2;
        let d = h3;
        let e = h4;
        let f = h5;
        let g = h6;
        let h = h7;
        for (let i = 0; i < 64; i++) {
            const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (s0 + maj) >>> 0;
            h = g;
            g = f;
            f = e;
            e = (d + temp1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) >>> 0;
        }
        h0 = (h0 + a) >>> 0;
        h1 = (h1 + b) >>> 0;
        h2 = (h2 + c) >>> 0;
        h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0;
        h5 = (h5 + f) >>> 0;
        h6 = (h6 + g) >>> 0;
        h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
        .map(word => (word >>> 0).toString(16).padStart(8, '0'))
        .join('');
};

/**
 * @param {string} value UTF-8 input.
 * @returns {Promise<string>} lower-case SHA-256 hex digest.
 */
const sha256Hex = value => {
    const bytes = new TextEncoderImplementation().encode(value);
    if (typeof crypto !== 'undefined' && crypto && crypto.subtle && typeof crypto.subtle.digest === 'function') {
        return crypto.subtle.digest('SHA-256', bytes).then(digest =>
            Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
        );
    }
    return Promise.resolve(sha256BytesHex(bytes));
};

const scalarType = value => {
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'number' && Number.isFinite(value)) return 'number';
    if (typeof value === 'string') return 'string';
    return null;
};

const scalarKey = value => `${scalarType(value)}:${JSON.stringify(value)}`;

const validateBlockEntry = entry => {
    if (!isObject(entry) || !isObject(entry.states) || !isObject(entry.default_state)) return false;
    const stateKeys = Object.keys(entry.states).sort();
    const defaultKeys = Object.keys(entry.default_state).sort();
    if (stateKeys.length !== defaultKeys.length || stateKeys.some((key, index) => key !== defaultKeys[index])) {
        return false;
    }
    return stateKeys.every(key => {
        const allowed = entry.states[key];
        if (!Array.isArray(allowed) || allowed.length === 0) return false;
        const type = scalarType(allowed[0]);
        if (!type || allowed.some(value => scalarType(value) !== type)) return false;
        const uniqueValues = new Set(allowed.map(scalarKey));
        if (uniqueValues.size !== allowed.length) return false;
        return scalarType(entry.default_state[key]) === type &&
            uniqueValues.has(scalarKey(entry.default_state[key]));
    });
};

const validateResourceMap = (resources, validateEntry) => isObject(resources) &&
    Object.keys(resources).every(id => RESOURCE_ID_PATTERN.test(id) && validateEntry(resources[id]));

const catalogBody = result => ({
    block: result.block,
    entity: result.entity,
    particle: result.particle
});

/**
 * Validate a catalog response against the hash advertised by hello.
 * Unknown fields are retained and included in the canonical body only when
 * they are nested below block/entity/particle, matching the wire hash contract.
 * @param {object} result catalog.get result.
 * @param {string} expectedHash hash advertised by hello.
 * @param {function(string): Promise<string>} [digest] SHA-256 implementation.
 * @returns {Promise<object>} the validated result.
 */
const validateCatalogResult = (result, expectedHash, digest = sha256Hex) => {
    const normalizedExpectedHash = typeof expectedHash === 'string' ? expectedHash.toLowerCase() : '';
    const resultHash = result && typeof result.catalogHash === 'string' ? result.catalogHash.toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(normalizedExpectedHash) || resultHash !== normalizedExpectedHash) {
        return Promise.reject(catalogError('Catalog hash does not match hello', 'catalog_hash_mismatch'));
    }
    if (
        !validateResourceMap(result.block, validateBlockEntry) ||
        !validateResourceMap(result.entity, isObject) ||
        !validateResourceMap(result.particle, isObject)
    ) {
        return Promise.reject(catalogError('Catalog response has an invalid schema', 'invalid_catalog'));
    }
    return digest(canonicalStringify(catalogBody(result))).then(actualHash => {
        if (actualHash.toLowerCase() !== normalizedExpectedHash) {
            throw catalogError('Catalog content does not match its hash', 'catalog_hash_mismatch');
        }
        return result;
    });
};

/**
 * Use the short input form only for Minecraft's special default namespace.
 * @param {string} id fully-qualified catalog block id.
 * @returns {string} picker input form.
 */
const pickerBlockId = id => (
    id.indexOf('minecraft:') === 0 ? id.slice('minecraft:'.length) : id
);

class IndexedDBCatalogCache {
    constructor (databaseFactory) {
        this._databaseFactory = databaseFactory || (typeof indexedDB === 'undefined' ? null : indexedDB);
        this._databasePromise = null;
    }

    _open () {
        if (!this._databaseFactory) return Promise.resolve(null);
        if (this._databasePromise) return this._databasePromise;
        this._databasePromise = new Promise((resolve, reject) => {
            const request = this._databaseFactory.open(DATABASE_NAME, DATABASE_VERSION);
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains(CATALOG_STORE)) {
                    request.result.createObjectStore(CATALOG_STORE);
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('Unable to open catalog cache'));
        });
        return this._databasePromise;
    }

    get (catalogHash) {
        return this._open().then(database => {
            if (!database) return null;
            return new Promise((resolve, reject) => {
                const request = database.transaction(CATALOG_STORE, 'readonly')
                    .objectStore(CATALOG_STORE)
                    .get(catalogHash);
                request.onsuccess = () => resolve(request.result || null);
                request.onerror = () => reject(request.error || new Error('Unable to read catalog cache'));
            });
        });
    }

    set (catalogHash, catalog) {
        return this._open().then(database => {
            if (!database) return false;
            return new Promise((resolve, reject) => {
                const transaction = database.transaction(CATALOG_STORE, 'readwrite');
                transaction.objectStore(CATALOG_STORE).put(catalog, catalogHash);
                transaction.oncomplete = () => resolve(true);
                transaction.onerror = () => reject(transaction.error || new Error('Unable to write catalog cache'));
                transaction.onabort = () => reject(transaction.error || new Error('Catalog cache write was aborted'));
            });
        });
    }
}

module.exports = {
    CatalogSource,
    CatalogStatus,
    IndexedDBCatalogCache,
    canonicalStringify,
    pickerBlockId,
    sha256BytesHex,
    sha256Hex,
    validateCatalogResult
};
