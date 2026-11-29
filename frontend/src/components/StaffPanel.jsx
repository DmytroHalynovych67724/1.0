import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, imageUrl } from '../api';
import { useStore } from '../store';
import { languages } from '../i18n';
import { accountCopy } from '../accountCopy';
import { newSellerCopy } from '../supplyDetails.mjs';

const staffCopy = {
  pl: {
    close: 'Anuluj zmianę', validation: 'Sprawdź wybrany status i podaj powód o długości od 5 do 500 znaków.',
    missing: 'Tego wpisu już nie ma. Odśwież listę.', denied: 'Twoje uprawnienia nie pozwalają na tę zmianę.',
    listing: 'Widoczność ogłoszenia', account: 'Konto', report: 'Zgłoszenie',
  },
  uk: {
    close: 'Скасувати зміну', validation: 'Перевір вибраний статус і вкажи причину від 5 до 500 символів.',
    missing: 'Цей запис уже недоступний. Онови список.', denied: 'Твоя роль не дозволяє виконати цю дію.',
    listing: 'Видимість оголошення', account: 'Акаунт', report: 'Скарга',
  },
  en: {
    close: 'Cancel change', validation: 'Check the selected status and enter a reason of 5 to 500 characters.',
    missing: 'This record is no longer available. Refresh the list.', denied: 'Your role does not allow this change.',
    listing: 'Listing visibility', account: 'Account', report: 'Report',
  },
};

