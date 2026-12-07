const { createHmac, timingSafeEqual } = require('node:crypto');

function createStripeSandboxTransport(apiKey, fetchImpl) {
  if (!/^sk_test_\S+$/.test(apiKey || '')) throw new Error('Stripe sandbox requires a test key');
  return async (resource, key, body) => {
    const response = await fetchImpl('https://api.stripe.com/v1/' + resource, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + apiKey,
        'idempotency-key': key,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Stripe sandbox rejected the request');
    return response.json();
  };
}

function createStripeSandboxCheckout({ apiKey, returnUrl, storeId, fetchImpl = global.fetch }) {
  const post = createStripeSandboxTransport(apiKey, fetchImpl);
  if (!storeId) throw new Error('Stripe sandbox requires a configured store');
  const accountUrl = new URL(returnUrl);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(accountUrl.hostname);
  if (accountUrl.username || accountUrl.password ||
      (accountUrl.protocol !== 'https:' && !(local && accountUrl.protocol === 'http:'))) {
    throw new Error('Stripe sandbox requires a trusted account return URL');
  }
  const success = new URL(accountUrl.href);
  success.searchParams.set('payment', 'test-return');
  const cancel = new URL(accountUrl.href);
  cancel.searchParams.set('payment', 'test-cancel');

  return async order => {
    const { id, status, region, currency, totalCents, items } = order;
    const owner = items?.[0]?.sellerId;
    if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || status !== 'created' ||
        region !== 'pl' || currency !== 'PLN' || !Number.isSafeInteger(totalCents) || totalCents <= 0 ||
        !Array.isArray(items) || owner !== storeId ||
        items.some(item => item?.sellerId !== owner || item.sellerType !== 'store' || item.condition !== 'new')) {
      throw Object.assign(new Error('Order is not eligible for Stripe sandbox'), { code: 'STRIPE_ORDER_INELIGIBLE' });
    }

    const body = new URLSearchParams({
      mode: 'payment',
      success_url: success.href,
      cancel_url: cancel.href,
      client_reference_id: id,
      'metadata[orderId]': id,
      'line_items[0][price_data][product_data][name]': 'NaShary · zamówienie testowe',
      'line_items[0][price_data][currency]': 'pln',
      'line_items[0][price_data][unit_amount]': String(totalCents),
      'line_items[0][quantity]': '1',
    });
    for (const method of ['card', 'blik', 'p24']) body.append('payment_method_types[]', method);

    const data = await post('checkout/sessions', 'nashary-test-checkout:' + id, body);
    if (data?.livemode !== false || !/^cs_test_\w+$/.test(data.id || '') || typeof data.url !== 'string') {
      throw new Error('Stripe returned an invalid test session');
    }
    const hosted = new URL(data.url);
    if (hosted.origin !== 'https://checkout.stripe.com' || hosted.username || hosted.password) {
      throw new Error('Stripe returned an invalid test session URL');
    }
    return { id: data.id, url: hosted.href };
  };
}

function verifyStripeSandboxEvent(rawBody, signature, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const invalid = () => new Error('Invalid Stripe sandbox webhook signature');
  if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || signature.length > 4096 ||
      typeof secret !== 'string' || !/^whsec_\S+$/.test(secret) || !Number.isSafeInteger(nowSeconds)) throw invalid();

  const fields = signature.split(',').map(field => field.trim());
  const timestamps = fields.filter(field => field.startsWith('t='));
  if (timestamps.length !== 1 || !/^t=[0-9]{1,14}$/.test(timestamps[0])) throw invalid();
  const timestamp = timestamps[0].slice(2);
  if (Math.abs(nowSeconds - Number(timestamp)) > 300) throw invalid();

  const digest = createHmac('sha256', secret).update(timestamp + '.').update(rawBody).digest();
  const valid = fields.some(field => /^v1=[a-f0-9]{64}$/i.test(field) &&
    timingSafeEqual(digest, Buffer.from(field.slice(3), 'hex')));
  if (!valid) throw invalid();

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new Error('Invalid Stripe sandbox event');
  }
  if (event?.livemode !== false || typeof event.id !== 'string' ||
      !/^evt_\w+$/.test(event.id) || typeof event.type !== 'string') {
    throw new Error('Invalid Stripe sandbox event');
  }
  return event;
}

function applySignedStripeSandboxEvent(payment, { rawBody, signature, secret, nowSeconds = Math.floor(Date.now() / 1000) }) {
  const event = verifyStripeSandboxEvent(rawBody, signature, secret, nowSeconds);
  return applyVerifiedStripeSandboxEvent(payment, event);
}

// Only pass events authenticated by the Stripe webhook transport.
function applyVerifiedStripeSandboxEvent(payment, event) {
  const checkout = event?.data?.object;
  if (event?.livemode !== false || checkout?.livemode !== false ||
      checkout.id !== payment.checkoutId || checkout.client_reference_id !== payment.orderId ||
      checkout.metadata?.orderId !== payment.orderId || checkout.currency !== 'pln' ||
      checkout.amount_total !== payment.totalCents || !['pending', 'failed'].includes(payment.status)) {
    return payment;
  }

  if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type) &&
      checkout.payment_status === 'paid' && /^pi_\w+$/.test(checkout.payment_intent || '')) {
    return { ...payment, status: 'paid', paymentIntentId: checkout.payment_intent };
  }
  if (payment.status === 'pending' &&
      ['checkout.session.expired', 'checkout.session.async_payment_failed'].includes(event.type)) {
    return { ...payment, status: 'failed' };
  }
  return payment;
}

function createStripeSandboxRefund({ apiKey, fetchImpl = global.fetch }) {
  const post = createStripeSandboxTransport(apiKey, fetchImpl);
  return async (payment, { id, amountCents, alreadyRefundedCents }) => {
    if (payment.status !== 'paid' || !/^pi_\w+$/.test(payment.paymentIntentId || '') ||
        typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) ||
        !Number.isSafeInteger(amountCents) || amountCents < 1 ||
        !Number.isSafeInteger(alreadyRefundedCents) || alreadyRefundedCents < 0 ||
        !Number.isSafeInteger(payment.totalCents) || amountCents > payment.totalCents - alreadyRefundedCents) {
      throw new Error('Payment is not eligible for this Stripe sandbox refund');
    }

    const body = new URLSearchParams({
      payment_intent: payment.paymentIntentId,
      amount: String(amountCents),
      'metadata[orderId]': payment.orderId,
    });
    const data = await post('refunds', 'nashary-test-refund:' + payment.paymentIntentId + ':' + id, body);
    if (!/^re_\w+$/.test(data?.id || '') || data.payment_intent !== payment.paymentIntentId ||
        data.amount !== amountCents || data.currency !== 'pln' ||
        !['pending', 'succeeded', 'failed', 'canceled', 'requires_action'].includes(data.status)) {
      throw new Error('Stripe returned an invalid sandbox refund');
    }
    return { id: data.id, amountCents: data.amount, status: data.status };
  };
}

module.exports = {
  createStripeSandboxCheckout,
  applySignedStripeSandboxEvent,
  verifyStripeSandboxEvent,
  applyVerifiedStripeSandboxEvent,
  createStripeSandboxRefund,
};
