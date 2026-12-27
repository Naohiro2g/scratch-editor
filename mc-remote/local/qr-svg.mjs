// Pure-JS, zero-dependency ISO/IEC 18004 QR Code SVG generator (Byte mode, ECC Level M, Versions 1..6).
const SPECS = [
    {version: 1, totalDataCodewords: 16, ecCodewordsPerBlock: 10, numBlocks: 1, remainderBits: 0, alignmentCenters: []},
    {
        version: 2,
        totalDataCodewords: 28,
        ecCodewordsPerBlock: 16,
        numBlocks: 1,
        remainderBits: 7,
        alignmentCenters: [6, 18]
    },
    {
        version: 3,
        totalDataCodewords: 44,
        ecCodewordsPerBlock: 26,
        numBlocks: 1,
        remainderBits: 7,
        alignmentCenters: [6, 22]
    },
    {
        version: 4,
        totalDataCodewords: 64,
        ecCodewordsPerBlock: 18,
        numBlocks: 2,
        remainderBits: 7,
        alignmentCenters: [6, 26]
    },
    {
        version: 5,
        totalDataCodewords: 86,
        ecCodewordsPerBlock: 24,
        numBlocks: 2,
        remainderBits: 7,
        alignmentCenters: [6, 30]
    },
    {
        version: 6,
        totalDataCodewords: 108,
        ecCodewordsPerBlock: 16,
        numBlocks: 4,
        remainderBits: 7,
        alignmentCenters: [6, 34]
    }
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

let gfValue = 1;
for (let i = 0; i < 255; i++) {
    GF_EXP[i] = gfValue;
    GF_LOG[gfValue] = i;
    gfValue <<= 1;
    if ((gfValue & 0x100) !== 0) gfValue ^= 0x11d;
}
for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
}

const gfMultiply = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

const appendBits = (bits, value, length) => {
    for (let i = length - 1; i >= 0; i--) {
        bits.push((value >> i) & 1);
    }
};

const buildDataCodewords = (payload, totalDataCodewords) => {
    const bits = [];
    appendBits(bits, 0b0100, 4);
    appendBits(bits, payload.length, 8);
    for (let i = 0; i < payload.length; i++) {
        appendBits(bits, payload[i], 8);
    }
    const capacityBits = totalDataCodewords * 8;
    const terminator = Math.min(4, capacityBits - bits.length);
    appendBits(bits, 0, terminator);
    while (bits.length % 8 !== 0) {
        bits.push(0);
    }
    const result = new Uint8Array(totalDataCodewords);
    const byteCount = bits.length / 8;
    for (let i = 0; i < byteCount; i++) {
        let value = 0;
        for (let b = 0; b < 8; b++) {
            value = (value << 1) | bits[(i * 8) + b];
        }
        result[i] = value;
    }
    const padBytes = [0xec, 0x11];
    for (let i = byteCount; i < totalDataCodewords; i++) {
        result[i] = padBytes[(i - byteCount) & 1];
    }
    return result;
};

const buildRsGenerator = ecLength => {
    const poly = new Uint8Array(ecLength);
    poly[ecLength - 1] = 1;
    let root = 1;
    for (let i = 0; i < ecLength; i++) {
        for (let j = 0; j < ecLength; j++) {
            poly[j] = gfMultiply(poly[j], root);
            if (j + 1 < ecLength) poly[j] ^= poly[j + 1];
        }
        root = gfMultiply(root, 2);
    }
    return poly;
};

const computeRsRemainder = (data, generator) => {
    const rem = new Uint8Array(generator.length);
    for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        rem.copyWithin(0, 1);
        rem[rem.length - 1] = 0;
        for (let j = 0; j < generator.length; j++) {
            rem[j] ^= gfMultiply(generator[j], factor);
        }
    }
    return rem;
};

const buildInterleavedCodewords = (dataCodewords, spec) => {
    const blockSize = spec.totalDataCodewords / spec.numBlocks;
    const generator = buildRsGenerator(spec.ecCodewordsPerBlock);
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.numBlocks; b++) {
        const db = dataCodewords.slice(b * blockSize, (b + 1) * blockSize);
        dataBlocks.push(db);
        ecBlocks.push(computeRsRemainder(db, generator));
    }
    const result = new Uint8Array(spec.totalDataCodewords + (spec.numBlocks * spec.ecCodewordsPerBlock));
    let idx = 0;
    for (let i = 0; i < blockSize; i++) {
        for (let b = 0; b < spec.numBlocks; b++) {
            result[idx++] = dataBlocks[b][i];
        }
    }
    for (let i = 0; i < spec.ecCodewordsPerBlock; i++) {
        for (let b = 0; b < spec.numBlocks; b++) {
            result[idx++] = ecBlocks[b][i];
        }
    }
    return result;
};

