const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Set every environment variable before loading the application and keep the
// configured path outside the repository. This prevents API tests from ever
// connecting to data/db.sqlite by accident.
const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'na-shary-api-'));
const testDatabasePath = path.join(tempDirectory, 'test.sqlite');
const developmentDatabasePath = path.resolve(__dirname, '..', 'data', 'db.sqlite');

assert.notEqual(path.resolve(testDatabasePath), developmentDatabasePath);

process.env.NODE_ENV = 'test';
process.env.GROQ_API_KEY = ''; // Integration tests never call a paid external AI service.
process.env.DEMO_CATALOG_ENABLED = 'true';
process.env.DB_PATH = testDatabasePath;
process.env.DB_FILE = testDatabasePath;
process.env.DATABASE_PATH = testDatabasePath;
process.env.JWT_SECRET = 'integration-test-secret-that-is-never-used-outside-tests';
process.env.ADMIN_USERNAME = 'qa-admin';
process.env.ADMIN_PASSWORD = 'QaAdminPass123!';

const { app, setup } = require('../backend/app');
app.locals.deviceSpecOptions = { icecatLookup:async()=>null, catalogLookup:async()=>[], wikiLookup:async query=>{ const match=require('../backend/services/demoDeviceProfiles').curatedSpecs(query);return match?{...match,category:'Smartfony',source:'Test source'}:null; } };
const database = require('../backend/db');
const { DEMO_PRODUCTS, seed } = require('../backend/seed');

let server;
let baseUrl;
let adminToken;
let sequence = 0;

function uniqueUsername(prefix) {
  sequence += 1;
  return `${prefix}-${process.pid}-${sequence}`;
}

async function request(pathname, { method = 'GET', token, body } = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;

  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const responseText = await response.text();
  let responseBody = null;

  if (responseText) {
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = responseText;
    }
  }

  return { response, body: responseBody };
}

async function registerAndLogin(prefix = 'buyer') {
  const username = uniqueUsername(prefix);
  const password = 'BuyerPass123!';
  const registered = await request('/api/auth/register', {
    method: 'POST',
    body: { username, password, role: 'admin' },
  });
  assert.equal(registered.response.status, 201);
  assert.equal(registered.body.user.role, 'user');

  const loggedIn = await request('/api/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  assert.equal(loggedIn.response.status, 200);
  assert.equal(typeof loggedIn.body.token, 'string');

  const me = await request('/api/auth/me', { token: loggedIn.body.token });
  assert.equal(me.response.status, 200);

  return { username, password, token: loggedIn.body.token, user: me.body.user };
}

async function submitQuiz(token, challenge, answers) {
  let response;
  for (const item of answers) {
    response = await request('/api/rewards/quiz/answer', { method: 'POST', token, body: { sessionId: challenge.sessionId, revision: challenge.revision, ...item, language: 'en' } });
    assert.equal(response.response.status, 200, JSON.stringify(response.body));
    challenge = response.body;
  }
  return { ...response, body: response.body.result };
}

async function earnShipping(token, region) {
  const started = await request('/api/rewards/precision/start', { method: 'POST', token, body: { region } });
  assert.equal(started.response.status, 201);
  const elapsedMs = started.body.cycleMs * started.body.target / 200;
  // Deterministic elapsed time in the isolated test database, without sleeping or touching live games.
  await database.getDB().prepare('UPDATE precision_sessions SET createdAt = ? WHERE id = ?').run(Date.now() - Math.ceil(elapsedMs) - 10, started.body.sessionId);
  const stopped = await request(`/api/rewards/precision/${started.body.sessionId}/stop`, { method: 'POST', token, body: { elapsedMs } });
  assert.equal(stopped.response.status, 200, JSON.stringify(stopped.body));
  return { ...stopped, body: stopped.body.result };
}

function productPayload(overrides = {}) {
  return {
    title: 'iPhone 15 128GB',
    description: 'A pre-owned smartphone in excellent condition with a full set.',
    price: 2499.5,
    images: ['https://example.com/iphone-15.jpg'],
    specs: {
      screen: '6.1″',
      processor: 'Apple A16',
      ram: '6 GB',
      storage: '128 GB',
      os: 'iOS',
    },
    category: 'Smartphones',
    location: 'Warsaw',
    condition: 'used',
    brand: 'Apple',
    stock: 3,
    seller: 'Tech Seller',
    sellerType: 'store',
    delivery: 'both',
    ...overrides,
  };
}

async function createProduct(overrides = {}) {
  const created = await request('/api/products', {
    method: 'POST',
    token: adminToken,
    body: productPayload(overrides),
  });
  assert.equal(created.response.status, 201);
  return created.body;
}

test('inventory codes prevent duplicate current SKU batches atomically and preserve partial supply updates', async () => {
  const payload = productPayload({ condition: 'new', region: 'pl', supplyDetails: { sku: 'INV-128', batch: 'LOT-A', marketVersion: 'Global', warrantyTerms: 'One year' } });
  const results = await Promise.all([1, 2].map(() => request('/api/products', { method: 'POST', token: adminToken, body: payload })));
  assert.deepEqual(results.map(result => result.response.status).sort(), [201, 409]);
  const first = results.find(result => result.response.status === 201).body;
  assert.equal(results.find(result => result.response.status === 409).body.code, 'INVENTORY_CODE_CONFLICT');
  const duplicate = await request('/api/products', { method: 'POST', token: adminToken, body: { ...payload, supplyDetails: { sku: ' inv-128 ', batch: ' lot-a ' } } });
  assert.equal(duplicate.response.status, 409);
  const partial = await request(`/api/products/${first.id}`, { method: 'PATCH', token: adminToken, body: { supplyDetails: { availability: 'on_order' } } });
  assert.equal(partial.response.status, 200);
  assert.deepEqual(partial.body.supplyDetails, { ...payload.supplyDetails, availability: 'on_order' });
  const stock = await request(`/api/products/${first.id}`, { method: 'PATCH', token: adminToken, body: { stock: 7 } });
  assert.equal(stock.body.stock, 7);
  const nextBatch = await createProduct({ ...payload, supplyDetails: { ...payload.supplyDetails, batch: 'LOT-B' } });
  const conflict = await request(`/api/products/${nextBatch.id}`, { method: 'PATCH', token: adminToken, body: { supplyDetails: { batch: 'LOT-A' } } });
  assert.equal(conflict.response.status, 409);
  assert.equal((await request(`/api/products/${nextBatch.id}`)).body.supplyDetails.batch, 'LOT-B');
  const otherMarket = await createProduct({ ...payload, region: 'ua' });
  assert.equal((await request(`/api/products/${otherMarket.id}`, { method: 'PATCH', token: adminToken, body: { region: 'pl' } })).response.status, 409);
  const sold = await createProduct({ ...payload, status: 'sold' });
  assert.equal((await request(`/api/products/${sold.id}`, { method: 'PATCH', token: adminToken, body: { status: 'active' } })).response.status, 409);
  for (const condition of ['used', 'used']) await createProduct({ ...payload, condition });
  for (let i = 0; i < 2; i++) await createProduct({ condition: 'new', supplyDetails: {} });
  await createProduct({ condition: 'new', supplyDetails: { sku: 'INV-BLANK' } });
  assert.equal((await request('/api/products', { method: 'POST', token: adminToken, body: productPayload({ condition: 'new', status: 'draft', supplyDetails: { sku: 'inv-blank', batch: '' } }) })).response.status, 409);
  const cleared = await request(`/api/products/${nextBatch.id}`, { method: 'PATCH', token: adminToken, body: { supplyDetails: { sku: '' } } });
  assert.equal(cleared.response.status, 200);
  assert.equal(cleared.body.supplyDetails.sku, undefined);
  assert.equal(cleared.body.supplyDetails.batch, 'LOT-B');
  const seller = await registerAndLogin('inventory-seller');
  assert.equal((await request(`/api/staff/users/${seller.user.id}`, { method: 'PATCH', token: adminToken, body: { canSellNew: true, reason: 'Test inventory permission' } })).response.status, 200);
  const login = await request('/api/auth/login', { method: 'POST', body: { username: seller.username, password: seller.password } });
  assert.equal((await request('/api/products', { method: 'POST', token: login.body.token, body: payload })).response.status, 201);
  const editing = await Promise.all(['ONE', 'TWO'].map(code => createProduct({ condition: 'new', supplyDetails: { sku: `INV-EDIT-${code}` } })));
  const edits = await Promise.all(editing.map(item => request(`/api/products/${item.id}`, { method: 'PATCH', token: adminToken, body: { supplyDetails: { sku: 'INV-EDIT-TARGET' } } })));
  assert.deepEqual(edits.map(result => result.response.status).sort(), [200, 409]);
  // A pre-existing duplicate must remain editable without rewriting old inventory.
  await database.getDB().prepare('UPDATE products SET supplyDetails = ? WHERE id = ?').run(JSON.stringify(payload.supplyDetails), nextBatch.id);
  assert.equal((await request(`/api/products/${nextBatch.id}`, { method: 'PATCH', token: adminToken, body: { stock: 3 } })).response.status, 200);
  assert.equal((await request(`/api/products/${nextBatch.id}`, { method: 'PATCH', token: adminToken, body: { supplyDetails: { batch: 'LOT-C' } } })).response.status, 200);
});

test('AI specification endpoint requires a session, validates input and reports the source-only fallback', async () => {
  assert.equal((await request('/api/device-specs/ai', { method: 'POST', body: { query: 'iPhone 11' } })).response.status, 401);
  assert.equal((await request('/api/device-specs/ai', { method: 'POST', token: adminToken, body: { query: 'x' } })).response.status, 400);
  assert.equal((await request('/api/device-specs/ai', {method:'POST',token:adminToken,body:{query:'Lenovo ThinkPad',category:'Laptopy',productCode:{bad:true}}})).response.status,400);
  const result = await request('/api/device-specs/ai', { method: 'POST', token: adminToken, body: { query: 'iPhone 11', category: 'Smartfony' } });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.ai.status, 'not_configured');
  assert.equal(result.body.results[0].model, 'iPhone 11');
  assert.ok(!JSON.stringify(result.body).includes('sourceText'));
});

test.before(async () => {
  await setup();
  await seed();

  server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: {
      username: process.env.ADMIN_USERNAME,
      password: process.env.ADMIN_PASSWORD,
    },
  });
  assert.equal(adminLogin.response.status, 200);
  adminToken = adminLogin.body.token;
});

test.after(async () => {
  if (server?.listening) {
    server.close();
    await once(server, 'close');
  }

  if (typeof database.closeDB === 'function') database.closeDB();
  fs.rmSync(tempDirectory, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
});

test('used condition distinguishes missing data, device measurements and seller declarations', async () => {
  const empty = await createProduct({ deviceDetails: {}, inspection: {} });
  assert.equal(empty.deviceDetails.batteryHealthStatus, 'unknown');
  assert.equal(empty.deviceDetails.batteryHealth, undefined);
  assert.equal(empty.deviceDetails.grade, '');
  assert.equal(empty.deviceDetails.defectsStatus, 'unknown');
  assert.equal(empty.inspectionScore, 0);
  for (const batteryHealth of [-1, 101, 92.5, '92', 'unknown', true]) {
    const invalid = await request('/api/products', { method: 'POST', token: adminToken, body: productPayload({ deviceDetails: { batteryHealth } }) });
    assert.equal(invalid.response.status, 400);
  }
  for (const deviceDetails of [{ batteryHealthStatus: 'reported' }, { defectsStatus: 'reported', defects: ' ' }, { grade: 'perfect' }, { serialChecked: 'false' }, { badge: 'verified' }]) {
    const invalid = await request('/api/products', { method: 'POST', token: adminToken, body: productPayload({ deviceDetails }) });
    assert.equal(invalid.response.status, 400);
  }
  for (const inspection of [{ screen: 'false' }, { verified: true }]) {
    const invalid = await request('/api/products', { method: 'POST', token: adminToken, body: productPayload({ inspection }) });
    assert.equal(invalid.response.status, 400);
  }
  const measured = await createProduct({ deviceDetails: { batteryHealthStatus: 'reported', batteryHealth: 0, defectsStatus: 'reported', defects: 'Battery needs replacement', body: 'Scratched', repairs: 'Display replaced', grade: 'C' }, inspection: { screen: true } });
  assert.equal(measured.deviceDetails.batteryHealth, 0);
  assert.equal(measured.inspectionScore, 1);
  const refresh = await request(`/api/products/${measured.id}`, { method: 'PATCH', token: adminToken, body: { deviceDetails: { specSource: 'icecat' }, inspection: { cameras: true } } });
  assert.equal(refresh.response.status, 200);
  assert.equal(refresh.body.deviceDetails.batteryHealth, 0);
  assert.equal(refresh.body.deviceDetails.defects, 'Battery needs replacement');
  assert.equal(refresh.body.deviceDetails.repairs, 'Display replaced');
  assert.equal(refresh.body.inspectionScore, 2);
  const unknown = await request(`/api/products/${measured.id}`, { method: 'PATCH', token: adminToken, body: { deviceDetails: { batteryHealthStatus: 'unavailable' } } });
  assert.equal(unknown.response.status, 200);
  assert.equal(unknown.body.deviceDetails.batteryHealth, undefined);
  const noDefects = await request(`/api/products/${measured.id}`, { method: 'PATCH', token: adminToken, body: { deviceDetails: { defectsStatus: 'none' } } });
  assert.equal(noDefects.body.deviceDetails.defects, '');
  const addedDefect = await request(`/api/products/${measured.id}`, { method: 'PATCH', token: adminToken, body: { deviceDetails: { defects: 'Cracked glass' } } });
  assert.equal(addedDefect.body.deviceDetails.defectsStatus, 'reported');
  const legacy = await createProduct({ deviceDetails: { batteryHealth: 87, defects: 'Scratch' } });
  assert.equal(legacy.deviceDetails.batteryHealthStatus, 'reported');
  assert.equal(legacy.deviceDetails.defectsStatus, 'reported');
  await database.getDB().prepare('UPDATE products SET inspection = ?, deviceDetails = ? WHERE id = ?').run(JSON.stringify({ screen: true, battery: 'false', certified: true }), JSON.stringify({ batteryHealth: 150, grade: 'certified' }), legacy.id);
  const sanitized = await request(`/api/products/${legacy.id}`);
  assert.equal(sanitized.body.inspectionScore, 1);
  assert.equal(sanitized.body.inspection.certified, undefined);
  assert.equal(sanitized.body.deviceDetails.batteryHealthStatus, 'unknown');
  assert.equal(sanitized.body.deviceDetails.grade, '');
});

test('new-device sales require separate admin approval and revocation stops public sales', async () => {
  const seller = await registerAndLogin('approved-new-seller');
  const buyer = await registerAndLogin('approval-buyer');
  const payload = productPayload({ condition: 'new', title: 'Approved new device', stock: 2 });
  assert.equal((await request('/api/products', { method: 'POST', token: seller.token, body: payload })).response.status, 403);
  const used = await request('/api/products', { method: 'POST', token: seller.token, body: productPayload({ condition: 'used' }) });
  assert.equal(used.response.status, 201);
  assert.equal((await request(`/api/products/${used.body.id}`, { method: 'PATCH', token: seller.token, body: { condition: 'new' } })).response.status, 403);
  assert.equal((await request(`/api/staff/users/${seller.user.id}`, { method: 'PATCH', token: seller.token, body: { canSellNew: true, reason: 'Approve myself' } })).response.status, 403);
  const profile = await request('/api/auth/me', { method: 'PATCH', token: seller.token, body: { displayName: 'Seller profile', canSellNew: true } });
  assert.equal(profile.body.user.canSellNew, false);
  const approved = await request(`/api/staff/users/${seller.user.id}`, { method: 'PATCH', token: adminToken, body: { canSellNew: true, reason: 'Reviewed new-device seller' } });
  assert.equal(approved.response.status, 200);
  const login = await request('/api/auth/login', { method: 'POST', body: { username: seller.username, password: seller.password } });
  assert.equal(login.body.user.role, 'user');
  assert.equal(login.body.user.canSellNew, true);
  const created = await request('/api/products', { method: 'POST', token: login.body.token, body: payload });
  assert.equal(created.response.status, 201);
  assert.equal(created.body.sellerType, 'store');
  assert.equal((await request(`/api/products/${created.body.id}`)).response.status, 200);
  const revoked = await request(`/api/staff/users/${seller.user.id}`, { method: 'PATCH', token: adminToken, body: { canSellNew: false, reason: 'Seller permission withdrawn' } });
  assert.equal(revoked.response.status, 200);
  assert.equal((await request(`/api/products/${created.body.id}`)).response.status, 404);
  assert.ok(!(await request('/api/products?condition=new')).body.some((item) => item.id === created.body.id));
  const denied = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: created.body.id, qty: 1 }] } });
  assert.equal(denied.response.status, 409);
  assert.equal((await request('/api/auth/me', { token: login.body.token })).response.status, 401);
  const audit = await request('/api/staff/log', { token: adminToken });
  assert.ok(audit.body.some((row) => row.targetId === seller.user.id && row.action === 'seller.new.approved'));
  assert.ok(audit.body.some((row) => row.targetId === seller.user.id && row.action === 'seller.new.revoked'));
});