export default function StaffPanel({ onEdit }) {
  const { user, language, flash, formatPrice } = useStore();
  const c = accountCopy[language] || accountCopy.pl;
  const sellerCopy = newSellerCopy[language] || newSellerCopy.pl;
  const copy = staffCopy[language] || staffCopy.pl;
  const [tab, setTab] = useState('products');
  const [data, setData] = useState([]);
  const [query, setQuery] = useState('');
  const [reason, setReason] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const endpoint = tab === 'reports' ? '/marketplace/reports' : '/staff/' + tab;

  useEffect(() => {
    let active = true;
    api(endpoint).then((result) => { if (active) setData(result); })
      .catch(() => { if (active) setLoadError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, attempt]);
  const refresh = () => { setLoading(true); setLoadError(false); setAttempt((n) => n + 1); };
  const chooseTab = (value) => {
    if (value === tab || pending.current) return;
    setTab(value); setLoading(true); setData([]); setLoadError(false); setSaveError(null); setAction(null); setReason('');
  };
  const apply = async (event) => {
    event.preventDefault();
    if (pending.current || !action) return;
    pending.current = true;
    setBusy(true);
    setSaveError(null);
    try {
      await api(action.path, { method: 'PATCH', body: JSON.stringify({ ...action.body, reason: reason.trim() }) });
      setAction(null);
      setReason('');
      flash(c.changed);
      refresh();
    } catch (error) {
      setSaveError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const begin = (path, body, target) => {
    if (pending.current || loading) return;
    setAction({ path, body, label: target.title || target.username });
    setReason('');
    setSaveError(null);
  };
  const actionBody = action?.body;
  const actionValue = actionBody?.canSellNew !== undefined
    ? (actionBody.canSellNew ? sellerCopy.approve : sellerCopy.revoke)
    : c.role[actionBody?.role] || c[actionBody?.accountStatus || actionBody?.status];
  const actionError = saveError?.code === 'VALIDATION_ERROR' ? copy.validation
    : saveError?.status === 404 ? copy.missing
    : saveError?.status === 403 ? copy.denied
    : saveError?.message;
  const actionLabel = (value) => {
    const [type, state] = value.split('.');
    if (value === 'seller.new.approved') return sellerCopy.approve;
    if (value === 'seller.new.revoked') return sellerCopy.revoke;
    const label = (type === 'account' && c.role[state]) || c[state];
    return copy[type] && label ? `${copy[type]} · ${label}` : value;
  };
  const filtered = data.filter((item) => [item.title, item.username, item.action && actionLabel(item.action), item.actorName].filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="account-section staff-panel">
    <h2>{c.staff}</h2><p>{c.staffHint}</p>
    <div className="staff-tabs">{[['products', c.catalog], ['reports', c.reports], ...(user.role === 'admin' ? [['users', c.users]] : []), ['log', c.log]].map(([key, label]) => <button key={key} type="button" className={tab === key ? 'is-active' : ''} aria-pressed={tab === key} disabled={busy} onClick={() => chooseTab(key)}>{label}</button>)}</div>
    <input className="staff-search" aria-label={c.search} placeholder={c.search} value={query} onChange={(e) => setQuery(e.target.value)} />
    {loadError && <div role="alert" className="form-error">{c.error} <button type="button" onClick={refresh}>{c.retry}</button></div>}
    {action && <form className="staff-confirm" onSubmit={apply}><b>{action.label} → {actionValue}</b>{actionError && <p className="form-error" role="alert">{actionError}</p>}<label>{c.reason}<textarea required disabled={busy} minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label><button className="primary-button" disabled={busy || reason.trim().length < 5}>{c.save}</button><button type="button" className="quiet-button" disabled={busy} aria-label={copy.close} onClick={() => setAction(null)}>×</button></form>}
    {loading ? <p role="status">{c.loading}</p> : loadError ? null : !filtered.length ? <p className="soft-empty">{c.empty}</p> : <div className="staff-list">{filtered.map((item) => <article key={item.id}>
      {tab === 'products' && <><img src={imageUrl(item.images?.[0])} alt="" /><div><Link to={'/product/' + item.id}><b>{item.title}</b></Link><small>{item.region.toUpperCase()} · {formatPrice(item.price, item.currency)} · {item.seller}</small><span className="role-badge">{item.isDemo ? c.demo : c[item.moderationStatus]}</span>{item.moderationReason && <p>{item.moderationReason}</p>}</div>{user.role === 'admin' && <button type="button" onClick={() => onEdit(item)}>{language === 'uk' ? 'Редагувати' : language === 'pl' ? 'Edytuj' : 'Edit'}</button>}<button type="button" onClick={() => begin('/staff/products/' + item.id + '/moderation', { status: item.moderationStatus === 'hidden' ? 'approved' : 'hidden' }, item)}>{item.moderationStatus === 'hidden' ? c.approve : c.hide}</button></>}
      {tab === 'reports' && <><div><Link to={'/product/' + item.productId}><b>{item.title}</b></Link><small>{item.username} · {item.reason === 'listing'
        ? { pl: 'Ogłoszenie', uk: 'Оголошення', en: 'Listing' }[language]
        : item.reason}</small><p>{item.details}</p></div><select aria-label={c.reports} value={item.status} onChange={(e) => begin('/marketplace/reports/' + item.id, { status: e.target.value }, item)}>{['new','reviewing','resolved','rejected'].map((status) => <option key={status} value={status}>{c[status]}</option>)}</select></>}
      {tab === 'users' && <><div><b>{item.displayName || item.username}</b><small>@{item.username} · {c[item.accountStatus]}</small><small>{item.role === 'admin' || item.canSellNew ? sellerCopy.allowed : sellerCopy.denied}</small></div>{item.role === 'admin' ? <span className="role-badge">{c.protected}</span> : <><button type="button" onClick={() => begin('/staff/users/' + item.id, { canSellNew: !item.canSellNew }, item)}>{item.canSellNew ? sellerCopy.revoke : sellerCopy.approve}</button><select aria-label={c.users + ' / ' + item.username} value={item.role} onChange={(e) => begin('/staff/users/' + item.id, { role: e.target.value }, item)}>{['user', 'moderator'].map((role) => <option key={role} value={role}>{c.role[role]}</option>)}</select><button type="button" onClick={() => begin('/staff/users/' + item.id, { accountStatus: item.accountStatus === 'active' ? 'suspended' : 'active' }, item)}>{item.accountStatus === 'active' ? c.block : c.unblock}</button></>}</>}
      {tab === 'log' && <><div><b>{actionLabel(item.action)}</b><small>{item.actorName} · {new Date(item.createdAt).toLocaleString(languages[language].locale)} · {item.targetId}</small><p>{item.reason}</p></div></>}
    </article>)}</div>}
  </section>;
}
