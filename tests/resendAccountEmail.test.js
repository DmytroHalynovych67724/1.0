const test = require('node:test');
const assert = require('node:assert/strict');
const { createResendAccountSender } = require('../backend/services/resendAccountEmail');

test('Resend account mail uses the configured frontend and carries the secret only in the fragment', async () => {
  const send = createResendAccountSender({
    RESEND_API_KEY: 'test-key',
    ACCOUNT_EMAIL_FROM: 'NaShary <onboarding@resend.dev>',
    ACCOUNT_EMAIL_FRONTEND_URL: 'https://market.example/1.0/auth',
  }, async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(options.headers.authorization, 'Bearer test-key');
    assert.equal(options.redirect, 'error');
    const data = JSON.parse(options.body);
    assert.deepEqual(data.to, ['delivered@resend.dev']);
    const link = new URL(data.text.match(/https:\/\/\S+/)[0]);
    assert.equal(link.pathname, '/1.0/auth');
    assert.equal(link.searchParams.get('emailAction'), 'reset');
    assert.equal(link.search.includes('fake-token'), false);
    assert.equal(link.hash, '#token=fake-token');
    return Response.json({ id: 'example-message' });
  });
  await send({ email: 'delivered@resend.dev', purpose: 'reset', token: 'fake-token' });
  assert.equal(createResendAccountSender({}), null);
  assert.throws(() => createResendAccountSender({
    RESEND_API_KEY: 'test-key', ACCOUNT_EMAIL_FROM: 'test@example.test',
    ACCOUNT_EMAIL_FRONTEND_URL: 'http://example.test/auth',
  }), /frontend/i);
});
