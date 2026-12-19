const test = require('node:test');
const assert = require('node:assert/strict');

const model = import('../frontend/src/demoOrders.mjs');
const cart = [{ product: { id: 'demo-1', title: 'Phone', stock: 2, price: 99.95, isDemo: true, sellerId: 'owner' }, qty: 2 }];

test('test checkout separates histories and enforces shipping transitions', async () => {
  const { placeDemoOrder, updateDemoOrder, demoOrders } = await model;
  const user = { id: 'buyer' };
  const [order] = placeDemoOrder(user, cart, 'courier', 14.99, 'PLN');
  assert.equal(order.total, 214.89);
  assert.deepEqual(demoOrders(null), []);
  assert.deepEqual(demoOrders({ id: 'another' }), []);
  const change = status => updateDemoOrder(user, order.id, status)[0].status;
  assert.equal(change('received'), 'placed');
  assert.equal(change('ready'), 'placed');
  assert.equal(change('shipped'), 'shipped');
  assert.equal(change('cancelled'), 'shipped');
  assert.equal(change('received'), 'received');
  assert.equal(change('cancelled'), 'received');
});

test('pickup and cancellation are separate paths', async () => {
  const { placeDemoOrder, updateDemoOrder } = await model;
  const place = () => placeDemoOrder(null, cart, 'pickup_seller', 0, 'PLN')[0].id;
  const id = place();
  assert.equal(updateDemoOrder(null, id, 'shipped')[0].status, 'placed');
  assert.equal(updateDemoOrder(null, id, 'ready')[0].status, 'ready');
  assert.equal(updateDemoOrder(null, id, 'received')[0].status, 'received');
  const second = place();
  updateDemoOrder(null, second, 'cancelled');
  assert.deepEqual(updateDemoOrder(null, second, 'ready').map(o => o.status), ['cancelled', 'received']);
});

test('rejects own, mixed, server and overstock orders', async () => {
  const { placeDemoOrder } = await model;
  const place = items => placeDemoOrder(null, items, 'courier', 0, 'PLN');
  assert.equal(placeDemoOrder({ id: 'owner' }, cart, 'courier', 0, 'PLN'), null);
  assert.equal(place([...cart, { product: { ...cart[0].product, isDemo: false }, qty: 1 }]), null);
  assert.equal(place([{ product: { ...cart[0].product, demoPurchase: true }, qty: 1 }]), null);
  assert.equal(place([{ ...cart[0], qty: 3 }]), null);
});
