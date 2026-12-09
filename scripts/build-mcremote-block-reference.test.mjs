import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {protocolCategories, renderBlock} = require('./build-mcremote-block-reference.cjs');

test('maps every block-reference category including catalog to a protocol API anchor', async () => {
    const contentPath = path.resolve(import.meta.dirname, '../mc-remote/block-reference/content.json');
    const content = JSON.parse(await fs.readFile(contentPath, 'utf8'));
    for (const category of Object.keys(content.categories)) {
        assert.equal(typeof protocolCategories[category], 'string', `Missing mapping for ${category}`);
        assert.notEqual(protocolCategories[category].length, 0);
    }

    const html = renderBlock({
        opcode: 'catalogToList',
        text: 'カタログの [KIND] を [LIST] に入れる',
        blockType: 'command',
        ...content.blocks.catalogToList,
        arguments: [],
        imageWidth: 240,
        imageHeight: 56,
        related: []
    }, 'https://mc-remote.com/api/24.0.0/');

    assert.match(html, /href="https:\/\/mc-remote\.com\/api\/24\.0\.0\/#catalog"/);
    assert.doesNotMatch(html, /#undefined/);
});

test('throws when rendering a block method with an unmapped protocol category', () => {
    assert.throws(() => renderBlock({
        opcode: 'mysteryBlock',
        text: 'mystery',
        blockType: 'command',
        category: 'unmapped_category',
        title: 'Mystery',
        description: 'Test',
        methods: ['mystery.call'],
        arguments: [],
        imageWidth: 100,
        imageHeight: 48,
        related: []
    }, 'https://mc-remote.com/api/24.0.0/'), /Unknown protocol category for mysteryBlock: unmapped_category/);
});
