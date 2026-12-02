const test = require('node:test');
const assert = require('node:assert/strict');
const { createStripeSandboxCheckout } = require('../backend/services/stripeSandbox');

const order = {
  id: 'sandbox-order-42', status: 'created', region: 'pl', currency: 'PLN',
  totalCents: 159950, items: [{ sellerId: 'shop', sellerType: 'store', condition: 'new' }],
};

test('Stripe sandbox uses the final server amount in grosz and stable retry identity', async () => {
  const keys = [];
  const checkout = createStripeSandboxCheckout({
    apiKey: 'sk_test_local', storeId: 'shop', returnUrl: 'https://market.example/1.0/account?tab=orders',
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.stripe.com/v1/checkout/sessions');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.authorization, 'Bearer sk_test_local');
      keys.push(options.headers['idempotency-key']);
      assert.equal(options.body.get('line_items[0][price_data][unit_amount]'), '159950');
      assert.equal(options.body.get('line_items[0][price_data][currency]'), 'pln');
      assert.equal(options.body.get('client_reference_id'), order.id);
      assert.equal(options.body.get('allow_promotion_codes'), null);
      assert.deepEqual(options.body.getAll('payment_method_types[]'), ['card', 'blik', 'p24']);
      return Response.json({ id: 'cs_test_checkout', livemode: false, url: 'https://checkout.stripe.com/c/pay/cs_test_checkout' });
    },
  });
  const result = await checkout(order);
  assert.deepEqual(result, { id: 'cs_test_checkout', url: 'https://checkout.stripe.com/c/pay/cs_test_checkout' });
  assert.deepEqual(await checkout(order), result);
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
});

test('Stripe sandbox limits eligibility and refuses live keys and live responses', async () => {
  const returnUrl = 'http://localhost:5173/account';
  assert.throws(() => createStripeSandboxCheckout({ apiKey: 'sk_live_local', returnUrl }), /test key/);
  const local = createStripeSandboxCheckout({ apiKey: 'sk_test_local', storeId: 'shop', returnUrl, fetchImpl: async () => assert.fail('Unexpected payment request') });
  for (const changes of [
    { region: 'ua', currency: 'UAH' }, { totalCents: -1 }, { status: 'cancelled' },
    { items: [{ ...order.items[0], condition: 'used' }] },
    { items: [order.items[0], { ...order.items[0], sellerId: 'another' }] },
    { items: [{ ...order.items[0], sellerId: 'approved-third-party' }] },
  ]) {
    await assert.rejects(() => local({ ...order, ...changes }), /not eligible/);
  }

  const live = createStripeSandboxCheckout({
    apiKey: 'sk_test_local', storeId: 'shop', returnUrl,
    fetchImpl: async () => Response.json({ id: 'cs_live_response', livemode: true, url: 'https://checkout.stripe.com/pay' }),
  });
  await assert.rejects(() => live(order), /invalid test session/);
});

test('Stripe sandbox advances only the matching test payment and does not undo a paid order on replay', () => {
  const { applyVerifiedStripeSandboxEvent } = require('../backend/services/stripeSandbox');
  const payment = { orderId: order.id, checkoutId: 'cs_test_checkout', totalCents: order.totalCents, status: 'pending' };
  const session = {
    id: 'cs_test_checkout', livemode: false, amount_total: order.totalCents, currency: 'pln',
    client_reference_id: order.id, metadata: { orderId: order.id }, payment_status: 'unpaid',
  };
  const event = (type, changes = {}) => ({ livemode: false, type, data: { object: { ...session, ...changes } } });
  assert.equal(applyVerifiedStripeSandboxEvent(payment, event('checkout.session.completed')), payment);
  const successful = event('checkout.session.async_payment_succeeded', { payment_status: 'paid', payment_intent: 'pi_test' });
  assert.equal(applyVerifiedStripeSandboxEvent(payment, event(successful.type, { amount_total: 1, payment_status: 'paid' })), payment);
  assert.equal(applyVerifiedStripeSandboxEvent(payment, { ...successful, livemode: true }), payment);

  const paid = applyVerifiedStripeSandboxEvent(payment, successful);
  assert.deepEqual(paid, { ...payment, status: 'paid', paymentIntentId: 'pi_test' });
  assert.equal(applyVerifiedStripeSandboxEvent(paid, successful), paid);
  assert.equal(applyVerifiedStripeSandboxEvent(paid, event('checkout.session.expired')), paid);
  assert.deepEqual(applyVerifiedStripeSandboxEvent(payment, event('checkout.session.async_payment_failed')), { ...payment, status: 'failed' });
});

