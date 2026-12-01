const test = require('node:test');
const assert = require('node:assert/strict');
const { listInPostSandboxLockers } = require('../scripts/check-inpost-lockers');

test('InPost sandbox lookup searches for collecting parcels and returns active locker entries only', async () => {
  const match = {
    name: 'WAW01M', type: ['parcel_locker'], status: 'Operating', functions: ['parcel_collect'],
    address: { line1: 'Test Street 1', line2: '00-001 Warszawa' },
  };
  const points = await listInPostSandboxLockers(' Warszawa ', async (url, options) => {
    assert.equal(url.origin, 'https://sandbox-api-shipx-pl.easypack24.net');
    assert.equal(url.pathname, '/v1/points');
    assert.equal(url.searchParams.get('city'), 'Warszawa');
    assert.equal(url.searchParams.get('functions'), 'parcel_collect');
    assert.equal(options.redirect, 'error');
    return Response.json({ items: [match, { ...match, name: 'OFF02M', status: 'Disabled' }, { ...match, name: 'DROP3M', functions: ['parcel_send'] }] });
  });
  assert.deepEqual(points, [{ code: 'WAW01M', address: 'Test Street 1, 00-001 Warszawa' }]);
});

test('InPost sandbox lookup rejects an empty city and reports HTTP errors', async () => {
  await assert.rejects(() => listInPostSandboxLockers('  ', async () => assert.fail('Unexpected request')), /city/i);
  await assert.rejects(() => listInPostSandboxLockers('Kraków', async () => new Response(null, { status: 503 })), /503/);
});
