const { getDB, getDatabaseInfo } = require('../db');
const { normalizeOrder } = require('../models/orders');
const { createStripeSandboxCheckout, verifyStripeSandboxEvent, applyVerifiedStripeSandboxEvent } = require('../services/stripeSandbox');
const { AppError } = require('../utils/errors');

const paymentEvents = new Set([
  'checkout.session.completed', 'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed', 'checkout.session.expired',
]);

function settings(req) {
  if (!['development', 'test'].includes(process.env.NODE_ENV) || getDatabaseInfo().provider !== 'sqlite') {
    throw new AppError(404, 'NOT_FOUND', 'Stripe sandbox is disabled');
  }
  const config = process.env.NODE_ENV === 'test' ? req.app.locals.stripeSandbox : {
    apiKey: process.env.STRIPE_SANDBOX_API_KEY,
    secret: process.env.STRIPE_SANDBOX_WEBHOOK_SECRET,
    storeId: process.env.STRIPE_SANDBOX_STORE_ID,
    returnUrl: process.env.STRIPE_SANDBOX_RETURN_URL,
  };
  if (!/^sk_test_\S+$/.test(config?.apiKey || '') || !/^whsec_\S+$/.test(config?.secret || '') ||
      !config.storeId || !config.returnUrl) {
    throw new AppError(404, 'NOT_FOUND', 'Stripe sandbox is disabled');
  }
  return config;
}

function checkoutStatus(db, orderId) {
  return db.prepare('SELECT * FROM stripe_sandbox_payments WHERE orderId = ?').get(orderId);
}

async function orderPayment(req, res) {
  const config = settings(req);
  const db = getDB();
  const id = req.params.id;
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!row) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
  if (row.userId !== req.user.id) throw new AppError(403, 'ORDER_ACCESS_DENIED', 'You cannot access this order');

  const stored = checkoutStatus(db, id);
  if (req.method === 'GET') {
    if (!stored) throw new AppError(404, 'STRIPE_PAYMENT_NOT_FOUND', 'Test payment not found');
    return res.json(stored);
  }
  if (row.status !== 'created' || normalizeOrder(row).checkout.demoPurchase) throw new AppError(422, 'STRIPE_ORDER_INELIGIBLE', 'Order is not eligible for Stripe sandbox');
  if (stored) return res.json(stored);

  let session;
  try {
    const checkout = createStripeSandboxCheckout(config);
    session = await checkout({ ...normalizeOrder(row), totalCents: row.totalCents });
  } catch (error) {
    if (error.code === 'STRIPE_ORDER_INELIGIBLE') throw new AppError(422, error.code, error.message);
    throw new AppError(502, 'STRIPE_SANDBOX_UNAVAILABLE', 'Stripe sandbox could not open a session');
  }
  db.prepare(`
    INSERT INTO stripe_sandbox_payments (orderId, checkoutId, checkoutUrl, totalCents)
    SELECT id, ?, ?, totalCents FROM orders WHERE id = ? AND status = 'created' AND totalCents = ?
    ON CONFLICT (orderId) DO NOTHING
  `).run(session.id, session.url, id, row.totalCents);
  const saved = checkoutStatus(db, id);
  if (!saved) throw new AppError(409, 'STRIPE_ORDER_CHANGED', 'Order changed during test checkout');
  return res.json(saved);
}

async function webhook(req, res) {
  const { secret } = settings(req);
  let event;
  try {
    event = verifyStripeSandboxEvent(req.body, req.get('stripe-signature'), secret);
  } catch {
    throw new AppError(400, 'STRIPE_WEBHOOK_INVALID', 'Invalid Stripe sandbox webhook');
  }
  const checkoutId = event.data?.object?.id;
  if (!paymentEvents.has(event.type) || typeof checkoutId !== 'string') {
    return res.json({ received: true, duplicate: false });
  }
  const db = getDB();
  // This route is restricted to local SQLite. The reads and writes inside the
  // transaction are synchronous, and the event and state commit together.
  const duplicate = await db.transaction(() => {
    const payment = db.prepare('SELECT * FROM stripe_sandbox_payments WHERE checkoutId = ?').get(checkoutId);
    if (!payment) return false;
    const receipt = db.prepare(`
      INSERT INTO stripe_sandbox_events (id, checkoutId, type, receivedAt) VALUES (?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING
    `).run(event.id, checkoutId, event.type, Date.now());
    if (!receipt.changes) return true;
    const next = applyVerifiedStripeSandboxEvent(payment, event);
    if (next !== payment) {
      db.prepare('UPDATE stripe_sandbox_payments SET status = ?, paymentIntentId = ? WHERE checkoutId = ?')
        .run(next.status, next.paymentIntentId, checkoutId);
    }
    return false;
  }).immediate();
  return res.json({ received: true, duplicate });
}

module.exports = { orderPayment, webhook };