test('supply details persist, preserve manual configuration and prevent checkout before stock arrives', async () => {
  const supplyDetails = { availability: 'on_order', marketVersion: 'CN', firmware: 'Factory firmware', languages: 'English, Chinese', networkBands: 'Seller-confirmed bands', packageContents: 'Phone, cable', warrantyTerms: 'Seller terms', leadTime: '10–14 days', sku: 'QA-SUPPLY-01', batch: 'QA-LOT-01' };
  const product = await createProduct({ condition: 'new', stock: 1, supplyDetails });
  assert.deepEqual(product.supplyDetails, supplyDetails);
  const buyer = await registerAndLogin('supply-buyer');
  const rejected = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: product.id, qty: 1 }] } });
  assert.equal(rejected.response.status, 409);
  assert.equal(rejected.body.code, 'PRODUCT_NOT_IN_STOCK');
  assert.equal((await request(`/api/products/${product.id}`)).body.stock, 1);
  const inStock = await request('/api/products?inStock=true&condition=new');
  assert.ok(!inStock.body.some((item) => item.id === product.id));
  const updated = await request(`/api/products/${product.id}`, { method: 'PATCH', token: adminToken, body: { title: 'Updated supply title', specs: { processor: 'Updated model specs' } } });
  assert.equal(updated.response.status, 200);
  assert.deepEqual(updated.body.supplyDetails, supplyDetails);
  for (const invalid of [{ availability: 'yes' }, { marketVersion: 'CN-GLOBAL-MAYBE' }, { leadTime: 10 }, { firmware: 'x'.repeat(121) }, { unknown: 'value' }]) {
    const response = await request(`/api/products/${product.id}`, { method: 'PATCH', token: adminToken, body: { supplyDetails: invalid } });
    assert.equal(response.response.status, 400);
    assert.ok(response.body.details[0].field.startsWith('supplyDetails.'));
  }
  const ready = await request(`/api/products/${product.id}`, { method: 'PATCH', token: adminToken, body: { supplyDetails: { ...supplyDetails, availability: 'in_stock' } } });
  assert.equal(ready.response.status, 200);
  const ordered = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: product.id, qty: 1 }] } });
  assert.equal(ordered.response.status, 201);
  assert.equal(ordered.body.items[0].supplyDetails.marketVersion, 'CN');
  assert.equal(ordered.body.items[0].supplyDetails.sku, 'QA-SUPPLY-01');
});

test('new and used catalogs stay separate and search includes model and configuration terms', async () => {
  const newProduct = await createProduct({ title: 'New audit device', model: 'AuditModel987', condition: 'new', specs: { storage: '512 GB' } });
  const usedProduct = await createProduct({ title: 'Used audit device', model: 'AuditModel987', condition: 'used', specs: { storage: '512 GB' } });
  for (const condition of ['new', 'used']) {
    const result = await request(`/api/products?condition=${condition}&region=pl&q=512%20AuditModel987`);
    assert.equal(result.response.status, 200);
    assert.equal(result.body.length, 1);
    assert.equal(result.body[0].id, condition === 'new' ? newProduct.id : usedProduct.id);
    assert.ok(result.body.every((item) => item.condition === condition));
    const related = await request(`/api/products/${result.body[0].id}/related`);
    assert.equal(related.response.status, 200);
    assert.ok(related.body.every((item) => item.condition === condition));
  }
  const wildcard = await request('/api/products?q=AuditModel987%25');
  assert.deepEqual(wildcard.body, []);
});

test('marketplace tools save searches, price watches, trade-ins, reviews and reports', async () => {
  const buyer = await registerAndLogin('market-tools');
  const product = await createProduct({
    title: 'Pixel 9 Pro 256GB',
    brand: 'Google',
    model: 'Pixel 9 Pro',
    warranty: 'seller',
    negotiable: true,
    urgent: true,
    inspection: { screen: true, battery: true, cameras: true },
  });

  const saved = await request('/api/marketplace/searches', {
    method: 'POST', token: buyer.token,
    body: { name: 'Pixel deals', region: 'pl', query: { brand: 'Google', model: 'Pixel 9 Pro' } },
  });
  assert.equal(saved.response.status, 201);
  const filtered = await request('/api/marketplace/searches', {
    method: 'POST', token: buyer.token,
    body: { name: 'Unavailable size', region: 'pl', query: { brand: 'Google', model: 'Pixel 9 Pro', storage: '999 GB', inStock: true, view: 'cards', limit: '2' } },
  });
  assert.equal(filtered.response.status, 201);
  assert.deepEqual(filtered.body.query, { brand: 'Google', model: 'Pixel 9 Pro', storage: '999 GB', inStock: 'true' });
  const searches = await request('/api/marketplace/searches', { token: buyer.token });
  assert.equal(searches.response.status, 200);
  assert.ok(searches.body.find(item => item.id === saved.body.id).matches >= 1);
  assert.equal(searches.body.find(item => item.id === filtered.body.id).matches, 0);

  const alert = await request('/api/marketplace/alerts', {
    method: 'POST', token: buyer.token,
    body: { productId: product.id, targetPrice: 2200 },
  });
  assert.equal(alert.response.status, 201);
  const alerts = await request('/api/marketplace/alerts', { token: buyer.token });
  assert.equal(alerts.body[0].targetPrice, 2200);
  assert.equal(alerts.body[0].targetReached, false);
  const revised = await request('/api/marketplace/alerts', {
    method: 'POST', token: buyer.token, body: { productId: product.id, targetPrice: 2600.25 },
  });
  assert.equal(revised.response.status, 201);
  assert.equal(revised.body.targetPrice, 2600.25);
  assert.equal(revised.body.targetReached, true);
  const invalidWatch = await request('/api/marketplace/alerts', {
    method: 'POST', token: buyer.token, body: { productId: product.id, targetPrice: -1 },
  });
  assert.equal(invalidWatch.response.status, 400);
  const watchesAfterEdit = await request('/api/marketplace/alerts', { token: buyer.token });
  assert.equal(watchesAfterEdit.body.length, 1);
  assert.equal(watchesAfterEdit.body[0].targetPrice, 2600.25);
  assert.equal(watchesAfterEdit.body[0].targetReached, true);
  const inactive = await request(`/api/products/${product.id}`, {
    method: 'PATCH', token: adminToken, body: { status: 'reserved' },
  });
  assert.equal(inactive.response.status, 200);
  const waiting = await request('/api/marketplace/alerts', { token: buyer.token });
  assert.equal(waiting.body[0].publicListing, true);
  assert.equal(waiting.body[0].available, false);
  assert.equal(waiting.body[0].targetReached, false);
  const active = await request(`/api/products/${product.id}`, {
    method: 'PATCH', token: adminToken, body: { status: 'active' },
  });
  assert.equal(active.response.status, 200);

  const valRequest = (body) => request('/api/marketplace/trade-in', {
    method: 'POST', token: buyer.token, body: { category: 'Smartfony', brand: 'Google', model: 'Market Test 25', storage: '256GB', condition: 'good', region: 'pl', ...body },
  });
  for (const [payload, field] of [
    [{ storage: '256' }, 'storage'],
    [{ model: 'Market Test 25 0 GB', storage: '' }, 'model'],
  ]) {
    const invalid = await valRequest(payload);
    assert.equal(invalid.response.status, 400);
    assert.equal(invalid.body.code, 'VALIDATION_ERROR');
    assert.equal(invalid.body.details[0].field, field);
  }
  const absent = await valRequest({});
  assert.equal(absent.response.status, 200);
  assert.equal(absent.body.estimate, null);
  const comparable = { category: 'Smartfony', brand: 'Google', model: 'Market Test 25', condition: 'used', specs: { storage: '256 GB' }, deviceDetails: { grade: 'B' } };
  const firstMatch = await createProduct({ ...comparable, title: 'Market Test 25 first', price: 800 });
  const secondMatch = await createProduct({ ...comparable, title: 'Market Test 25 second', price: 1000 });
  await createProduct({ ...comparable, model: 'Market Test 25 Pro', price: 2000 });
  await createProduct({ ...comparable, specs: { storage: '128 GB' }, price: 600 });
  await createProduct({ ...comparable, region: 'ua', price: 9000 });
  await createProduct({ ...comparable, deviceDetails: { grade: 'D' }, price: 200 });
  const trade = await valRequest({ model: 'Google Market Test 25 256GB', storage: '' });
  assert.equal(trade.response.status, 201);
  assert.deepEqual(trade.body.range, { min: 800, max: 1000 });
  assert.equal(trade.body.estimate, 900);
  assert.deepEqual(trade.body.comparables.filter((item) => item.sameCondition).map((item) => item.id), [firstMatch.id, secondMatch.id]);
  const checked = await createProduct({ ...comparable, title: 'Market Test 25 seller price', price: 750 });
  const priceCheck = await request(`/api/marketplace/products/${checked.id}/price-check`, { method: 'POST', body: { language: 'uk' } });
  assert.equal(priceCheck.response.status, 200);
  assert.equal(priceCheck.body.verdict, 'below');
  assert.equal(priceCheck.body.count, 2);
  assert.deepEqual(priceCheck.body.range, { min: 800, max: 1000 });
  assert.equal(priceCheck.body.assistant, 'local');
  assert.equal(priceCheck.body.comparables.some((item) => item.id === checked.id), false);
  const history = await request('/api/marketplace/trade-in', { token: buyer.token });
  assert.equal(history.body.length, 1);
  assert.equal(history.body[0].estimate, 900);

  const review = await request(`/api/marketplace/products/${product.id}/reviews`, {
    method: 'POST', token: buyer.token, body: { rating: 5, comment: 'Very useful model.' },
  });
  assert.equal(review.response.status, 201);
  const report = await request('/api/marketplace/reports', {
    method: 'POST', token: buyer.token, body: { productId: product.id, reason: 'details', details: 'Please verify the warranty.' },
  });
  assert.equal(report.response.status, 201);
  const reports = await request('/api/marketplace/reports', { token: adminToken });
  assert.equal(reports.response.status, 200);
  assert.equal(reports.body.some((item) => item.id === report.body.id), true);

  const updated = await request(`/api/products/${product.id}`, {
    method: 'PATCH', token: adminToken, body: { price: 2299.5 },
  });
  assert.equal(updated.response.status, 200);

  const modelPage = await request('/api/products/model?brand=Google&model=Pixel%209%20Pro&region=pl');
  assert.equal(modelPage.response.status, 200);
  assert.equal(modelPage.body.offers.some((item) => item.id === product.id), true);
  assert.equal(Array.isArray(modelPage.body.variants.colors), true);

  const question = await request('/api/marketplace/questions', {
    method: 'POST', token: buyer.token,
    body: { productId: product.id, question: 'Is the serial number checked?' },
  });
  assert.equal(question.response.status, 201);
  const answered = await request(`/api/marketplace/questions/${question.body.id}/answer`, {
    method: 'PATCH', token: adminToken, body: { answer: 'Yes, it is checked before publication.' },
  });
  assert.equal(answered.response.status, 200);
  const questions = await request('/api/marketplace/questions?brand=Google&model=Pixel%209%20Pro&region=pl');
  assert.equal(questions.body[0].answer.includes('checked'), true);
});

test('API tests use a temporary SQLite database', () => {
  assert.equal(path.resolve(process.env.DB_PATH), path.resolve(testDatabasePath));
  assert.equal(path.resolve(database.getConfiguredFile()), path.resolve(testDatabasePath));
  assert.equal(fs.existsSync(testDatabasePath), true);
  assert.equal(path.dirname(path.resolve(testDatabasePath)), path.resolve(tempDirectory));
});
test('profiles support email sign-in and password changes revoke prior sessions', async () => {
  const person = await registerAndLogin('profile');
  const email = person.username + '@example.com';
  const saved = await request('/api/auth/me', { method: 'PATCH', token: person.token, body: {
    displayName: 'Test Person', email, phone: '+48 123 456 789', city: 'Warszawa', address: 'Test Street 1', role: 'admin',
  } });
  assert.equal(saved.response.status, 200);
  assert.equal(saved.body.user.role, 'user');
  assert.equal(saved.body.user.email, email);
  assert.equal('password' in saved.body.user, false);
  const login = await request('/api/auth/login', { method: 'POST', body: { username: email.toUpperCase(), password: person.password } });
  assert.equal(login.response.status, 200);
  const other = await registerAndLogin('duplicate-email');
  assert.equal((await request('/api/auth/me', { method: 'PATCH', token: other.token, body: { email: email.toUpperCase() } })).response.status, 409);
  assert.equal((await request('/api/auth/password', { method: 'POST', token: person.token, body: { currentPassword: 'incorrect', newPassword: 'UpdatedPassword123!' } })).response.status, 400);
  const changed = await request('/api/auth/password', { method: 'POST', token: person.token, body: { currentPassword: person.password, newPassword: 'UpdatedPassword123!' } });
  assert.equal(changed.response.status, 200);
  assert.equal((await request('/api/auth/me', { token: person.token })).response.status, 401);
  assert.equal((await request('/api/auth/me', { token: login.body.token })).response.status, 401);
  assert.equal((await request('/api/auth/login', { method: 'POST', body: { username: email, password: person.password } })).response.status, 401);
  const fresh = await request('/api/auth/login', { method: 'POST', body: { username: email, password: 'UpdatedPassword123!' } });
  assert.equal(fresh.response.status, 200);
  assert.equal((await request('/api/auth/logout', { method: 'POST', token: fresh.body.token })).response.status, 200);
  assert.equal((await request('/api/auth/me', { token: fresh.body.token })).response.status, 401);
});

