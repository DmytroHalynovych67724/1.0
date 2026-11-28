const test = require('node:test');
const assert = require('node:assert/strict');
const { publicFulfillmentOptions, resolvePayment, paymentStatusFor } = require('../backend/utils/fulfillment');

test('new checkouts only offer payments on receipt, retaining historical online statuses', () => {
  for (const region of ['pl', 'ua', 'eu']) {
    const options = publicFulfillmentOptions(region);
    for (const delivery of options.delivery) {
      assert.ok(options.payments.includes(resolvePayment(region, '', delivery.kind)));
    }
    for (const method of ['card', 'blik', 'google_pay', 'paypal', 'bank_transfer', 'sepa_transfer']) {
      assert.throws(() => resolvePayment(region, method, 'pickup'), { code: 'PAYMENT_METHOD_UNAVAILABLE' });
    }
  }
  assert.equal(paymentStatusFor('card'), 'awaiting_payment');
  assert.equal(paymentStatusFor('bank_transfer'), 'awaiting_transfer');
  assert.equal(paymentStatusFor('cash_on_pickup'), 'due_on_delivery');
});