const setFunctionModule = (modules, isFunction, r, c, dark) => {
    modules[r][c] = dark;
    isFunction[r][c] = true;
};

const drawFinderPattern = (modules, isFunction, size, top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
            const r = top + dr;
            const c = left + dc;
            if (r < 0 || r >= size || c < 0 || c >= size) continue;
            const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (
                dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
                (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
            );
            setFunctionModule(modules, isFunction, r, c, dark);
        }
    }
};

const drawAlignmentPattern = (modules, isFunction, centerRow, centerCol) => {
    for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunctionModule(modules, isFunction, centerRow + dr, centerCol + dc, dist !== 1);
        }
    }
};

const drawFunctionPatterns = (spec, size, modules, isFunction) => {
    for (let i = 0; i < size; i++) {
        const dark = (i & 1) === 0;
        setFunctionModule(modules, isFunction, 6, i, dark);
        setFunctionModule(modules, isFunction, i, 6, dark);
    }
    drawFinderPattern(modules, isFunction, size, 0, 0);
    drawFinderPattern(modules, isFunction, size, 0, size - 7);
    drawFinderPattern(modules, isFunction, size, size - 7, 0);
    const centers = spec.alignmentCenters;
    for (const r of centers) {
        for (const c of centers) {
            if (
                (r <= 8 && c <= 8) ||
                (r <= 8 && c >= size - 9) ||
                (r >= size - 9 && c <= 8)
            ) continue;
            drawAlignmentPattern(modules, isFunction, r, c);
        }
    }
    for (let i = 0; i <= 8; i++) {
        if (i !== 6) {
            isFunction[8][i] = true;
            isFunction[i][8] = true;
        }
    }
    for (let i = size - 8; i < size; i++) {
        isFunction[8][i] = true;
        isFunction[i][8] = true;
    }
    setFunctionModule(modules, isFunction, size - 8, 8, true);
};

const placeDataBits = (size, codewords, remainderBits, modules, isFunction) => {
    const totalBits = (codewords.length * 8) + remainderBits;
    let bitIndex = 0;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) {
            const r = upward ? size - 1 - vert : vert;
            for (let j = 0; j < 2; j++) {
                const c = right - j;
                if (isFunction[r][c]) continue;
                let dark = false;
                if (bitIndex < codewords.length * 8) {
                    dark = ((codewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1) !== 0;
                }
                modules[r][c] = dark;
                bitIndex++;
            }
        }
        upward = !upward;
    }
    if (bitIndex !== totalBits) {
        throw new Error(`QR bit placement mismatch: placed ${bitIndex}, expected ${totalBits}.`);
    }
};

const maskBit = (mask, r, c) => {
    switch (mask) {
    case 0: return ((r + c) & 1) === 0;
    case 1: return (r & 1) === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return ((Math.floor(r / 2) + Math.floor(c / 3)) & 1) === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0;
    case 7: return ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0;
    default: return false;
    }
};

const applyMask = (size, mask, modules, isFunction) => {
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (!isFunction[r][c] && maskBit(mask, r, c)) {
                modules[r][c] = !modules[r][c];
            }
        }
    }
};

const drawFormatBits = (size, ecLevelBits, mask, modules) => {
    const data = (ecLevelBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) {
        rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
    }
    const bits = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) {
        modules[8][i] = ((bits >> (14 - i)) & 1) !== 0;
    }
    modules[8][7] = ((bits >> 8) & 1) !== 0;
    modules[8][8] = ((bits >> 7) & 1) !== 0;
    modules[7][8] = ((bits >> 6) & 1) !== 0;
    for (let i = 9; i < 15; i++) {
        modules[14 - i][8] = ((bits >> (14 - i)) & 1) !== 0;
    }
    for (let i = 0; i < 7; i++) {
        modules[size - 1 - i][8] = ((bits >> (14 - i)) & 1) !== 0;
    }
    for (let i = 7; i < 15; i++) {
        modules[8][size - 15 + i] = ((bits >> (14 - i)) & 1) !== 0;
    }
    modules[size - 8][8] = true;
};

const matchesFinderLikeRow = (m, r, c) => {
    const p1 = m[r][c] && !m[r][c + 1] && m[r][c + 2] && m[r][c + 3] && m[r][c + 4] && !m[r][c + 5] &&
        m[r][c + 6] && !m[r][c + 7] && !m[r][c + 8] && !m[r][c + 9] && !m[r][c + 10];
    const p2 = !m[r][c] && !m[r][c + 1] && !m[r][c + 2] && !m[r][c + 3] && m[r][c + 4] && !m[r][c + 5] &&
        m[r][c + 6] && m[r][c + 7] && m[r][c + 8] && !m[r][c + 9] && !m[r][c + 10];
    return p1 || p2;
};

