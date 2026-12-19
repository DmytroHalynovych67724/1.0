const test = require('node:test');
const assert = require('node:assert/strict');

test('used preview puts the seller’s condition report ahead of specs', async () => {
  const { previewFacts } = await import('../frontend/src/previewFacts.mjs');
  const deviceDetails = { batteryHealth: 87, completeness: 'Cable', defects: 'Scratch', body: 'Good' };
  const rows = previewFacts({ condition: 'used', deviceDetails, specs: { ram: '6 GB' } }, 'uk');
  assert.deepEqual(rows.map(([, value]) => value), ['87%', 'Cable', 'Scratch', 'Good']);
});

test('missing information is not a claim of no defects and SKU is excluded', async () => {
  const { previewFacts } = await import('../frontend/src/previewFacts.mjs');
  const specs = { sku: 'private', ram: '6 GB', screen: '6.1', storage: '128 GB', processor: 'A16', os: 'iOS' };
  const deviceDetails = { defectsStatus: 'unknown', batteryHealth: 120 };
  for (const language of ['uk', 'pl', 'en']) {
    const rows = previewFacts({ condition: 'used', deviceDetails, specs }, language);
    assert.deepEqual(rows.map(([, value]) => value), ['6.1', '128 GB', 'A16', '6 GB']);
    assert.deepEqual(previewFacts({ condition: 'new', specs, deviceDetails: { batteryHealth: 100 } }, language), rows);
  }
});
