const subjects = {
  verify: 'Potwierdź adres e-mail w NaShary',
  reset: 'Ustaw nowe hasło do NaShary',
};

function createResendAccountSender(env = process.env, fetchImpl = global.fetch) {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  const from = env.ACCOUNT_EMAIL_FROM?.trim();
  let frontend;
  try {
    frontend = new URL(env.ACCOUNT_EMAIL_FRONTEND_URL);
  } catch {
    throw new Error('ACCOUNT_EMAIL_FRONTEND_URL must specify the sign-in page');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(frontend.hostname);
  if (!from || frontend.username || frontend.password ||
      (frontend.protocol !== 'https:' && !(local && frontend.protocol === 'http:'))) {
    throw new Error('Configure ACCOUNT_EMAIL_FROM and a trusted ACCOUNT_EMAIL_FRONTEND_URL');
  }

  return async ({ email, purpose, token }) => {
    const link = new URL(frontend.href);
    link.search = new URLSearchParams({ emailAction: purpose });
    link.hash = new URLSearchParams({ token });
    const text = [subjects[purpose], link.href, 'Jeśli to nie Ty wysłałeś prośbę, zignoruj tę wiadomość.'].join('\n\n');
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [email], subject: subjects[purpose], text }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Resend refused the message');
  };
}

module.exports = { createResendAccountSender };