test('three roles enforce moderation rights, account suspension and listing visibility', async () => {
  const moderator = await registerAndLogin('moderator');
  const owner = await registerAndLogin('moderated-owner');
  assert.equal((await request('/api/staff/users', { token: owner.token })).response.status, 403);
  assert.equal((await request('/api/staff/users/' + owner.user.id, { method: 'PATCH', token: moderator.token, body: { role: 'moderator', reason: 'Attempt elevation' } })).response.status, 403);
  const promoted = await request('/api/staff/users/' + moderator.user.id, { method: 'PATCH', token: adminToken, body: { role: 'moderator', reason: 'Appointed by administrator' } });
  assert.equal(promoted.response.status, 200);
  assert.equal((await request('/api/auth/me', { token: moderator.token })).response.status, 401);
  const relog = await request('/api/auth/login', { method: 'POST', body: { username: moderator.username, password: moderator.password } });
  const token = relog.body.token;
  assert.equal(relog.body.user.role, 'moderator');
  assert.equal((await request('/api/staff/users', { token })).response.status, 403);
  assert.equal((await request('/api/staff/products', { token })).response.status, 200);
  const product = await request('/api/products', { method: 'POST', token: owner.token, body: productPayload() });
  assert.equal(product.response.status, 201);
  const id = product.body.id;
  assert.equal((await request('/api/staff/products/' + id + '/moderation', { method: 'PATCH', token, body: { status: 'hidden', reason: 'Misleading listing details' } })).response.status, 200);
  assert.equal((await request('/api/products/' + id)).response.status, 404);
  assert.equal((await request('/api/products/' + id, { token: owner.token })).response.status, 200);
  assert.equal((await request('/api/products')).body.some((p) => p.id === id), false);
  assert.equal((await request('/api/orders', { method: 'POST', token: moderator.token, body: { items: [{ id, qty: 1 }] } })).response.status, 401);
  assert.equal((await request('/api/orders', { method: 'POST', token, body: { items: [{ id, qty: 1 }] } })).response.status, 409);
  // An owner edit cannot reset the independent moderation flag.
  assert.equal((await request('/api/products/' + id, { method: 'PATCH', token: owner.token, body: { title: 'Updated listing title' } })).response.status, 200);
  assert.equal((await request('/api/products/' + id)).response.status, 404);
  assert.equal((await request('/api/staff/products/' + id + '/moderation', { method: 'PATCH', token, body: { status: 'approved', reason: 'Listing verified after correction' } })).response.status, 200);
  assert.equal((await request('/api/products/' + id)).response.status, 200);
  assert.equal((await request('/api/staff/users/' + owner.user.id, { method: 'PATCH', token: adminToken, body: { accountStatus: 'suspended', reason: 'Repeated listing violations' } })).response.status, 200);
  assert.equal((await request('/api/auth/me', { token: owner.token })).response.status, 401);
  assert.equal((await request('/api/auth/login', { method: 'POST', body: { username: owner.username, password: owner.password } })).response.status, 403);
  assert.equal((await request('/api/products/' + id)).response.status, 404);
  const adminMe = await request('/api/auth/me', { token: adminToken });
  assert.equal((await request('/api/staff/users/' + adminMe.body.user.id, { method: 'PATCH', token: adminToken, body: { role: 'user', reason: 'Self demotion attempt' } })).response.status, 403);
  const log = await request('/api/staff/log', { token });
  assert.equal(log.response.status, 200);
  assert.ok(log.body.some((entry) => entry.targetId === id && entry.action === 'listing.hidden'));
});

test('public catalog keeps a small labelled showcase without selling sample stock', async () => {
  const { SHOWCASE_IDS } = require('../backend/utils/catalog');
  process.env.DEMO_CATALOG_ENABLED = 'false';
  try {
    const list = await request('/api/products');
    const samples = list.body.filter((product) => product.isDemo);
    assert.equal(samples.length, SHOWCASE_IDS.length);
    assert.ok(samples.every((product) => SHOWCASE_IDS.includes(product.id)));
    assert.equal((await request('/api/products/demo-iphone-15-used-blue')).response.status, 404);
    const buyer = await registerAndLogin('showcase-buyer');
    assert.equal((await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: SHOWCASE_IDS[0], qty: 1 }] } })).response.status, 409);
  } finally { process.env.DEMO_CATALOG_ENABLED = 'true'; }
});

test('GET /api/health reports a healthy API', async () => {
  const result = await request('/api/health');

  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body, { status: 'ok', service: 'na-shary-api' });
});

test('catalog assistant turns natural language into regional product matches', async () => {
  const product = await createProduct({
    title: 'Apple iPhone 15 Pro assistant test',
    category: 'Smartfony',
    region: 'pl',
    condition: 'used',
    price: 2199,
    brand: 'Apple',
    model: 'iPhone 15 Pro',
  });
  const result = await request('/api/marketplace/assistant?q=u%C5%BCywany%20iPhone%2015%20Pro%20do%202500%20z%C5%82&region=pl&language=pl');
  assert.equal(result.response.status, 200);
  assert.equal(result.body.filters.condition, 'used');
  assert.equal(result.body.filters.maxPrice, 2500);
  assert.ok(result.body.results.some((item) => item.id === product.id));
  const ukQuery = new URLSearchParams({ q: 'вживаний iPhone 15 Pro до 2500', region: 'pl', language: 'uk' });
  const ukAssistant = await request(`/api/marketplace/assistant?${ukQuery}`);
  assert.equal(ukAssistant.response.status, 200);
  const catalogResults = await request(`/api/products?${ukAssistant.body.catalogQuery}&region=pl`);
  assert.equal(catalogResults.response.status, 200);
  assert.ok(catalogResults.body.some((item) => item.id === product.id));
  const defaultNew = await request('/api/marketplace/assistant?q=iPhone&region=pl');
  assert.equal(defaultNew.body.filters.condition, 'new');
  assert.ok(defaultNew.body.results.every((item) => item.condition === 'new'));

});

test('device specification lookup fills common phone data', async () => {
  const result = await request('/api/device-specs?q=iPhone%2015', { token: adminToken });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.results[0].model, 'iPhone 15');
  assert.match(result.body.results[0].specs.battery, /mAh/);
  assert.match(result.body.results[0].specs.mainCamera, /MP/);
});

test('newsletter subscriptions are validated and can be updated', async () => {
  const subscribed = await request('/api/marketplace/newsletter', {
    method: 'POST',
    body: { email: 'reader@example.com', language: 'pl', region: 'pl' },
  });
  assert.equal(subscribed.response.status, 201);
  assert.deepEqual(subscribed.body, { email: 'reader@example.com', subscribed: true });

  const updated = await request('/api/marketplace/newsletter', {
    method: 'POST',
    body: { email: 'READER@example.com', language: 'uk', region: 'ua' },
  });
  assert.equal(updated.response.status, 201);

  const invalid = await request('/api/marketplace/newsletter', {
    method: 'POST',
    body: { email: 'not-an-email' },
  });
  assert.equal(invalid.response.status, 400);
});

test('the seed is idempotent and creates an admin that can use /auth/me', async () => {
  await seed();

  const db = database.getDB();
  const adminCount = db
    .prepare('SELECT COUNT(*) AS count FROM users WHERE username = ? AND role = ?')
    .get(process.env.ADMIN_USERNAME, 'admin').count;
  assert.equal(adminCount, 1);
  const demoProductCount = db
    .prepare("SELECT COUNT(*) AS count FROM products WHERE id LIKE 'demo-%'")
    .get().count;
  assert.equal(demoProductCount, DEMO_PRODUCTS.length);

  const me = await request('/api/auth/me', { token: adminToken });
  assert.equal(me.response.status, 200);
  assert.equal(me.body.user.username, process.env.ADMIN_USERNAME);
  assert.equal(me.body.user.role, 'admin');
  assert.equal(Object.hasOwn(me.body.user, 'password'), false);
});

test('registration always creates a regular user and login rejects bad credentials', async () => {
  const username = uniqueUsername('customer');
  const password = 'CustomerPass123!';

  const missingFields = await request('/api/auth/register', {
    method: 'POST',
    body: { username },
  });
  assert.equal(missingFields.response.status, 400);

  const registered = await request('/api/auth/register', {
    method: 'POST',
    body: { username, password, role: 'admin' },
  });
  assert.equal(registered.response.status, 201);
  assert.equal(registered.body.user.role, 'user');
  const storedUser = database
    .getDB()
    .prepare('SELECT password, role FROM users WHERE username = ?')
    .get(username);
  assert.equal(storedUser.role, 'user');
  assert.notEqual(storedUser.password, password);
  assert.match(storedUser.password, /^\$2[aby]\$/);

  const duplicate = await request('/api/auth/register', {
    method: 'POST',
    body: { username, password },
  });
  assert.equal(duplicate.response.status, 409);

  const badLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { username, password: 'DefinitelyWrong123!' },
  });
  assert.equal(badLogin.response.status, 401);

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  assert.equal(login.response.status, 200);

  const me = await request('/api/auth/me', { token: login.body.token });
  assert.equal(me.response.status, 200);
  assert.equal(me.body.user.username, username);
  assert.equal(me.body.user.role, 'user');

  const avatar = 'data:image/png;base64,iVBORw0KGgo=';
  const profile = await request('/api/auth/me', {
    method: 'PATCH',
    token: login.body.token,
    body: { avatar },
  });
  assert.equal(profile.response.status, 200);
  assert.equal(profile.body.user.avatar, avatar);

  const refreshed = await request('/api/auth/me', { token: login.body.token });
  assert.equal(refreshed.body.user.avatar, avatar);
});

