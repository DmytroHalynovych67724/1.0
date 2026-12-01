const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeInventory } = require('../scripts/audit-inventory');

test('inventory audit follows write guard and keeps different owners, markets and lots separate', () => {
  const product = { category: 'Laptopy', brand: 'Acer', model: 'Nitro 5', createdBy: 'seller', region: 'pl', condition: 'new', status: 'active', supplyDetails: JSON.stringify({ sku: ' ab9 ', batch: ' lote-1 ' }), deviceDetails: '{"productCode":"AN515-58-58GJ"}', images: '["https://example.com/image.jpg"]' };
  const duplicate = { ...product, id: 'draft', status: 'draft', supplyDetails: '{"sku":"AB9","batch":"LOTE-1"}' };
  const report = summarizeInventory([
    { ...product, id: 'active' },
    duplicate,
    { ...duplicate, id: 'sold', status: 'sold' },
    { ...duplicate, id: 'used', condition: 'used', images: JSON.stringify(['data:image/png;base64,AAAA']) },
    { ...duplicate, id: 'other-owner', createdBy: 'other-seller' },
    { ...duplicate, id: 'other-market', region: 'ua' },
    { ...duplicate, id: 'other-batch', supplyDetails: '{"sku":"AB9","batch":"LOTE-2"}' },
    { ...product, id: 'missing', supplyDetails: '{broken', deviceDetails: '{}', model: '', images: '[]' },
  ]);
  assert.equal(report.total, 8);
  assert.deepEqual(report.inventoryConflicts, [['active', 'draft']]);
  assert.deepEqual(report.missingModel, ['missing']);
  assert.deepEqual(report.missingImages, ['missing']);
  assert.equal(report.embeddedPhotos, 1);
  assert.equal(report.embeddedPhotoTextBytes, Buffer.byteLength('data:image/png;base64,AAAA'));
  assert.deepEqual(report.missingNewSku, ['missing']);
  assert.deepEqual(report.missingLaptopProductCode, ['missing']);
  assert.deepEqual(report.invalidJson, ['missing']);
  assert.equal(JSON.stringify(report).includes('other-seller'), false);
});
