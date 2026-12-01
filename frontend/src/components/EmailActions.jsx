import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useStore } from '../store';

const copy = {
  pl: {
    recover: 'Nie pamiętasz hasła?', reset: 'Ustaw nowe hasło', verify: 'Potwierdź adres e-mail',
    send: 'Wyślij link', signIn: 'Wróć do logowania', password: 'Nowe hasło', repeat: 'Powtórz hasło',
    sent: 'Jeśli adres jest potwierdzony, wyślemy link do zmiany hasła.',
    mismatch: 'Hasła nie są identyczne.', invalid: 'Link jest nieprawidłowy lub wygasł.',
    failed: 'Nie udało się wykonać tej czynności. Spróbuj ponownie.',
    confirmed: 'Adres e-mail potwierdzony.', changed: 'Hasło zmienione. Zaloguj się ponownie.',
    verified: 'Adres e-mail jest potwierdzony.', verificationSent: 'Sprawdź skrzynkę pocztową.',
  },
  uk: {
    recover: 'Забули пароль?', reset: 'Створіть новий пароль', verify: 'Підтвердьте email',
    send: 'Надіслати посилання', signIn: 'Повернутися до входу', password: 'Новий пароль', repeat: 'Повторіть пароль',
    sent: 'Якщо адресу підтверджено, надішлемо посилання для зміни пароля.',
    mismatch: 'Паролі не збігаються.', invalid: 'Посилання недійсне або прострочене.',
    failed: 'Не вдалося виконати дію. Спробуйте ще раз.',
    confirmed: 'Email підтверджено.', changed: 'Пароль змінено. Увійдіть знову.',
    verified: 'Email підтверджено.', verificationSent: 'Перевірте пошту.',
  },
  en: {
    recover: 'Forgot your password?', reset: 'Set a new password', verify: 'Verify your email',
    send: 'Send link', signIn: 'Back to sign-in', password: 'New password', repeat: 'Repeat password',
    sent: 'If this address is verified, we will send a password reset link.',
    mismatch: 'The passwords do not match.', invalid: 'This link is invalid or expired.',
    failed: 'We could not complete this action. Try again.',
    confirmed: 'Email address confirmed.', changed: 'Password changed. Sign in again.',
    verified: 'Email address verified.', verificationSent: 'Check your inbox.',
  },
};

export function useAccountEmailEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api('/auth/email/options', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setEnabled(result?.enabled === true); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return enabled;
}

export function readEmailLink(location) {
  const action = new URLSearchParams(location.search).get('emailAction');
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  return (action === 'verify' || action === 'reset') && token ? { action, token } : null;
}

export default function EmailActions({ link, onBack, onFinish, canRequest, onRequest }) {
  const { language, flash, signOut, updateProfile, user } = useStore();
  const c = copy[language] || copy.pl;
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  if (!link && !onBack) {
    return canRequest ? <button type="button" className="text-button" onClick={onRequest}>{c.recover}</button> : null;
  }

  const title = link?.action === 'verify' ? c.verify : link ? c.reset : c.recover;
  const submit = async event => {
    event.preventDefault();
    if (pending.current) return;
    const values = new FormData(event.currentTarget);
    const password = values.get('password');
    if (link?.action === 'reset' && password !== values.get('confirm')) {
      setError(c.mismatch);
      return;
    }
    const route = link?.action === 'verify' ? '/auth/email/verify' : link ? '/auth/email/reset/confirm' : '/auth/email/reset';
    const body = link ? { token: link.token, password } : { email: values.get('email') };
    pending.current = true;
    setError('');
    setBusy(true);
    try {
      await api(route, { method: 'POST', body: JSON.stringify(body) });
      if (!link) {
        setSent(true);
        return;
      }
      if (link.action === 'reset') signOut();
      else if (user) {
        api('/auth/me').then(result => updateProfile(result.user)).catch(() => {});
      }
      flash(link.action === 'verify' ? c.confirmed : c.changed);
      onFinish();
    } catch (requestError) {
      setError(requestError.code === 'EMAIL_LINK_INVALID' ? c.invalid : c.failed);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return <>
    <h1>{title}</h1>
    {sent ? <p role="status">{c.sent}</p> : <form onSubmit={submit} aria-busy={busy}>
      {!link && <label>Email<input type="email" name="email" required autoComplete="email" maxLength={254} /></label>}
      {link?.action === 'reset' && <>
        <label>{c.password}<input type="password" name="password" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
        <label>{c.repeat}<input type="password" name="confirm" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
      </>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <button type="submit" className="primary-button primary-button--wide" disabled={busy}>{link ? title : c.send}</button>
    </form>}
    <button type="button" className="text-button" onClick={onBack} disabled={busy}>{c.signIn}</button>
  </>;
}

export function AccountEmailStatus({ email, verified, disabled, enabled }) {
  const { language } = useStore();
  const c = copy[language] || copy.pl;
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!enabled || !email) return null;
  if (verified) return <p>{c.verified}</p>;

  const sendLink = async () => {
    setBusy(true);
    setError(false);
    try {
      await api('/auth/email/verification', { method: 'POST' });
      setMessage(c.verificationSent);
    } catch {
      setError(true);
      setMessage(c.failed);
    } finally {
      setBusy(false);
    }
  };

  return <div>
    <button type="button" className="text-button" onClick={sendLink} disabled={disabled || busy}>{c.verify}</button>
    {message && <p role={error ? 'alert' : 'status'}>{message}</p>}
  </div>;
}