test('users manage their own validated listings while admins can moderate them', async () => {
  const owner = await registerAndLogin('listing-owner');
  const stranger = await registerAndLogin('listing-stranger');

  const unauthenticated = await request('/api/products', {
    method: 'POST',
    body: productPayload(),
  });
  assert.equal(unauthenticated.response.status, 401);

  const invalid = await request('/api/products', {
    method: 'POST',
    token: owner.token,
    body: productPayload({ title: '', condition: 'broken', stock: -1 }),
  });
  assert.equal(invalid.response.status, 400);
  assert.equal(invalid.body.code, 'VALIDATION_ERROR');
  assert.equal(Array.isArray(invalid.body.details), true);

  const created = await request('/api/products', {
    method: 'POST',
    token: owner.token,
    body: productPayload({ seller: 'Spoofed Seller', sellerType: 'store' }),
  });
  assert.equal(created.response.status, 201);
  const product = created.body;
  assert.equal(typeof product.id, 'string');
  assert.equal(product.condition, 'used');
  assert.equal(product.brand, 'Apple');
  assert.equal(product.stock, 3);
  assert.equal(product.delivery, 'both');
  assert.equal(product.region, 'pl');
  assert.equal(product.currency, 'PLN');
  assert.equal(product.seller, owner.username);
  assert.equal(product.sellerType, 'private');
  assert.deepEqual(product.images, ['https://example.com/iphone-15.jpg']);
  assert.deepEqual(product.specs, {
    screen: '6.1″',
    processor: 'Apple A16',
    ram: '6 GB',
    storage: '128 GB',
    os: 'iOS',
  });

  const detail = await request(`/api/products/${product.id}`);
  assert.equal(detail.response.status, 200);
  assert.equal(detail.body.id, product.id);

  const filtered = await request('/api/products?q=iPhone&brand=Apple&condition=used&inStock=true');
  assert.equal(filtered.response.status, 200);
  assert.equal(
    filtered.body.some((item) => item.id === product.id),
    true
  );

  const technicalFilter = await request(
    '/api/products?processor=Apple%20A16&screen=6.1%E2%80%B3&sort=title_asc'
  );
  assert.equal(technicalFilter.response.status, 200);
  assert.equal(
    technicalFilter.body.some((item) => item.id === product.id),
    true
  );

  const invalidFilter = await request('/api/products?condition=damaged');
  assert.equal(invalidFilter.response.status, 400);

  const ukrainianProduct = await createProduct({
    title: 'ASUS Zenbook regional listing',
    region: 'ua',
    price: 45000,
    location: 'Kyiv',
  });
  assert.equal(ukrainianProduct.region, 'ua');
  assert.equal(ukrainianProduct.currency, 'UAH');

  const ukrainianCatalog = await request('/api/products?region=ua');
  assert.equal(ukrainianCatalog.response.status, 200);
  assert.equal(
    ukrainianCatalog.body.some((item) => item.id === ukrainianProduct.id),
    true
  );
  assert.equal(
    ukrainianCatalog.body.every((item) => item.region === 'ua'),
    true
  );

  const invalidRegion = await request('/api/products?region=world');
  assert.equal(invalidRegion.response.status, 400);

  const ownerListings = await request('/api/products/mine', { token: owner.token });
  assert.equal(ownerListings.response.status, 200);
  assert.equal(
    ownerListings.body.some((item) => item.id === product.id),
    true
  );

  const strangerListings = await request('/api/products/mine', { token: stranger.token });
  assert.equal(strangerListings.response.status, 200);
  assert.equal(
    strangerListings.body.some((item) => item.id === product.id),
    false
  );

  const adminListings = await request('/api/products/mine', { token: adminToken });
  assert.equal(adminListings.response.status, 200);
  assert.equal(
    adminListings.body.some((item) => item.id === product.id),
    false
  );

  const forbiddenUpdate = await request(`/api/products/${product.id}`, {
    method: 'PATCH',
    token: stranger.token,
    body: { price: 2199 },
  });
  assert.equal(forbiddenUpdate.response.status, 403);

  const updated = await request(`/api/products/${product.id}`, {
    method: 'PATCH',
    token: owner.token,
    body: { price: 2199, stock: 2, seller: 'Another Spoof' },
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.price, 2199);
  assert.equal(updated.body.stock, 2);
  assert.equal(updated.body.seller, owner.username);

  const moderated = await request(`/api/products/${product.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { location: 'Krakow' },
  });
  assert.equal(moderated.response.status, 200);
  assert.equal(moderated.body.location, 'Krakow');

  const forbiddenDelete = await request(`/api/products/${product.id}`, {
    method: 'DELETE',
    token: stranger.token,
  });
  assert.equal(forbiddenDelete.response.status, 403);

  const deleted = await request(`/api/products/${product.id}`, {
    method: 'DELETE',
    token: owner.token,
  });
  assert.equal(deleted.response.status, 204);

  const missing = await request(`/api/products/${product.id}`);
  assert.equal(missing.response.status, 404);
});

test('listing owners cannot buy, watch or open a chat with themselves, including admins', async () => {
  const product = await createProduct();
  const buyer = await registerAndLogin('self-action-buyer');
  for (const [path, body, status] of [
    ['/api/orders', { items: [{ id: product.id, qty: 1 }] }, 403],
    ['/api/marketplace/alerts', { productId: product.id, targetPrice: 2000 }, 403],
    ['/api/chats', { productId: product.id }, 400],
  ]) {
    const rejected = await request(path, { method: 'POST', token: adminToken, body });
    assert.equal(rejected.response.status, status, JSON.stringify(rejected.body));
  }
  const unchanged = await request(`/api/products/${product.id}`);
  assert.equal(unchanged.body.stock, product.stock);
  const chat = await request('/api/chats', { method: 'POST', token: buyer.token, body: { productId: product.id } });
  assert.equal(chat.response.status, 201);
  const alert = await request('/api/marketplace/alerts', { method: 'POST', token: buyer.token, body: { productId: product.id, targetPrice: 2000 } });
  assert.equal(alert.response.status, 201);
});

test('cancelling an order restores stock exactly once even for simultaneous requests', async () => {
  const product = await createProduct({ stock: 2 });
  const buyer = await registerAndLogin('cancel-stock');
  const ordered = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: product.id, qty: 2 }] } });
  assert.equal(ordered.response.status, 201);
  assert.equal((await request(`/api/products/${product.id}`)).body.stock, 0);
  const cancelled = await Promise.all([1, 2].map(() => request(`/api/orders/${ordered.body.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'cancelled' } })));
  assert.deepEqual(cancelled.map((item) => item.response.status).sort(), [200, 409]);
  assert.equal((await request(`/api/products/${product.id}`)).body.stock, 2);
  assert.equal((await request(`/api/orders/${ordered.body.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'cancelled' } })).response.status, 409);
  assert.equal((await request(`/api/products/${product.id}`)).body.stock, 2);
});

test('orders calculate totals on the server and enforce ownership', async () => {
  const product = await createProduct({
    title: 'Sony WH-1000XM5',
    price: 399.99,
    brand: 'Sony',
    condition: 'new',
    stock: 5,
  });
  const buyer = await registerAndLogin('order-owner');
  const stranger = await registerAndLogin('order-stranger');
  const europeanProduct = await createProduct({
    title: 'EU regional monitor',
    price: 299.99,
    region: 'eu',
    location: 'Berlin',
  });

  const unauthenticated = await request('/api/orders', {
    method: 'POST',
    body: { items: [{ id: product.id, qty: 2 }] },
  });
  assert.equal(unauthenticated.response.status, 401);

  const invalidQuantity = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: { items: [{ id: product.id, qty: 0 }] },
  });
  assert.equal(invalidQuantity.response.status, 400);

  const mixedRegions = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: {
      items: [
        { id: product.id, qty: 1 },
        { id: europeanProduct.id, qty: 1 },
      ],
    },
  });
  assert.equal(mixedRegions.response.status, 400);
  assert.equal(mixedRegions.body.code, 'MIXED_REGIONS');

  const created = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: {
      items: [{ id: product.id, qty: 2 }],
      total: 0.01,
    },
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.body.userId, buyer.user.id);
  assert.equal(created.body.total, 799.98);
  assert.equal(created.body.status, 'created');
  assert.equal(created.body.region, 'pl');
  assert.equal(created.body.currency, 'PLN');
  assert.equal(created.body.items[0].id, product.id);
  assert.equal(created.body.items[0].title, 'Sony WH-1000XM5');
  assert.equal(created.body.items[0].price, 399.99);
  assert.equal(created.body.items[0].qty, 2);
  assert.equal(created.body.items[0].lineTotal, 799.98);
  assert.equal(created.body.items[0].region, 'pl');
  assert.equal(created.body.items[0].currency, 'PLN');

  const productAfterOrder = await request(`/api/products/${product.id}`);
  assert.equal(productAfterOrder.response.status, 200);
  assert.equal(productAfterOrder.body.stock, 3);

  const insufficientStock = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: { items: [{ id: product.id, qty: 4 }] },
  });
  assert.equal(insufficientStock.response.status, 409);

  const ownOrder = await request(`/api/orders/${created.body.id}`, { token: buyer.token });
  assert.equal(ownOrder.response.status, 200);
  assert.equal(ownOrder.body.id, created.body.id);

  const forbidden = await request(`/api/orders/${created.body.id}`, { token: stranger.token });
  assert.equal(forbidden.response.status, 403);

  const adminRead = await request(`/api/orders/${created.body.id}`, { token: adminToken });
  assert.equal(adminRead.response.status, 200);

  const ownerOrders = await request('/api/orders', { token: buyer.token });
  assert.equal(ownerOrders.response.status, 200);
  assert.equal(Array.isArray(ownerOrders.body), true);
  assert.equal(
    ownerOrders.body.some((order) => order.id === created.body.id),
    true
  );

  const strangerOrders = await request('/api/orders', { token: stranger.token });
  assert.equal(strangerOrders.response.status, 200);
  assert.equal(
    strangerOrders.body.some((order) => order.id === created.body.id),
    false
  );

  const adminOrders = await request('/api/orders', { token: adminToken });
  assert.equal(adminOrders.response.status, 200);
  assert.equal(
    adminOrders.body.some((order) => order.id === created.body.id),
    true
  );

  const missingProduct = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: { items: [{ id: 'missing-product-id', qty: 1 }] },
  });
  assert.equal(missingProduct.response.status, 409);
});

test('checkout exposes regional carriers and validates delivery and payment details', async () => {
  const options = await request('/api/orders/options?region=pl');
  assert.equal(options.response.status, 200);
  assert.equal(options.body.region, 'pl');
  assert.equal(options.body.delivery.some((item) => item.id === 'inpost_locker'), true);
  assert.deepEqual(options.body.payments, ['cash_on_delivery', 'cash_on_pickup']);

  const uaOptions = await request('/api/orders/options?region=ua');
  assert.equal(uaOptions.response.status, 200);
  assert.equal(uaOptions.body.delivery.some((item) => item.id === 'ukrposhta_branch'), true);
  assert.equal(uaOptions.body.delivery.some((item) => item.id === 'ukrposhta_courier'), true);

  const euOptions = await request('/api/orders/options?region=eu');
  assert.equal(euOptions.response.status, 200);
  assert.deepEqual(euOptions.body.payments, ['cash_on_pickup']);
  assert.deepEqual(euOptions.body.delivery.map((item) => item.id), ['pickup_seller']);

  const product = await createProduct({
    title: 'Phone with regional delivery',
    price: 1000,
    stock: 2,
    region: 'pl',
    delivery: 'both',
  });
  const buyer = await registerAndLogin('fulfillment-buyer');
  const ordersBefore = (await database.getDB().prepare('SELECT COUNT(*) AS total FROM orders').get()).total;
  for (const method of ['card', 'blik', 'google_pay', 'paypal', 'bank_transfer', 'sepa_transfer']) {
    const blocked = await request('/api/orders', { method: 'POST', token: buyer.token, body: {
      items: [{ id: product.id, qty: 1 }], checkout: { deliveryOption: 'pickup_seller', paymentMethod: method },
    } });
    assert.equal(blocked.response.status, 400);
    assert.equal(blocked.body.code, 'PAYMENT_METHOD_UNAVAILABLE');
  }
  assert.equal((await database.getDB().prepare('SELECT COUNT(*) AS total FROM orders').get()).total, ordersBefore);
  assert.equal((await database.getDB().prepare('SELECT stock FROM products WHERE id = ?').get(product.id)).stock, 2);
  const missingPoint = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: {
      items: [{ id: product.id, qty: 1 }],
      checkout: { deliveryOption: 'inpost_locker', paymentMethod: 'cash_on_delivery' },
    },
  });
  assert.equal(missingPoint.response.status, 400);
  assert.equal(missingPoint.body.code, 'DELIVERY_POINT_REQUIRED');

  const created = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: {
      items: [{ id: product.id, qty: 1 }],
      checkout: {
        customerName: 'Anna Nowak',
        phone: '+48123123123',
        email: 'anna@example.com',
        city: 'Warszawa',
        deliveryPoint: 'WAW01M',
        deliveryOption: 'inpost_locker',
        paymentMethod: 'cash_on_delivery',
      },
    },
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.body.shipping, 14.99);
  assert.equal(created.body.total, 1014.99);
  assert.equal(created.body.checkout.deliveryCarrier, 'InPost');
  assert.equal(created.body.checkout.deliveryKind, 'point');
  assert.equal(created.body.checkout.paymentMethod, 'cash_on_delivery');
  assert.equal(created.body.checkout.paymentStatus, 'due_on_delivery');
  assert.equal(created.body.checkout.packageCount, 1);
});

test('regional promo codes are calculated on the server and can be used once per user', async () => {
  const product = await createProduct({
    title: 'Promo eligible accessory',
    price: 100,
    stock: 3,
    region: 'pl',
    condition: 'new',
  });
  const buyer = await registerAndLogin('promo-buyer');
  const usedProduct = await createProduct({
    title: 'Used item outside discount scope',
    price: 120,
    stock: 1,
    region: 'pl',
    condition: 'used',
  });
  const checkout = {
    customerName: 'Jan Kowalski',
    phone: '+48123123123',
    email: 'jan@example.com',
    deliveryMethod: 'shipping',
    address: 'Testowa 1, Warszawa',
    comment: 'Please call before delivery',
  };

  const rejectedUsedDiscount = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: { items: [{ id: usedProduct.id, qty: 1 }], promoCode: 'STARTPL10', ...checkout },
  });
  assert.equal(rejectedUsedDiscount.response.status, 400);
  assert.equal(rejectedUsedDiscount.body.code, 'PROMO_NOT_APPLICABLE');

  const discounted = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: { items: [{ id: product.id, qty: 1 }], promoCode: 'startpl10', ...checkout },
  });
  assert.equal(discounted.response.status, 201);
  assert.equal(discounted.body.subtotal, 100);
  assert.equal(discounted.body.discount, 10);
  assert.equal(discounted.body.shipping, 19.99);
  assert.equal(discounted.body.total, 109.99);
  assert.equal(discounted.body.promoCode, 'STARTPL10');
  assert.equal(discounted.body.checkout.customerName, 'Jan Kowalski');
  assert.equal(discounted.body.checkout.deliveryMethod, 'shipping');

  const reused = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: { items: [{ id: product.id, qty: 1 }], promoCode: 'STARTPL10', ...checkout },
  });
  assert.equal(reused.response.status, 400);
  assert.equal(reused.body.code, 'INVALID_PROMO_CODE');
});

test('buyers and sellers can exchange protected product messages', async () => {
  const product = await createProduct({ title: 'Chat enabled laptop', stock: 1 });
  const buyer = await registerAndLogin('chat-buyer');
  const stranger = await registerAndLogin('chat-stranger');

  const opened = await request('/api/chats', {
    method: 'POST',
    token: buyer.token,
    body: { productId: product.id },
  });
  assert.equal(opened.response.status, 201);
  assert.equal(opened.body.productId, product.id);
  assert.equal(opened.body.buyerId, buyer.user.id);

  const sent = await request(`/api/chats/${opened.body.id}/messages`, {
    method: 'POST',
    token: buyer.token,
    body: { body: 'Czy laptop ma oryginalną ładowarkę?' },
  });
  assert.equal(sent.response.status, 201);
  assert.equal(sent.body.senderId, buyer.user.id);

  const sellerInbox = await request('/api/chats', { token: adminToken });
  assert.equal(sellerInbox.response.status, 200);
  assert.equal(
    sellerInbox.body.some((chat) => chat.id === opened.body.id),
    true
  );

  const sellerRead = await request(`/api/chats/${opened.body.id}/messages`, { token: adminToken });
  assert.equal(sellerRead.response.status, 200);
  assert.equal(sellerRead.body.messages[0].body, 'Czy laptop ma oryginalną ładowarkę?');

  const sellerCannotDelete = await request(
    `/api/chats/${opened.body.id}/messages/${sent.body.id}`,
    {
      method: 'DELETE',
      token: adminToken,
    }
  );
  assert.equal(sellerCannotDelete.response.status, 403);

  const removedMessage = await request(`/api/chats/${opened.body.id}/messages/${sent.body.id}`, {
    method: 'DELETE',
    token: buyer.token,
  });
  assert.equal(removedMessage.response.status, 200);
  const afterDelete = await request(`/api/chats/${opened.body.id}/messages`, {
    token: buyer.token,
  });
  assert.equal(afterDelete.body.messages.length, 0);

  const priceOffer = await request(`/api/chats/${opened.body.id}/offers`, {
    method: 'POST',
    token: buyer.token,
    body: { amount: 2200 },
  });
  assert.equal(priceOffer.response.status, 201);
  assert.equal(priceOffer.body.amount, 2200);

  const accepted = await request(`/api/chats/${opened.body.id}/offers/${priceOffer.body.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { action: 'accept' },
  });
  assert.equal(accepted.response.status, 200);
  assert.equal(accepted.body.status, 'accepted');

  const negotiatedOrder = await request('/api/orders', {
    method: 'POST',
    token: buyer.token,
    body: { items: [{ id: product.id, qty: 1 }] },
  });
  assert.equal(negotiatedOrder.response.status, 201);
  assert.equal(negotiatedOrder.body.total, 2200);
  assert.equal(negotiatedOrder.body.items[0].negotiated, true);
  assert.equal(negotiatedOrder.body.items[0].listPrice, 2499.5);

  for (const status of ['confirmed', 'shipped', 'delivered', 'completed']) {
    const updatedStatus = await request(`/api/orders/${negotiatedOrder.body.id}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status },
    });
    assert.equal(updatedStatus.response.status, 200);
    assert.equal(updatedStatus.body.status, status);
  }

  const reviewEligibility = await request(
    `/api/trust/products/${product.id}/review-eligibility`,
    { token: buyer.token }
  );
  assert.equal(reviewEligibility.response.status, 200);
  assert.equal(reviewEligibility.body.eligible, true);
  assert.equal(reviewEligibility.body.orderId, negotiatedOrder.body.id);

  const review = await request('/api/trust/reviews', {
    method: 'POST',
    token: buyer.token,
    body: {
      orderId: negotiatedOrder.body.id,
      productId: product.id,
      rating: 5,
      comment: 'Wszystko zgodne z opisem.',
    },
  });
  assert.equal(review.response.status, 201);

  const eligibilityAfterReview = await request(
    `/api/trust/products/${product.id}/review-eligibility`,
    { token: buyer.token }
  );
  assert.equal(eligibilityAfterReview.response.status, 200);
  assert.equal(eligibilityAfterReview.body.eligible, false);
  assert.equal(eligibilityAfterReview.body.reason, 'already_reviewed');

  const ratedProduct = await request(`/api/products/${product.id}`);
  assert.equal(ratedProduct.response.status, 200);
  assert.equal(ratedProduct.body.sellerRating, 5);
  assert.equal(ratedProduct.body.sellerReviewCount, 1);
  assert.equal(ratedProduct.body.sellerVerified, true);

  const verified = await request(`/api/trust/users/${stranger.user.id}/verification`, {
    method: 'PATCH',
    token: adminToken,
    body: { verified: true },
  });
  assert.equal(verified.response.status, 200);
  assert.equal(verified.body.verificationStatus, 'verified');

  const forbidden = await request(`/api/chats/${opened.body.id}/messages`, {
    token: stranger.token,
  });
  assert.equal(forbidden.response.status, 404);
});

test('daily mini-games issue server-side personal promo codes', async () => {
  const product = await createProduct({
    title: 'Reward test device',
    price: 200,
    stock: 3,
    region: 'pl',
    condition: 'new',
  });
  const player = await registerAndLogin('reward-player');
  const intruder = await registerAndLogin('reward-intruder');

  const spin = await earnShipping(player.token, 'pl');
  assert.equal(spin.response.status, 200);
  assert.equal(spin.body.won, true);
  assert.match(spin.body.rewardCode, /^SPIN-[A-F0-9]{8}$/);
  assert.equal(spin.body.rewardType, 'shipping');
  assert.equal(spin.body.percent, 0);
  assert.equal(spin.body.giftKey, null);
  assert.equal(spin.body.maxDiscountCents, 2000);
  assert.equal(spin.body.currency, 'PLN');
  assert.equal(spin.body.expiresInDays, 7);
  assert.ok(spin.body.expiresAt > Date.now());

  const stolen = await request('/api/orders', {
    method: 'POST',
    token: intruder.token,
    body: { items: [{ id: product.id, qty: 1 }], promoCode: spin.body.rewardCode },
  });
  assert.equal(stolen.response.status, 400);
  assert.equal(stolen.body.code, 'INVALID_PROMO_CODE');

  const usedRewardProduct = await createProduct({ title: 'Used reward exclusion', condition: 'used', price: 200, stock: 3 });
  for (const items of [[{ id: usedRewardProduct.id, qty: 1 }], [{ id: usedRewardProduct.id, qty: 1 }, { id: product.id, qty: 1 }]]) {
    const rejected = await request('/api/orders', { method: 'POST', token: player.token, body: { items, promoCode: spin.body.rewardCode } });
    assert.equal(rejected.response.status, 400);
    assert.equal(rejected.body.code, 'PROMO_NOT_APPLICABLE');
  }

  const rewardedOrder = await request('/api/orders', {
    method: 'POST',
    token: player.token,
    body: {
      items: [{ id: product.id, qty: 1 }],
      promoCode: spin.body.rewardCode,
      deliveryMethod: 'shipping',
    },
  });
  assert.equal(rewardedOrder.response.status, 201);
  if (spin.body.rewardType === 'shipping') {
    assert.equal(rewardedOrder.body.shippingDiscount, 19.99);
  } else {
    assert.equal(rewardedOrder.body.discount > 0, true);
    assert.equal(spin.body.percent <= 10, true);
  }

  const repeatedSpin = await earnShipping(player.token, 'pl');
  assert.equal(repeatedSpin.response.status, 200);
  assert.equal(repeatedSpin.body.used, true);
  assert.equal(repeatedSpin.body.rewardCode, null);

  const legacyQuiz = await request('/api/rewards/quiz', { method: 'POST', token: player.token, body: { region: 'pl', answer: 'ssd' } });
  assert.equal(legacyQuiz.response.status, 400);
  const dailyQuiz = await request('/api/rewards/quiz?language=en', { token: player.token });
  const sameDailyQuiz = await request('/api/rewards/quiz?language=uk', { token: player.token });
  assert.deepEqual(dailyQuiz.body.questions.map((question) => [question.id, question.options.map((option) => option.value)]), sameDailyQuiz.body.questions.map((question) => [question.id, question.options.map((option) => option.value)]));
  assert.equal(dailyQuiz.body.questions.some((question) => 'answer' in question || question.options.some((option) => 'correct' in option)), false);
  const correctAnswers = { 'dock': 'data', 'ssd-fit': 'nvme', 'charging': 'proper', 'band': 'unavailable', 'refresh-path': 'link', 'battery-ratio': '70', 'backup-check': 'restore', 'ram-config': 'add16', 'network': 'near', 'video-transfer': '120', 'model-match': 'sku', 'storage-needs': '14' };
  const fullAnswers = dailyQuiz.body.questions.map((question) => ({ questionId: question.id, answer: correctAnswers[question.id] }));
  const incompleteQuiz = await request('/api/rewards/quiz', { method: 'POST', token: player.token, body: { region: 'pl', answers: fullAnswers.slice(0, 7) } });
  assert.equal(incompleteQuiz.response.status, 400);
  const quiz = await submitQuiz(player.token, dailyQuiz.body, fullAnswers);
  assert.equal(quiz.response.status, 200);
  assert.equal(quiz.body.percent, 10);
  assert.equal(quiz.body.maxDiscountCents, 30000);
  assert.equal(quiz.body.giftKey, null);
  assert.match(quiz.body.rewardCode, /^QUIZ-[A-F0-9]{8}$/);
  const expensiveRewardProduct = await createProduct({ title: 'Reward cap device', condition: 'new', price: 9999, stock: 2 });
  const cappedOrder = await request('/api/orders', { method: 'POST', token: player.token, body: { items: [{ id: expensiveRewardProduct.id, qty: 1 }], promoCode: quiz.body.rewardCode } });
  assert.equal(cappedOrder.response.status, 201);
  assert.equal(cappedOrder.body.discount, 300);
  assert.equal(cappedOrder.body.rewardGift, null);
  const reusedCode = await request('/api/orders', { method: 'POST', token: player.token, body: { items: [{ id: expensiveRewardProduct.id, qty: 1 }], promoCode: quiz.body.rewardCode } });
  assert.equal(reusedCode.response.status, 400);


  const usedQuiz = await request('/api/rewards/quiz?language=pl', {
    token: player.token,
  });
  assert.equal(usedQuiz.response.status, 200);
  assert.equal(usedQuiz.body.attempted, true);
  assert.equal(usedQuiz.body.previousResult.rewardCode, quiz.body.rewardCode);

  const localizedQuestion = await request('/api/rewards/quiz?language=uk', {
    token: intruder.token,
  });
  assert.equal(localizedQuestion.response.status, 200);
  assert.equal(localizedQuestion.body.total, 8);
  assert.equal(localizedQuestion.body.requiredCorrect, 7);
  assert.match(localizedQuestion.body.questions[0].prompt, /[А-Яа-яІіЇїЄє]/);
  assert.equal(Array.isArray(localizedQuestion.body.questions[0].options), true);
  const sevenAnswers = localizedQuestion.body.questions.map((question, index) => ({ questionId: question.id, answer: index ? correctAnswers[question.id] : question.options.find((option) => option.value !== correctAnswers[question.id]).value }));
  const sevenQuiz = await submitQuiz(intruder.token, localizedQuestion.body, sevenAnswers);
  assert.equal(sevenQuiz.response.status, 200);
  assert.equal(sevenQuiz.body.correct, 7);
  assert.equal(sevenQuiz.body.percent, 5);
  assert.equal(sevenQuiz.body.maxDiscountCents, 15000);
  const euShipping = await earnShipping(intruder.token, 'eu');
  assert.equal(euShipping.body.maxDiscountCents, 800);
  const euProduct = await createProduct({ title: 'EU delivery cap', region: 'eu', currency: 'EUR', condition: 'new', stock: 2 });
  const euOrder = await request('/api/orders', { method: 'POST', token: intruder.token, body: { items: [{ id: euProduct.id, qty: 1 }], promoCode: euShipping.body.rewardCode, checkout: { paymentMethod: 'cash_on_delivery', deliveryMethod: 'shipping' } } });
  assert.equal(euOrder.response.status, 400);
  assert.equal(euOrder.body.code, 'PAYMENT_METHOD_UNAVAILABLE');
  assert.equal((await database.getDB().prepare('SELECT COUNT(*) AS total FROM promo_redemptions WHERE code = ?').get(euShipping.body.rewardCode)).total, 0);
  assert.equal((await database.getDB().prepare('SELECT stock FROM products WHERE id = ?').get(euProduct.id)).stock, 2);


  const ticTacToe = await request('/api/rewards/tictactoe', {
    method: 'POST',
    token: player.token,
    body: {
      region: 'pl',
      board: ['X', 'O', null, 'X', 'O', null, 'X', null, null],
    },
  });
  assert.equal(ticTacToe.response.status, 400);
  assert.equal(ticTacToe.body.code, 'GAME_SESSION_REQUIRED');
});

test('tic-tac-toe records authoritative moves, isolates players and awards a win once', async () => {
  const player = await registerAndLogin('server-game');
  const outsider = await registerAndLogin('game-outsider');
  const start = await request('/api/rewards/tictactoe/start', { method: 'POST', token: player.token, body: { region: 'pl' } });
  assert.equal(start.response.status, 201);
  assert.deepEqual(start.body.board, Array(9).fill(null));
  const id = start.body.sessionId;
  assert.equal((await request(`/api/rewards/tictactoe/${id}`, { token: outsider.token })).response.status, 404);
  assert.equal((await request(`/api/rewards/tictactoe/${id}/moves`, { method: 'POST', token: outsider.token, body: { cell: 0, revision: 0 } })).response.status, 404);
  const invalid = await request(`/api/rewards/tictactoe/${id}/moves`, { method: 'POST', token: player.token, body: { cell: '0', revision: 0 } });
  assert.equal(invalid.response.status, 400);
  const concurrent = await Promise.all([0, 1].map((cell) => request(`/api/rewards/tictactoe/${id}/moves`, { method: 'POST', token: player.token, body: { cell, revision: 0, board: ['X','X','X'], region: 'ua' } })));
  assert.deepEqual(concurrent.map(({ response }) => response.status).sort(), [200, 409]);
  const current = await request('/api/rewards/tictactoe/current', { token: player.token });
  assert.equal(current.body.revision, 1);
  assert.equal(current.body.board.filter((cell) => cell === 'X').length, 1);
  assert.equal(current.body.board.filter((cell) => cell === 'O').length, 1);
  assert.equal(current.body.region, 'pl');
  assert.equal(current.body.reward, null);
  const occupied = current.body.board.findIndex(Boolean);
  assert.equal((await request(`/api/rewards/tictactoe/${id}/moves`, { method: 'POST', token: player.token, body: { cell: occupied, revision: 1 } })).response.status, 409);
  // Set a legal penultimate server board in this isolated test DB to exercise the reward transaction deterministically.
  await database.getDB().prepare('UPDATE tictactoe_sessions SET board = ?, revision = 2 WHERE id = ?').run(JSON.stringify(['X','O',null,'X','O',null,null,null,null]), id);
  const won = await request(`/api/rewards/tictactoe/${id}/moves`, { method: 'POST', token: player.token, body: { cell: 6, revision: 2 } });
  assert.equal(won.response.status, 200);
  assert.equal(won.body.winner, 'X');
  assert.equal(won.body.board.filter((cell) => cell === 'O').length, 2);
  assert.match(won.body.reward.rewardCode, /^TTT-[A-F0-9]{8}$/);
  assert.equal(won.body.reward.region, 'pl');
  assert.equal(won.body.reward.percent, 5);
  const replay = await request(`/api/rewards/tictactoe/${id}/moves`, { method: 'POST', token: player.token, body: { cell: 6, revision: 2 } });
  assert.equal(replay.response.status, 409);
  const restored = await request(`/api/rewards/tictactoe/${id}`, { token: player.token });
  assert.deepEqual(restored.body.reward, won.body.reward);
  const reset = await request('/api/rewards/tictactoe/start', { method: 'POST', token: player.token, body: { region: 'ua' } });
  assert.notEqual(reset.body.sessionId, id);
  assert.equal((await request(`/api/rewards/tictactoe/${id}`, { token: player.token })).response.status, 404);
  await database.getDB().prepare('UPDATE tictactoe_sessions SET board = ?, revision = 2 WHERE id = ?').run(JSON.stringify(['X','O',null,'X','O',null,null,null,null]), reset.body.sessionId);
  const dailyUsed = await request(`/api/rewards/tictactoe/${reset.body.sessionId}/moves`, { method: 'POST', token: player.token, body: { cell: 6, revision: 2 } });
  assert.equal(dailyUsed.response.status, 200);
  assert.equal(dailyUsed.body.reward.used, true);
  assert.equal(dailyUsed.body.reward.rewardCode, null);
  assert.equal((await database.getDB().prepare("SELECT COUNT(*) AS total FROM game_attempts WHERE userId = ? AND game = 'tictactoe'").get(player.user.id)).total, 1);
  assert.equal((await database.getDB().prepare('SELECT COUNT(*) AS total FROM tictactoe_sessions WHERE userId = ?').get(player.user.id)).total, 1);
  await database.getDB().prepare('UPDATE tictactoe_sessions SET expiresAt = ? WHERE userId = ?').run(Date.now() - 1, player.user.id);
  assert.equal((await request('/api/rewards/tictactoe/current', { token: player.token })).response.status, 410);
});

test('full cancellation releases a promo once while partial cancellation keeps it reserved', async () => {
  const checkout = { paymentMethod: 'cash_on_delivery', deliveryMethod: 'shipping' };
  const buyer = await registerAndLogin('cancel-promo');
  const secondSeller = await registerAndLogin('second-promo-seller');
  await request(`/api/staff/users/${secondSeller.user.id}`, { method: 'PATCH', token: adminToken, body: { canSellNew: true, reason: 'Approved test store' } });
  secondSeller.token = (await request('/api/auth/login', { method: 'POST', body: { username: secondSeller.username, password: secondSeller.password } })).body.token;
  const first = await createProduct({ title: 'First promo item', condition: 'new', price: 100, stock: 4 });
  const secondCreated = await request('/api/products', { method: 'POST', token: secondSeller.token, body: productPayload({ title: 'Second promo item', condition: 'new', price: 200, stock: 4 }) });
  assert.equal(secondCreated.response.status, 201);
  const second = secondCreated.body;
  const code = `CANCEL-${sequence}`;
  const expiresAt = Date.now() + 86400000;
  await database.getDB().prepare(`INSERT INTO promo_codes (code,type,value,region,usageLimit,ownerId,createdAt,expiresAt) VALUES (?,'percent',10,'pl',1,?,?,?)`).run(code, buyer.user.id, Date.now(), expiresAt);
  const order = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: first.id, qty: 1 }, { id: second.id, qty: 1 }], promoCode: code, checkout } });
  assert.equal(order.response.status, 201, JSON.stringify(order.body));
  assert.equal(order.body.discount, 30);
  const cancelSecond = await request(`/api/orders/sales/${order.body.id}/status`, { method: 'PATCH', token: secondSeller.token, body: { status: 'cancelled' } });
  assert.equal(cancelSecond.response.status, 200);
  assert.equal((await database.getDB().prepare('SELECT usedCount FROM promo_codes WHERE code = ?').get(code)).usedCount, 1);
  const held = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: first.id, qty: 1 }], promoCode: code, checkout } });
  assert.equal(held.response.status, 400);
  const cancelled = await request(`/api/orders/${order.body.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'cancelled' } });
  assert.equal(cancelled.response.status, 200);
  assert.ok(cancelled.body.promoReleasedAt);
  assert.equal(cancelled.body.discount, 30); // The checkout snapshot remains historical.
  assert.equal((await database.getDB().prepare('SELECT usedCount,expiresAt FROM promo_codes WHERE code = ?').get(code)).usedCount, 0);
  assert.equal((await database.getDB().prepare('SELECT COUNT(*) AS total FROM promo_redemption_releases WHERE orderId = ?').get(order.body.id)).total, 1);
  const reused = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: first.id, qty: 1 }], promoCode: code, checkout } });
  assert.equal(reused.response.status, 201);
  assert.equal(reused.body.discount, 10);
  assert.equal(reused.body.promoReleasedAt, null);
  const duplicateCancel = await request(`/api/orders/${order.body.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'cancelled' } });
  assert.equal(duplicateCancel.response.status, 409);
  assert.equal((await database.getDB().prepare('SELECT usedCount FROM promo_codes WHERE code = ?').get(code)).usedCount, 1);
  const releasedAgain = await request(`/api/orders/${reused.body.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'cancelled' } });
  assert.equal(releasedAgain.response.status, 200);
  assert.equal((await database.getDB().prepare('SELECT expiresAt FROM promo_codes WHERE code = ?').get(code)).expiresAt, expiresAt);
  await database.getDB().prepare('UPDATE promo_codes SET expiresAt = ? WHERE code = ?').run(Date.now() - 1, code);
  assert.equal((await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: first.id, qty: 1 }], promoCode: code, checkout } })).response.status, 400);
  const shipping = await earnShipping(buyer.token, 'pl');
  const shippingOrder = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: first.id, qty: 1 }], promoCode: shipping.body.rewardCode, checkout } });
  assert.equal(shippingOrder.response.status, 201);
  assert.equal((await request(`/api/orders/${shippingOrder.body.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'cancelled' } })).response.status, 200);
  const shippingAgain = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: first.id, qty: 1 }], promoCode: shipping.body.rewardCode, checkout } });
  assert.equal(shippingAgain.response.status, 201);
  assert.equal(shippingAgain.body.shippingDiscount, shippingOrder.body.shippingDiscount);
});

test('quiz persists ordered answers, resumes across languages and ignores forged scores', async () => {
  const player = await registerAndLogin('quiz-session');
  const outsider = await registerAndLogin('quiz-session-outsider');
  const challenge = await request('/api/rewards/quiz?language=uk&region=ua', { token: player.token });
  assert.equal(challenge.response.status, 200);
  assert.equal(challenge.body.region, 'ua');
  const initial = challenge.body;
  const first = initial.questions[0];
  const second = initial.questions[1];
  const correctAnswers = { 'dock': 'data', 'ssd-fit': 'nvme', 'charging': 'proper', 'band': 'unavailable', 'refresh-path': 'link', 'battery-ratio': '70', 'backup-check': 'restore', 'ram-config': 'add16', 'network': 'near', 'video-transfer': '120', 'model-match': 'sku', 'storage-needs': '14' };
  const wrongFirst = first.options.find((option) => option.value !== correctAnswers[first.id]).value;
  const answerBody = { sessionId: initial.sessionId, revision: 0, questionId: first.id, answer: wrongFirst, correct: 8, score: 100, won: true, region: 'eu' };
  assert.equal((await request('/api/rewards/quiz/answer', { method: 'POST', token: outsider.token, body: answerBody })).response.status, 404);
  assert.equal((await request('/api/rewards/quiz/answer', { method: 'POST', token: player.token, body: { ...answerBody, questionId: second.id } })).response.status, 400);
  assert.equal((await request('/api/rewards/quiz/answer', { method: 'POST', token: player.token, body: { ...answerBody, answer: 'invalid' } })).response.status, 400);
  const answered = await Promise.all([1, 2].map(() => request('/api/rewards/quiz/answer', { method: 'POST', token: player.token, body: answerBody })));
  assert.deepEqual(answered.map(({ response }) => response.status).sort(), [200, 409]);
  const resumed = await request('/api/rewards/quiz?language=en&region=pl', { token: player.token });
  assert.equal(resumed.body.sessionId, initial.sessionId);
  assert.equal(resumed.body.revision, 1);
  assert.deepEqual(resumed.body.answers, [{ questionId: first.id, answer: wrongFirst }]);
  assert.equal(resumed.body.region, 'ua');
  assert.equal(resumed.body.result, null);
  assert.deepEqual(resumed.body.questions.map((question) => question.options.map((option) => option.value)), initial.questions.map((question) => question.options.map((option) => option.value)));
  assert.equal(resumed.body.questions.some((question) => 'answer' in question), false);
  const remaining = resumed.body.questions.slice(1).map((question) => ({ questionId: question.id, answer: question.options.find((option) => option.value !== correctAnswers[question.id]).value }));
  const completed = await submitQuiz(player.token, resumed.body, remaining);
  assert.equal(completed.body.correct, 0);
  assert.equal(completed.body.won, false);
  assert.equal(completed.body.rewardCode, null);
  assert.equal(completed.body.review.length, 8);
  assert.equal(completed.body.review.every((item) => item.selectedValue !== item.correctValue), true);
  const final = await request('/api/rewards/quiz?language=pl&region=eu', { token: player.token });
  assert.equal(final.body.revision, 8);
  assert.equal(final.body.attempted, true);
  assert.deepEqual(final.body.result, completed.body);
  assert.equal((await request('/api/rewards/quiz/answer', { method: 'POST', token: player.token, body: answerBody })).response.status, 409);
  const expiring = await request('/api/rewards/quiz?region=pl', { token: outsider.token });
  await database.getDB().prepare('UPDATE quiz_sessions SET expiresAt = ? WHERE userId = ?').run(Date.now() - 1, outsider.user.id);
  assert.equal((await request('/api/rewards/quiz/answer', { method: 'POST', token: outsider.token, body: { ...answerBody, sessionId: expiring.body.sessionId } })).response.status, 410);
  const renewed = await request('/api/rewards/quiz?region=pl', { token: outsider.token });
  assert.notEqual(renewed.body.sessionId, expiring.body.sessionId);
  assert.equal(renewed.body.revision, 0);
  assert.equal((await database.getDB().prepare('SELECT COUNT(*) AS total FROM quiz_sessions WHERE userId = ?').get(outsider.user.id)).total, 1);
});

test('catalog pages filter before pagination and facets omit photos and descriptions', async () => {
  const marker = `PAGER-${process.pid}-${sequence}`;
  const ids = [];
  for (let index = 0; index < 15; index += 1) {
    const product = await createProduct({ title: `${marker} device ${index}`, brand: 'PagingBrand', price: 100 + index % 3, images: ['https://example.com/cover.jpg', 'https://example.com/detail.jpg'], description: 'Detailed listing text', specs: { storage: index < 10 ? '128 GB' : '64 GB', color: 'Black' } });
    ids.push(product.id);
    await database.getDB().prepare('UPDATE products SET createdAt = ? WHERE id = ?').run(123456789, product.id);
  }
  const draft = await createProduct({ title: `${marker} hidden draft`, status: 'draft' });
  await createProduct({ title: `${marker} other market`, region: 'eu' });
  const query = `/api/products?view=cards&region=pl&q=${marker}&sort=price_asc&limit=5`;
  const pages = await Promise.all([0, 5, 10].map((offset) => request(`${query}&offset=${offset}`)));
  for (const page of pages) { assert.equal(page.response.status, 200, JSON.stringify(page.body)); assert.equal(page.body.total, 15); assert.equal(page.body.items.length, 5); }
  const allIds = pages.flatMap((page) => page.body.items.map((item) => item.id));
  assert.equal(new Set(allIds).size, 15);
  assert.deepEqual(new Set(allIds), new Set(ids));
  assert.deepEqual((await request(query)).body.items.map((item) => item.id), pages[0].body.items.map((item) => item.id));
  const card = pages[0].body.items[0];
  assert.deepEqual(card.images, ['https://example.com/cover.jpg']);
  assert.equal(card.description, '');
  assert.equal(card.sellerAvatar, '');
  const filtered = await request(`${query}&storage=128%20GB&offset=5`);
  assert.equal(filtered.body.total, 10);
  assert.equal(filtered.body.items.length, 5);
  assert.equal(filtered.body.items.every((item) => item.specs.storage === '128 GB'), true);
  const facets = await request(`/api/products?view=facets&region=pl&q=${marker}`);
  assert.equal(facets.response.status, 200);
  assert.equal(facets.body.length, 15);
  assert.equal(facets.body.some((item) => 'images' in item || 'description' in item || 'sellerAvatar' in item), false);
  assert.equal(facets.body.every((item) => item.brand === 'PagingBrand'), true);
  const selected = await request(`/api/products?view=cards&region=pl&ids=${ids[0]},${draft.id}`);
  assert.equal(selected.body.total, 1);
  assert.equal(selected.body.items[0].id, ids[0]);
  assert.equal((await request('/api/products?view=cards&ids=')).body.total, 0);
  for (const invalid of ['view=cards&limit=0', 'view=cards&limit=49', 'view=cards&offset=-1', 'view=cards&limit=1&limit=2', 'view=other', 'limit=5', 'ids=bad%27id']) assert.equal((await request(`/api/products?${invalid}`)).response.status, 400);
});

test('precision rewards require an owned live challenge and a valid stop time', async () => {
  const player = await registerAndLogin('precision');
  const outsider = await registerAndLogin('precision-outsider');
  const legacy = await request('/api/rewards/spin', { method: 'POST', token: player.token, body: { region: 'pl', won: true } });
  assert.equal(legacy.response.status, 400);
  assert.equal(legacy.body.code, 'GAME_SESSION_REQUIRED');
  const started = await request('/api/rewards/precision/start', { method: 'POST', token: player.token, body: { region: 'pl' } });
  assert.equal(started.response.status, 201);
  assert.ok(started.body.target >= 18 && started.body.target <= 82);
  assert.ok(started.body.cycleMs >= 1050 && started.body.cycleMs <= 1400);
  const id = started.body.sessionId;
  const stop = (token, body) => request(`/api/rewards/precision/${id}/stop`, { method: 'POST', token, body });
  assert.equal((await request(`/api/rewards/precision/${id}`, { token: outsider.token })).response.status, 404);
  assert.equal((await stop(outsider.token, { elapsedMs: 0 })).response.status, 404);
  for (const elapsedMs of [-1, '100', null, 30001, 30000]) assert.equal((await stop(player.token, { elapsedMs })).response.status, 400);
  const missed = await stop(player.token, { elapsedMs: 0, position: started.body.target, won: true });
  assert.equal(missed.response.status, 200);
  assert.equal(missed.body.result.won, false);
  assert.equal(missed.body.result.position, 0);
  assert.equal(missed.body.result.rewardCode, null);
  assert.equal((await stop(player.token, { elapsedMs: 0 })).response.status, 409);
  const winning = await request('/api/rewards/precision/start', { method: 'POST', token: player.token, body: { region: 'ua' } });
  assert.equal((await request(`/api/rewards/precision/${id}`, { token: player.token })).response.status, 404);
  const elapsedMs = winning.body.cycleMs * winning.body.target / 200;
  await database.getDB().prepare('UPDATE precision_sessions SET createdAt = ? WHERE id = ?').run(Date.now() - Math.ceil(elapsedMs) - 10, winning.body.sessionId);
  const wins = await Promise.all([1, 2].map(() => request(`/api/rewards/precision/${winning.body.sessionId}/stop`, { method: 'POST', token: player.token, body: { elapsedMs, region: 'pl', target: 0 } })));
  assert.deepEqual(wins.map(({ response }) => response.status).sort(), [200, 409]);
  const result = wins.find(({ response }) => response.status === 200).body.result;
  assert.equal(result.won, true);
  assert.equal(result.region, 'ua');
  assert.equal(result.maxDiscountCents, 20000);
  assert.match(result.rewardCode, /^SPIN-[A-F0-9]{8}$/);
  const restored = await request(`/api/rewards/precision/${winning.body.sessionId}`, { token: player.token });
  assert.deepEqual(restored.body.result, result);
  const used = await earnShipping(player.token, 'eu');
  assert.equal(used.body.used, true);
  assert.equal(used.body.rewardCode, null);
  assert.equal((await database.getDB().prepare("SELECT COUNT(*) AS total FROM game_attempts WHERE userId = ? AND game = 'spin'").get(player.user.id)).total, 1);
  const expired = await request('/api/rewards/precision/start', { method: 'POST', token: outsider.token, body: { region: 'pl' } });
  await database.getDB().prepare('UPDATE precision_sessions SET expiresAt = ? WHERE id = ?').run(Date.now() - 1, expired.body.sessionId);
  assert.equal((await request(`/api/rewards/precision/${expired.body.sessionId}/stop`, { method: 'POST', token: outsider.token, body: { elapsedMs: 0 } })).response.status, 410);
  const stale = await request('/api/rewards/precision/start', { method: 'POST', token: outsider.token, body: { region: 'pl' } });
  await database.getDB().prepare('UPDATE precision_sessions SET createdAt = ? WHERE id = ?').run(Date.now() - 6000, stale.body.sessionId);
  assert.equal((await request(`/api/rewards/precision/${stale.body.sessionId}/stop`, { method: 'POST', token: outsider.token, body: { elapsedMs: 0 } })).response.status, 400);
});

test('technical assistant exposes connection state and refuses unrelated requests', async () => {
  const status = await request('/api/marketplace/assistant/status');
  assert.equal(status.body.configured,false);
  assert.equal(typeof status.body.model,'string');
  const offTopic = await request('/api/marketplace/assistant',{method:'POST',body:{q:'Напиши рецепт борщу',language:'uk',region:'pl'}});
  assert.equal(offTopic.response.status,200);
  assert.equal(offTopic.body.assistantMode,'restricted');
  assert.deepEqual(offTopic.body.results,[]);
  const advice = await request('/api/marketplace/assistant',{method:'POST',body:{q:'Поясни різницю між OLED та IPS',language:'uk',region:'pl'}});
  assert.equal(advice.body.intent,'advice');
  assert.equal(advice.body.failureReason,'not_configured');
  assert.deepEqual(advice.body.results,[]);
});

test('seller sales isolate a multi-seller order and complete only after buyer receipt', async () => {
  const a=await registerAndLogin('sales-a'), b=await registerAndLogin('sales-b'), buyer=await registerAndLogin('sales-buyer'), outsider=await registerAndLogin('sales-outsider');
  const make=async(owner,title,price)=>{const result=await request('/api/products',{method:'POST',token:owner.token,body:productPayload({title,price,stock:8,condition:'used'})});assert.equal(result.response.status,201);return result.body;};
  const pa=await make(a,'Seller A private item',123.45),pb=await make(b,'Seller B secret item',50);
  const placed=await request('/api/orders',{method:'POST',token:buyer.token,body:{items:[{id:pa.id,qty:2},{id:pb.id,qty:1}],checkout:{deliveryMethod:'shipping',name:'Recipient Test',phone:'+48123456789',email:'private-buyer@example.test',address:'Secret Road 1',city:'Warsaw',postalCode:'00-001'}}});
  assert.equal(placed.response.status,201);
  const id=placed.body.id;
  const sales=await request('/api/orders/sales?region=pl&days=all',{token:a.token});
  assert.equal(sales.response.status,200);
  assert.equal(sales.body.total,1);
  assert.equal(sales.body.items[0].items.length,1);
  assert.equal(sales.body.items[0].items[0].id,pa.id);
  assert.equal(sales.body.items[0].goodsTotal,246.9);
  assert.equal(sales.body.summary.orderedCents,24690);
  assert.doesNotMatch(JSON.stringify(sales.body),/Seller B secret|private-buyer|Secret Road|123456789/);
  const change=(token,status)=>request(`/api/orders/sales/${id}/status`,{method:'PATCH',token,body:{status,paymentStatus:'paid'}});
  assert.equal((await change(outsider.token,'confirmed')).response.status,404);
  assert.equal((await change(adminToken,'confirmed')).response.status,404);
  assert.equal((await change(a.token,'completed')).response.status,403);
  assert.equal((await request(`/api/orders/${id}/receipt/${a.user.id}`,{method:'PATCH',token:buyer.token})).response.status,409);
  assert.equal((await change(a.token,'confirmed')).response.status,200);
  const accepted=await request('/api/orders/sales?region=pl&days=all',{token:a.token});
  assert.equal(accepted.body.items[0].recipient.address,'Secret Road 1');
  assert.equal(accepted.body.items[0].recipient.email,undefined);
  assert.notEqual(accepted.body.items[0].delivery.paymentStatus,'paid');
  assert.equal((await change(a.token,'shipped')).response.status,200);
  const cancels=await Promise.all([change(b.token,'cancelled'),change(b.token,'cancelled')]);
  assert.deepEqual(cancels.map(r=>r.response.status).sort(),[200,409]);
  assert.equal((await request(`/api/products/${pb.id}`)).body.stock,8);
  assert.equal((await request(`/api/products/${pa.id}`)).body.stock,6);
  assert.equal((await request(`/api/orders/${id}/status`,{method:'PATCH',token:adminToken,body:{status:'cancelled'}})).response.status,409);
  assert.equal((await change(a.token,'delivered')).response.status,200);
  assert.equal((await request(`/api/orders/${id}/receipt/${a.user.id}`,{method:'PATCH',token:outsider.token})).response.status,404);
  const received=await request(`/api/orders/${id}/receipt/${a.user.id}`,{method:'PATCH',token:buyer.token});
  assert.equal(received.response.status,200);
  assert.equal(received.body.status,'completed');
  assert.equal(received.body.fulfillments.find(f=>f.sellerId===b.user.id).status,'cancelled');
  assert.equal((await request(`/api/orders/${id}/receipt/${a.user.id}`,{method:'PATCH',token:buyer.token})).response.status,409);
  const completed=await request('/api/orders/sales?region=pl&days=all',{token:a.token});
  assert.equal(completed.body.summary.completedCents,24690);
  assert.equal(completed.body.summary.completedUnits,2);
  const cancelled=await request('/api/orders/sales?region=pl&days=all',{token:b.token});
  assert.equal(cancelled.body.summary.cancelled,1);
  assert.equal(cancelled.body.summary.completedCents,0);
  assert.deepEqual(cancelled.body.items[0].recipient,{});
  assert.equal((await request(`/api/trust/products/${pa.id}/review-eligibility`,{token:buyer.token})).body.eligible,true);
  assert.equal((await request(`/api/trust/products/${pb.id}/review-eligibility`,{token:buyer.token})).body.eligible,false);
  const review=await request('/api/trust/reviews',{method:'POST',token:buyer.token,body:{orderId:id,productId:pb.id,rating:5,comment:'Cancelled'}});
  assert.equal(review.response.status,409);
  assert.deepEqual(received.body.reviewableProductIds, [pa.id]);
  assert.deepEqual(received.body.reviewedProductIds, []);
  const leaveReview = (token) => request('/api/trust/reviews', {
    method: 'POST', token, body: { orderId: id, productId: pa.id, rating: 4, comment: 'Received and inspected.' },
  });
  assert.equal((await leaveReview(outsider.token)).response.status, 404);
  assert.equal((await leaveReview(buyer.token)).response.status, 201);
  assert.equal((await leaveReview(buyer.token)).body.code, 'REVIEW_ALREADY_EXISTS');
  const purchases = await request('/api/orders?scope=mine', { token: buyer.token });
  const reviewedOrder = purchases.body.find((order) => order.id === id);
  assert.deepEqual(reviewedOrder.reviewableProductIds, []);
  assert.deepEqual(reviewedOrder.reviewedProductIds, [pa.id]);
  const publicReviews = await request(`/api/trust/sellers/${a.user.id}/reviews`);
  assert.equal(publicReviews.body.count, 1);
  assert.equal(publicReviews.body.rating, 4);
});

test('sales statistics filter by market and period, retain snapshot ownership and paginate independently', async () => {
  const owner=await registerAndLogin('sales-stats'),buyer=await registerAndLogin('sales-stats-buyer'),newOwner=await registerAndLogin('sales-new-owner');
  const products=[];
  for(const region of ['pl','pl','eu']) {
    const result=await request('/api/products',{method:'POST',token:owner.token,body:productPayload({region,condition:'used',price:100,stock:4})});
    assert.equal(result.response.status,201);products.push(result.body);
  }
  const orders=[];
  for(const product of products) {
    const result=await request('/api/orders',{method:'POST',token:buyer.token,body:{items:[{id:product.id,qty:1}],checkout:{deliveryMethod:'pickup'}}});
    assert.equal(result.response.status,201);orders.push(result.body);
  }
  await database.getDB().prepare('UPDATE orders SET createdAt=? WHERE id=?').run(Date.now()-45*86400000,orders[0].id);
  const recent=await request('/api/orders/sales?region=pl&days=30',{token:owner.token});
  assert.equal(recent.body.total,1);assert.equal(recent.body.summary.orderedCents,10000);
  const all=await request('/api/orders/sales?region=pl&days=all&limit=1',{token:owner.token});
  assert.equal(all.body.items.length,1);assert.equal(all.body.total,2);assert.equal(all.body.summary.orders,2);
  const next=await request('/api/orders/sales?region=pl&days=all&limit=1&offset=1',{token:owner.token});
  assert.notEqual(next.body.items[0].orderId,all.body.items[0].orderId);
  const euro=await request('/api/orders/sales?region=eu&days=all',{token:owner.token});
  assert.equal(euro.body.currency,'EUR');assert.equal(euro.body.total,1);assert.equal(euro.body.summary.orderedCents,10000);
  await database.getDB().prepare('UPDATE products SET createdBy=? WHERE id=?').run(newOwner.user.id,products[1].id);
  assert.equal((await request('/api/orders/sales?region=pl&days=all',{token:newOwner.token})).body.total,0);
  assert.equal((await request('/api/orders/sales?region=pl&days=all',{token:owner.token})).body.total,2);
  for(const query of ['region=bad','days=-1','status=paid','offset=-1']) assert.equal((await request(`/api/orders/sales?${query}`,{token:owner.token})).response.status,400);
  const ownPurchases=await request('/api/orders?scope=mine',{token:adminToken});
  assert.ok(ownPurchases.body.every(order=>order.userId!==buyer.user.id));
});

test('pickup sales skip shipping and migration backfills historical seller snapshots once', async () => {
  const seller=await registerAndLogin('sales-pickup'),buyer=await registerAndLogin('sales-pickup-buyer');
  const product=await request('/api/products',{method:'POST',token:seller.token,body:productPayload({condition:'used',stock:3})});
  const ordered=await request('/api/orders',{method:'POST',token:buyer.token,body:{items:[{id:product.body.id,qty:1}],checkout:{deliveryMethod:'pickup'}}});
  assert.equal(ordered.response.status,201);
  const id=ordered.body.id;
  const change=status=>request(`/api/orders/sales/${id}/status`,{method:'PATCH',token:seller.token,body:{status}});
  assert.equal((await change('confirmed')).response.status,200);
  assert.equal((await change('shipped')).response.status,409);
  assert.equal((await change('delivered')).response.status,200);
  const db=database.getDB();
  await db.prepare('DELETE FROM fulfillment_history WHERE orderId=?').run(id);
  await db.prepare('DELETE FROM order_fulfillments WHERE orderId=?').run(id);
  await db.prepare('DELETE FROM schema_migrations WHERE name=?').run('seller-sales-v1');
  await database.closeDB();await database.initDB();
  const restored=await database.getDB().prepare('SELECT * FROM order_fulfillments WHERE orderId=?').all(id);
  assert.equal(restored.length,1);assert.equal(restored[0].sellerId,seller.user.id);assert.equal(restored[0].status,'delivered');
  assert.equal((await request(`/api/products/${product.body.id}`)).body.stock,2);
  await database.closeDB();await database.initDB();
  assert.equal((await database.getDB().prepare('SELECT * FROM order_fulfillments WHERE orderId=?').all(id)).length,1);
});


test('catalog import creates private drafts, permits safe retries and never overwrites stock', async () => {
  const { randomUUID } = require('node:crypto');
  const row = { title: 'Import test notebook', brand: 'Test', model: 'Config', category: 'Laptopy', price: 100, stock: 2, location: 'Warszawa', delivery: 'pickup', supplyDetails: { sku: randomUUID() } };
  const body = { requestId: randomUUID(), region: 'pl', rows: [row] };
  const submit = (payload=body, token=adminToken) => request('/api/products/import', {method:'POST',token,body:payload});
  assert.equal((await request('/api/products/import',{method:'POST',body})).response.status,401);
  const privateSeller=await registerAndLogin('import-private');
  assert.equal((await submit(body,privateSeller.token)).response.status,403);
  const first=await submit(); assert.equal(first.response.status,200,JSON.stringify(first.body));
  assert.equal(first.body.results[0].state,'created');
  const id=first.body.results[0].id;
  assert.equal((await request(`/api/products/${id}`)).response.status,404);
  const mine=await request('/api/products/mine',{token:adminToken});
  assert.equal(mine.body.find(x=>x.id===id).status,'draft');
  const again=await submit(); assert.equal(again.body.results[0].state,'existing'); assert.equal(again.body.results[0].id,id);
  const duplicate=await submit({...body,requestId:randomUUID(),rows:[{...row,stock:50}]});
  assert.equal(duplicate.body.results[0].code,'INVENTORY_CODE_CONFLICT');
  assert.equal((await request('/api/products/mine',{token:adminToken})).body.find(x=>x.id===id).stock,2);
  const invalidSku=randomUUID();
  const invalid=await submit({...body,requestId:randomUUID(),rows:[{...row,supplyDetails:{sku:invalidSku}},{...row,price:-1}]});
  assert.equal(invalid.response.status,400);
  assert.equal((await request('/api/products/mine',{token:adminToken})).body.some(x=>x.supplyDetails?.sku===invalidSku),false);
  const partial=await submit({...body,requestId:randomUUID(),rows:[row,{...row,supplyDetails:{sku:randomUUID()}}]});
  assert.deepEqual(partial.body.results.map(x=>x.state),['failed','created']);
});


test('public search finds manufacturer codes and SKU but does not expose private batches', async () => {
  const { randomUUID } = require('node:crypto');
  const code='PN-'+randomUUID(), sku='SKU-'+randomUUID(), batch='BATCH-'+randomUUID();
  const product=await createProduct({condition:'new',deviceDetails:{productCode:code},supplyDetails:{sku,batch}});
  for (const query of [code,sku,code+' '+sku]) {
    const found=await request('/api/products?q='+encodeURIComponent(query));
    assert.equal(found.response.status,200); assert.ok(found.body.some(item=>item.id===product.id));
  }
  assert.equal((await request('/api/products?q='+encodeURIComponent(batch))).body.some(item=>item.id===product.id),false);
});


test('sale terms remain in purchase and seller snapshots after product editing', async () => {
  const seller=await registerAndLogin('terms-seller'),buyer=await registerAndLogin('terms-buyer');
  const terms={deliveryTerms:'Collect by agreement',warrantyTerms:'Contact seller for service',returnTerms:'Contact seller before sending back'};
  const created=await request('/api/products',{method:'POST',token:seller.token,body:productPayload({condition:'used',delivery:'pickup',supplyDetails:terms})});
  assert.equal(created.response.status,201);
  const id=created.body.id;
  const ordered=await request('/api/orders',{method:'POST',token:buyer.token,body:{items:[{id,qty:1}],checkout:{deliveryMethod:'pickup'}}});
  assert.equal(ordered.response.status,201);
  assert.equal(ordered.body.items[0].supplyDetails.returnTerms,terms.returnTerms);
  const edit=await request(`/api/products/${id}`,{method:'PATCH',token:seller.token,body:{supplyDetails:{returnTerms:'Changed later'}}});
  assert.equal(edit.response.status,200);
  assert.equal(edit.body.supplyDetails.deliveryTerms,terms.deliveryTerms);
  assert.equal(edit.body.supplyDetails.returnTerms,'Changed later');
  const purchases=await request('/api/orders?scope=mine',{token:buyer.token});
  assert.equal(purchases.body.find(order=>order.id===ordered.body.id).items[0].supplyDetails.returnTerms,terms.returnTerms);
  const sales=await request('/api/orders/sales?region=pl',{token:seller.token});
  assert.deepEqual(sales.body.items.find(sale=>sale.orderId===ordered.body.id).items[0].supplyDetails,terms);
  assert.equal((await request(`/api/products/${id}`,{method:'PATCH',token:seller.token,body:{supplyDetails:{returnTerms:'x'.repeat(501)}}})).response.status,400);
});


test('manual shipment belongs to each seller, preserves statuses and rejects stale edits', async () => {
  const a=await registerAndLogin('shipment-a'),b=await registerAndLogin('shipment-b'),buyer=await registerAndLogin('shipment-buyer'),stranger=await registerAndLogin('shipment-stranger');
  const make=async seller=>(await request('/api/products',{method:'POST',token:seller.token,body:productPayload({condition:'used',delivery:'shipping'})})).body;
  const pa=await make(a),pb=await make(b);
  const order=await request('/api/orders',{method:'POST',token:buyer.token,body:{items:[{id:pa.id,qty:1},{id:pb.id,qty:1}],checkout:{deliveryMethod:'shipping'}}});
  assert.equal(order.response.status,201);
  const id=order.body.id;
  const patch=(token,body={carrier:'Test carrier',trackingNumber:'LOCAL-123456',revision:0})=>request(`/api/orders/sales/${id}/shipment`,{method:'PATCH',token,body});
  assert.equal((await patch(stranger.token)).response.status,404);
  assert.equal((await patch(buyer.token)).response.status,404);
  assert.equal((await patch(a.token)).response.status,409);
  await request(`/api/orders/sales/${id}/status`,{method:'PATCH',token:a.token,body:{status:'confirmed'}});
  const saved=await patch(a.token);assert.equal(saved.response.status,200);assert.equal(saved.body.revision,1);
  const retry=await patch(a.token,{carrier:'Test carrier',trackingNumber:'LOCAL-123456',revision:1});
  assert.equal(retry.body.revision,1);
  assert.equal((await patch(a.token)).body.code,'SHIPMENT_CHANGED');
  const races=await Promise.all(['LOCAL-200','LOCAL-300'].map(trackingNumber=>patch(a.token,{carrier:'Test carrier',trackingNumber,revision:1})));
  assert.deepEqual(races.map(x=>x.response.status).sort(),[200,409]);
  const sales=await request('/api/orders/sales?region=pl',{token:a.token});
  const sale=sales.body.items.find(item=>item.orderId===id);
  assert.equal(sale.status,'confirmed');assert.equal(sale.shipment.revision,2);
  assert.deepEqual(sale.history.map(event=>event.status),['created','confirmed','shipment_updated','shipment_updated']);
  assert.ok(sale.history.every(event=>!('changedBy' in event)));
  const other=await request('/api/orders/sales?region=pl',{token:b.token});
  assert.equal(other.body.items.find(item=>item.orderId===id).shipment.trackingNumber,'');
  const purchase=await request(`/api/orders/${id}`,{token:buyer.token});
  assert.equal(purchase.body.fulfillments.find(x=>x.sellerId===a.user.id).shipment.trackingNumber,sale.shipment.trackingNumber);
  assert.equal(purchase.body.fulfillments.find(x=>x.sellerId===b.user.id).history.length,1);
  for (const body of [{carrier:'Test',trackingNumber:'',revision:2},{carrier:'Test',trackingNumber:'bad\nnumber',revision:2},{carrier:'Test',trackingNumber:'LOCAL',revision:-1}]) assert.equal((await patch(a.token,body)).response.status,400);
  await request(`/api/orders/sales/${id}/status`,{method:'PATCH',token:a.token,body:{status:'shipped'}});
  assert.equal((await patch(a.token,{carrier:'Test',trackingNumber:'LOCAL-400',revision:2})).response.status,200);
  await request(`/api/orders/sales/${id}/status`,{method:'PATCH',token:a.token,body:{status:'delivered'}});
  assert.equal((await patch(a.token,{carrier:'Test',trackingNumber:'LOCAL-500',revision:3})).body.code,'SHIPMENT_NOT_EDITABLE');
  const pickupProduct=(await request('/api/products',{method:'POST',token:a.token,body:productPayload({condition:'used',delivery:'pickup'})})).body;
  const pickup=(await request('/api/orders',{method:'POST',token:buyer.token,body:{items:[{id:pickupProduct.id,qty:1}],checkout:{deliveryMethod:'pickup'}}})).body;
  await request(`/api/orders/sales/${pickup.id}/status`,{method:'PATCH',token:a.token,body:{status:'confirmed'}});
  assert.equal((await request(`/api/orders/sales/${pickup.id}/shipment`,{method:'PATCH',token:a.token,body:{carrier:'Test',trackingNumber:'LOCAL-123',revision:0}})).body.code,'SHIPMENT_NOT_EDITABLE');
});


test('managed showcase fills every category with ordinary demo accounts and cannot be bought', async () => {
  const {populateShowcase,showcaseProducts}=require('../backend/services/showcase');
  const db=database.getDB();
  const before=(await db.prepare('SELECT COUNT(*) AS count FROM products').get()).count;
  const first=await populateShowcase(db);
  assert.equal(first.credentials.length,6);assert.equal(first.inserted,showcaseProducts().length);
  const again=await populateShowcase(db);assert.equal(again.inserted,0);assert.equal(again.credentials.length,0);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM products').get()).count,before+first.inserted);
  const owners=await db.prepare("SELECT role,canSellNew,verificationStatus FROM users WHERE id LIKE 'demo-showcase-user-%'").all();
  assert.equal(owners.length,6);assert.ok(owners.every(owner=>owner.role==='user' && !owner.canSellNew && owner.verificationStatus!=='verified'));
  for(const region of ['pl','ua','eu']) {
    const response=await request('/api/products?region='+region);
    const examples=response.body.filter(item=>item.id.startsWith('demo-showcase-'));
    assert.ok(examples.length>0);assert.ok(examples.every(item=>item.isDemo && !item.sellerVerified && item.description.length > 50));
    const categories=new Set(response.body.map(item=>item.category));
    assert.ok(['Smartfony','Laptopy','Tablety','Gaming','Audio','Monitory','Foto','Akcesoria'].every(category=>categories.has(category)));
  }
  const polishShowcase = await request('/api/products?region=pl&view=cards&limit=48');
  const extraExamples = ['macbook-air-m2', 'sony-headphones', 'ps5-slim', 'switch-oled', 'monitor-lg', 'pl-keychron'];
  const sellers = new Set();
  for (const id of extraExamples) {
    const listing = polishShowcase.body.items.find(item => item.id === 'demo-showcase-' + id);
    assert.ok(listing?.isDemo && listing.images.length, id);
    assert.ok(listing.seller && !listing.seller.startsWith('NaShary DEMO'), id);
    sellers.add(listing.seller);
    const detail = await request('/api/products/' + listing.id);
    assert.equal(detail.body.isDemo, true, id);
    assert.ok(detail.body.description.length > 85, id);
  }
  assert.equal(sellers.size, 6);
  const id=showcaseProducts()[0].id;
  const buyer=await registerAndLogin('showcase-buyer');
  const order=await request('/api/orders',{method:'POST',token:buyer.token,body:{items:[{id,qty:1}]}});
  assert.equal(order.response.status,409);
  const item=await request('/api/products/'+id);assert.equal(item.body.stock,showcaseProducts()[0].stock);
  const history=(await request('/api/orders?scope=mine',{token:buyer.token})).body;
  assert.equal(history.length,0);

  const oldMode = process.env.LOCAL_DEMO_PURCHASES;
  process.env.LOCAL_DEMO_PURCHASES = 'true';
  try {
    assert.equal((await request('/api/products/' + id)).body.demoPurchase, true);
    const stockBefore = item.body.stock;
    const other = await createProduct({ title: 'Non-demo stock' });
    const mixed = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id, qty: 1 }, { id: other.id, qty: 1 }] } });
    assert.equal(mixed.body.code, 'DEMO_CART_MIXED');
    const simulated = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id, qty: 1 }] } });
    assert.equal(simulated.response.status, 201);
    assert.equal(simulated.body.checkout.demoPurchase, true);
    assert.equal(simulated.body.checkout.paymentStatus, 'demo');
    assert.equal((await request('/api/products/' + id)).body.stock, stockBefore - 1);
    const stored = await request('/api/orders/' + simulated.body.id, { token: buyer.token });
    assert.equal(stored.body.checkout.demoPurchase, true);
  } finally {
    if (oldMode === undefined) delete process.env.LOCAL_DEMO_PURCHASES;
    else process.env.LOCAL_DEMO_PURCHASES = oldMode;
  }
});


test('startup does not recreate a removed bootstrap account when another admin remains', async () => {
  const {bootstrapAdminFromEnv}=require('../backend/services/admin');
  const previous=process.env.ADMIN_USERNAME;
  try {
    process.env.ADMIN_USERNAME='removed-bootstrap-admin';
    const result=await bootstrapAdminFromEnv(database.getDB());
    assert.equal(result.reason,'ADMIN_ALREADY_EXISTS');
    assert.equal(await database.getDB().prepare('SELECT id FROM users WHERE username=?').get(process.env.ADMIN_USERNAME),undefined);
  } finally {process.env.ADMIN_USERNAME=previous;}
});


test('showcase can be extended under the retained main account without recreating demo users',async()=>{
  const {populateShowcase,showcaseProducts}=require('../backend/services/showcase');
  const db=database.getDB();
  const before=(await db.prepare('SELECT COUNT(*) AS total FROM users').get()).total;
  await db.prepare('DELETE FROM products WHERE id LIKE ?').run('demo-showcase-%');
  const result=await populateShowcase(db,{ownerUsername:process.env.ADMIN_USERNAME});
  assert.equal(result.credentials.length,0);assert.equal(result.inserted,showcaseProducts().length);
  assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM users').get()).total,before);
  for(const region of ['ua','eu'])assert.ok(showcaseProducts().some(item=>item.region===region && item.category==='Smartfony' && item.condition==='new'));
});

test('editing listing details concurrently with a stock change preserves the new stock', async () => {
  const product = await createProduct({ title: 'Concurrent stock sample', stock: 3 });
  const { getProduct, updateProduct } = require('../backend/models/products');
  await Promise.all([
    updateProduct(product.id, { stock: 2 }),
    updateProduct(product.id, { title: 'Edited listing title' }),
  ]);
  const stored = await getProduct(product.id);
  assert.equal(stored.title, 'Edited listing title');
  assert.equal(stored.stock, 2);
});

test('email verification and password recovery work with a local outbox and revoke old sessions', async () => {
  const account = await registerAndLogin('email-recovery');
  const email = account.username + '@example.test';
  const send = [];
  app.locals.sendAccountEmail = async (message) => { send.push(message); };
  try {
    assert.equal((await request('/api/auth/me', { method: 'PATCH', token: account.token, body: { email } })).response.status, 200);
    const start = () => request('/api/auth/email/reset', { method: 'POST', body: { email } });
    const unknown = await request('/api/auth/email/reset', { method: 'POST', body: { email: 'unknown@example.test' } });
    assert.equal(unknown.response.status, 202);
    assert.deepEqual((await start()).body, unknown.body);
    assert.equal(send.length, 0);

    const verification = await request('/api/auth/email/verification', { method: 'POST', token: account.token });
    assert.equal(verification.response.status, 202);
    assert.equal(send[0].email, email);
    assert.equal(send[0].purpose, 'verify');
    assert.equal(JSON.stringify(verification.body).includes(send[0].token), false);
    const verify = () => request('/api/auth/email/verify', { method: 'POST', body: { token: send[0].token } });
    assert.equal((await verify()).response.status, 200);
    assert.equal((await verify()).response.status, 400);

    assert.deepEqual((await start()).body, unknown.body);
    assert.equal(send[1].purpose, 'reset');
    assert.deepEqual((await start()).body, unknown.body);
    assert.equal(send.length, 2);

    const password = 'ChangedBuyerPassword123!';
    const finish = () => request('/api/auth/email/reset/confirm', { method: 'POST', body: { token: send[1].token, password } });
    const results = await Promise.all([finish(), finish()]);
    assert.deepEqual(results.map(result => result.response.status).sort(), [200, 400]);
    assert.equal((await request('/api/auth/me', { token: account.token })).response.status, 401);
    assert.equal((await request('/api/auth/login', { method: 'POST', body: { username: email, password } })).response.status, 200);
  } finally {
    delete app.locals.sendAccountEmail;
  }
});

test('email changes and expiry invalidate outstanding verification links', async () => {
  const account = await registerAndLogin('email-change');
  const first = account.username + '@example.test';
  const moveEmail = (email) => request('/api/auth/me', { method: 'PATCH', token: account.token, body: { email } });
  const messages = [];
  app.locals.sendAccountEmail = async (message) => { messages.push(message); };
  const send = () => request('/api/auth/email/verification', { method: 'POST', token: account.token });
  const verify = token => request('/api/auth/email/verify', { method: 'POST', body: { token } });
  try {
    assert.equal((await moveEmail(first)).body.user.emailVerified, false);
    assert.equal((await send()).response.status, 202);
    await moveEmail('other-' + first);
    await moveEmail(first);
    assert.equal((await verify(messages[0].token)).response.status, 400);

    assert.equal((await send()).response.status, 202);
    await database.getDB().prepare("UPDATE account_email_actions SET expiresAt = ? WHERE userId = ? AND purpose = 'verify'")
      .run(Date.now() - 1000, account.user.id);
    assert.equal((await verify(messages[1].token)).response.status, 400);
    assert.equal((await request('/api/auth/me', { token: account.token })).body.user.emailVerified, false);
  } finally {
    delete app.locals.sendAccountEmail;
  }
});

test('stock history records intake, corrections, order debit and one cancellation credit', async () => {
  const product = await createProduct({ title: 'Inventory movement phone', condition: 'new', stock: 5 });
  const buyer = await registerAndLogin('inventory-buyer');
  const historyUrl = '/api/products/' + product.id + '/inventory';
  assert.equal((await request(historyUrl, { token: buyer.token })).response.status, 403);
  const edit = (body) => request('/api/products/' + product.id, { method: 'PATCH', token: adminToken, body });
  assert.equal((await edit({ stock: 7 })).response.status, 200);
  assert.equal((await edit({ title: 'Inventory movement updated' })).response.status, 200);

  const order = await request('/api/orders', { method: 'POST', token: buyer.token, body: { items: [{ id: product.id, qty: 2 }] } });
  assert.equal(order.response.status, 201);
  const cancel = () => request('/api/orders/' + order.body.id + '/status', { method: 'PATCH', token: adminToken, body: { status: 'cancelled' } });
  assert.equal((await cancel()).response.status, 200);
  assert.equal((await cancel()).response.status, 409);

  const history = await request(historyUrl, { token: adminToken });
  assert.equal(history.response.status, 200);
  assert.deepEqual(history.body.items.map(({ reason, delta, stock, orderId }) => [reason, delta, stock, orderId]), [
    ['cancellation', 2, 7, order.body.id],
    ['sale', -2, 5, order.body.id],
    ['adjustment', 2, 7, null],
    ['intake', 5, 5, null],
  ]);
  const first = await request(historyUrl + '?limit=2', { token: adminToken });
  assert.equal(first.body.items.length, 2);
  assert.equal((await edit({ stock: 8 })).response.status, 200);
  const next = await request(historyUrl + '?limit=2&before=' + first.body.nextBefore, { token: adminToken });
  assert.deepEqual(next.body.items.map(row => row.reason), ['adjustment', 'intake']);
  assert.equal(next.body.nextBefore, null);
});

test('InPost test-only point lookup requires sign-in and an explicit Poland sandbox', async () => {
  const account = await registerAndLogin('inpost-qa');
  const flag = process.env.INPOST_SANDBOX_ENABLED;
  const url = '/api/orders/inpost-sandbox/points?city=Warszawa';
  app.locals.inPostSandboxLookup = async city => {
    assert.equal(city, 'Warszawa');
    return [{ code: 'WAW01M', address: 'Example 1, Warszawa' }];
  };
  try {
    delete process.env.INPOST_SANDBOX_ENABLED;
    assert.equal((await request(url, { token: account.token })).response.status, 404);
    process.env.INPOST_SANDBOX_ENABLED = 'true';
    assert.equal((await request('/api/orders/options?region=pl')).body.inPostSandbox, true);
    assert.equal((await request('/api/orders/options?region=ua')).body.inPostSandbox, undefined);
    assert.equal((await request(url)).response.status, 401);
    assert.equal((await request('/api/orders/inpost-sandbox/points?city=12', { token: account.token })).response.status, 400);
    assert.deepEqual((await request(url, { token: account.token })).body.points, [{ code: 'WAW01M', address: 'Example 1, Warszawa' }]);
  } finally {
    if (flag === undefined) delete process.env.INPOST_SANDBOX_ENABLED;
    else process.env.INPOST_SANDBOX_ENABLED = flag;
    delete app.locals.inPostSandboxLookup;
  }
});

test('Stripe sandbox HTTP persists a verified payment exactly once and preserves the order', async () => {
  const { createHmac } = require('node:crypto');
  const buyer = await registerAndLogin('stripe-sandbox');
  const admin = (await request('/api/auth/me', { token: adminToken })).body.user;
  const product = await createProduct({ title: 'Sandbox shop phone', condition: 'new', sellerType: 'store', price: 100, stock: 3 });
  const order = await request('/api/orders', { method: 'POST', token: buyer.token, body: {
    items: [{ id: product.id, qty: 1 }], promoCode: 'STARTPL10',
    customerName: 'Test Buyer', phone: '+48123123123', email: 'buyer@example.test',
    deliveryMethod: 'shipping', address: 'Testowa 1, Warszawa',
  } });
  assert.equal(order.response.status, 201);
  assert.equal(order.body.total, 109.99);
  const credentials = { storeId: admin.id, secret: 'whsec_local_fixture', apiKey: 'sk_test_local', returnUrl: 'http://localhost:5173/account' };
  let checkoutCalls = 0;
  app.locals.stripeSandbox = { ...credentials, fetchImpl: async (_url, options) => {
    assert.equal(options.body.get('line_items[0][price_data][unit_amount]'), '10999');
    checkoutCalls += 1;
    return Response.json({ id: 'cs_test_http', livemode: false, url: 'https://checkout.stripe.com/c/pay/cs_test_http' });
  } };
  const path = '/api/orders/' + order.body.id + '/stripe-sandbox';
  const create = token => request(path, { method: 'POST', body: {}, token });
  const send = async (event, key = credentials.secret) => {
    const raw = JSON.stringify(event, null, 2);
    const timestamp = Math.floor(Date.now() / 1000);
    const digest = createHmac('sha256', key).update(timestamp + '.' + raw).digest('hex');
    return fetch(baseUrl + '/api/orders/stripe-sandbox/webhook', {
      method: 'POST', body: raw,
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=' + timestamp + ',v1=' + digest },
    });
  };
  try {
    assert.equal((await create(adminToken)).response.status, 403);
    const session = await create(buyer.token);
    assert.equal(session.response.status, 200);
    assert.equal(session.body.status, 'pending');
    assert.equal((await create(buyer.token)).body.checkoutId, 'cs_test_http');
    assert.equal(checkoutCalls, 1);
    const event = {
      id: 'evt_http_paid', livemode: false, type: 'checkout.session.completed',
      data: { object: {
        id: 'cs_test_http', livemode: false, amount_total: Math.round(order.body.total * 100), currency: 'pln',
        client_reference_id: order.body.id, metadata: { orderId: order.body.id },
        payment_status: 'paid', payment_intent: 'pi_http_paid',
      } },
    };
    assert.equal((await send(event, 'whsec_invalid')).status, 400);
    const wrongTotal = { ...event, id: 'evt_wrong_total', data: { object: { ...event.data.object, amount_total: 1 } } };
    assert.equal((await send(wrongTotal)).status, 200);
    assert.equal((await request(path, { token: buyer.token })).body.status, 'pending');
    const deliveries = await Promise.all([send(event), send(event)]);
    assert.deepEqual(deliveries.map(result => result.status), [200, 200]);
    assert.deepEqual((await Promise.all(deliveries.map(async result => (await result.json()).duplicate))).sort(), [false, true]);
    await database.closeDB();
    await setup();
    const state = await request(path, { token: buyer.token });
    assert.equal(state.body.status, 'paid');
    assert.equal(state.body.paymentIntentId, 'pi_http_paid');
    assert.equal((await request('/api/orders/' + order.body.id, { token: buyer.token })).body.status, 'created');
    assert.equal((await request('/api/products/' + product.id)).body.stock, 2);
  } finally {
    delete app.locals.stripeSandbox;
  }
  assert.equal((await create(buyer.token)).response.status, 404);
});

test('local catalog photo storage serves only image paths from the configured directory', async t => {
  const folder = fs.mkdtempSync(path.join(tempDirectory, 'local-media-'));
  const hash = 'a'.repeat(64);
  const bytes = Buffer.from('iVBORw0KGgo=', 'base64');
  fs.mkdirSync(path.join(folder, 'thumbnails'));
  fs.writeFileSync(path.join(folder, hash + '.png'), bytes);
  fs.writeFileSync(path.join(folder, 'thumbnails', hash + '.webp'), Buffer.from('RIFF0000WEBP'));
  fs.writeFileSync(path.join(folder, 'manifest.json'), '{}');
  t.after(() => { delete app.locals.localCatalogMedia; });
  app.locals.localCatalogMedia = folder;
  const url = '/media/' + hash + '.png';
  const original = await fetch(baseUrl + url);
  assert.equal(original.status, 200);
  assert.equal(original.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await original.arrayBuffer()), bytes);
  const thumbnail = await fetch(baseUrl + '/media/thumbnails/' + hash + '.webp');
  assert.equal(thumbnail.status, 200);
  assert.equal(thumbnail.headers.get('content-type'), 'image/webp');
  assert.equal((await fetch(baseUrl + '/media/manifest.json')).status, 404);
  assert.equal((await fetch(baseUrl + '/media/thumbnails/manifest.json')).status, 404);
  delete app.locals.localCatalogMedia;
  assert.equal((await fetch(baseUrl + url)).status, 404);
});