const matchesFinderLikeCol = (m, r, c) => {
    const p1 = m[r][c] && !m[r + 1][c] && m[r + 2][c] && m[r + 3][c] && m[r + 4][c] && !m[r + 5][c] &&
        m[r + 6][c] && !m[r + 7][c] && !m[r + 8][c] && !m[r + 9][c] && !m[r + 10][c];
    const p2 = !m[r][c] && !m[r + 1][c] && !m[r + 2][c] && !m[r + 3][c] && m[r + 4][c] && !m[r + 5][c] &&
        m[r + 6][c] && m[r + 7][c] && m[r + 8][c] && !m[r + 9][c] && !m[r + 10][c];
    return p1 || p2;
};

const computePenalty = (size, m) => {
    let penalty = 0;
    for (let r = 0; r < size; r++) {
        let runLen = 1;
        for (let c = 1; c < size; c++) {
            if (m[r][c] === m[r][c - 1]) {
                runLen++;
                if (runLen === 5) penalty += 3;
                else if (runLen > 5) penalty += 1;
            } else {
                runLen = 1;
            }
        }
    }
    for (let c = 0; c < size; c++) {
        let runLen = 1;
        for (let r = 1; r < size; r++) {
            if (m[r][c] === m[r - 1][c]) {
                runLen++;
                if (runLen === 5) penalty += 3;
                else if (runLen > 5) penalty += 1;
            } else {
                runLen = 1;
            }
        }
    }
    for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
            const v = m[r][c];
            if (m[r][c + 1] === v && m[r + 1][c] === v && m[r + 1][c + 1] === v) penalty += 3;
        }
    }
    for (let r = 0; r < size; r++) {
        for (let c = 0; c <= size - 11; c++) {
            if (matchesFinderLikeRow(m, r, c)) penalty += 40;
        }
    }
    for (let c = 0; c < size; c++) {
        for (let r = 0; r <= size - 11; r++) {
            if (matchesFinderLikeCol(m, r, c)) penalty += 40;
        }
    }
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (m[r][c]) darkCount++;
        }
    }
    const total = size * size;
    penalty += Math.floor(Math.abs((darkCount * 20) - (total * 10)) / total) * 10;
    return penalty;
};

const createMatrix = size => Array.from({length: size}, () => Array(size).fill(false));

export const encodeQrMatrix = text => {
    if (typeof text !== 'string') throw new TypeError('QR payload must be a string.');
    const payload = Buffer.from(text, 'utf8');
    const spec = SPECS.find(candidate => payload.length <= candidate.totalDataCodewords - 2);
    if (!spec) throw new Error(`QR payload too long (${payload.length} bytes; max 106).`);
    const dataCodewords = buildDataCodewords(payload, spec.totalDataCodewords);
    const interleaved = buildInterleavedCodewords(dataCodewords, spec);
    const size = (spec.version * 4) + 17;
    const isFunction = createMatrix(size);
    const baseModules = createMatrix(size);
    drawFunctionPatterns(spec, size, baseModules, isFunction);
    placeDataBits(size, interleaved, spec.remainderBits, baseModules, isFunction);

    let bestPenalty = Number.POSITIVE_INFINITY;
    let bestMatrix = null;
    for (let mask = 0; mask < 8; mask++) {
        const candidate = baseModules.map(row => row.slice());
        applyMask(size, mask, candidate, isFunction);
        drawFormatBits(size, 0b00, mask, candidate);
        const penalty = computePenalty(size, candidate);
        if (penalty < bestPenalty) {
            bestPenalty = penalty;
            bestMatrix = candidate;
        }
    }
    return bestMatrix;
};

export const generateQrSvg = (text, quietZoneModules = 2) => {
    if (!Number.isInteger(quietZoneModules) || quietZoneModules < 0) {
        throw new RangeError('quietZoneModules must be a non-negative integer.');
    }
    const matrix = encodeQrMatrix(text);
    const size = matrix.length;
    const totalSize = size + (quietZoneModules * 2);
    const segments = [];
    for (let r = 0; r < size; r++) {
        let c = 0;
        while (c < size) {
            if (!matrix[r][c]) {
                c++;
                continue;
            }
            const start = c;
            while (c < size && matrix[r][c]) c++;
            const run = c - start;
            segments.push(`M${start + quietZoneModules},${r + quietZoneModules}h${run}v1h-${run}z`);
        }
    }
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" ` +
        'shape-rendering="crispEdges" role="img" aria-label="QRコード">' +
        `<rect width="${totalSize}" height="${totalSize}" fill="#ffffff"/>` +
        `<path fill="#000000" d="${segments.join('')}"/></svg>`
    );
};