test('Stripe sandbox refund sends only a bounded server refund amount with a stable retry key', async () => {
  const { createStripeSandboxRefund } = require('../backend/services/stripeSandbox');
  const payment = { orderId: order.id, paymentIntentId: 'pi_test', totalCents: 159950, status: 'paid' };
  const keys = [];
  const refund = createStripeSandboxRefund({
    apiKey: 'sk_test_local', fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.stripe.com/v1/refunds');
      assert.equal(options.body.get('payment_intent'), 'pi_test');
      assert.equal(options.body.get('amount'), '5000');
      keys.push(options.headers['idempotency-key']);
      return Response.json({ id: 're_test', payment_intent: 'pi_test', amount: 5000, currency: 'pln', status: 'pending' });
    },
  });
  assert.throws(() => createStripeSandboxRefund({ apiKey: 'sk_live_local' }), /test key/);
  const request = { id: 'refund-request-1', amountCents: 5000, alreadyRefundedCents: 0 };
  await assert.rejects(() => refund(payment, { ...request, alreadyRefundedCents: 157000 }), /not eligible/);
  const expected = { id: 're_test', amountCents: 5000, status: 'pending' };
  assert.deepEqual(await refund(payment, request), expected);
  assert.deepEqual(await refund(payment, request), expected);
  assert.equal(keys[0], keys[1]);
});

test('Stripe sandbox applies only a fresh signed test event over the original request bytes', () => {
  const { createHmac } = require('node:crypto');
  const { applySignedStripeSandboxEvent } = require('../backend/services/stripeSandbox');
  const secret = 'whsec_local_fixture';
  const now = 1764619200;
  const payment = { orderId: order.id, checkoutId: 'cs_test_checkout', totalCents: order.totalCents, status: 'pending' };
  const event = {
    id: 'evt_local_fixture', livemode: false, type: 'checkout.session.async_payment_succeeded',
    data: { object: {
      id: payment.checkoutId, livemode: false, amount_total: payment.totalCents,
      currency: 'pln', client_reference_id: order.id, metadata: { orderId: order.id },
      payment_status: 'paid', payment_intent: 'pi_test',
    } },
  };
  const rawBody = Buffer.from(JSON.stringify(event, null, 2));
  function header(payload, timestamp = now, key = secret) {
    const digest = createHmac('sha256', key).update(timestamp + '.').update(payload).digest('hex');
    return 't=' + timestamp + ',v1=' + '0'.repeat(64) + ',v1=' + digest;
  }
  const apply = (body, signature, state = payment) =>
    applySignedStripeSandboxEvent(state, { rawBody: body, signature, secret, nowSeconds: now });

  const signed = header(rawBody);
  assert.throws(() => apply(rawBody, signed + ',t=' + now), /signature/i);
  assert.throws(() => apply(rawBody.toString(), signed), /signature/i);
  const updated = apply(rawBody, signed);
  assert.deepEqual(updated, { ...payment, status: 'paid', paymentIntentId: 'pi_test' });
  assert.equal(apply(rawBody, signed, updated), updated);
  assert.throws(() => apply(Buffer.from(JSON.stringify(event)), signed), /signature/i);
  assert.throws(() => apply(rawBody, header(rawBody, now - 301)), /signature/i);
  assert.throws(() => apply(rawBody, header(rawBody, now + 301)), /signature/i);
  assert.throws(() => apply(rawBody, header(rawBody, now, 'whsec_wrong_fixture')), /signature/i);
  const live = Buffer.from(JSON.stringify({ ...event, livemode: true }));
  assert.throws(() => apply(live, header(live)), /sandbox event/i);
});
