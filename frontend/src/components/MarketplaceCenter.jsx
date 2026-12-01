import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { accountCopy } from '../accountCopy';
import { sectionPath } from '../catalogSections.mjs';
import { useStore } from '../store';
import ProductImage from './ProductImage';

const words = {
  pl: {
    saved: 'Zapisane wyszukiwania', alerts: 'Obserwowane ceny', trade: 'Wyceny Trade-In',
    noSearches: 'Zapisz wyszukiwanie w katalogu, aby wrócić do tych samych filtrów.',
    noAlerts: 'Zacznij obserwować cenę z poziomu ogłoszenia.',
    noTrade: 'Tutaj pojawią się wyceny z porównania ofert.',
    matches: 'Liczba ofert', target: 'Cena docelowa', remove: 'Usuń', open: 'Otwórz', catalog: 'Przejdź do katalogu',
    editTarget: 'Zmień cel', reached: 'Cena docelowa osiągnięta', unavailable: 'Oferta niedostępna', saveTarget: 'Zapisz', cancel: 'Anuluj',
    invalidTarget: 'Podaj cenę docelową większą od zera.', targetError: 'Nie udało się zmienić ceny docelowej.',
    removeError: 'Nie udało się usunąć zapisu. Spróbuj ponownie.',
    conditions: { excellent: 'Bardzo dobry', good: 'Dobry', fair: 'Dostateczny', damaged: 'Uszkodzony' },
  },
  uk: {
    saved: 'Збережені пошуки', alerts: 'Відстеження цін', trade: 'Оцінки Trade‑In',
    noSearches: 'Збережи пошук у каталозі, щоб повернутися до тих самих фільтрів.',
    noAlerts: 'Ціну можна почати відстежувати зі сторінки оголошення.',
    noTrade: 'Тут з’являться оцінки з порівняння оголошень.',
    matches: 'Знайдено оголошень', target: 'Бажана ціна', remove: 'Видалити', open: 'Відкрити', catalog: 'До каталогу',
    editTarget: 'Змінити ціль', reached: 'Бажаної ціни досягнуто', unavailable: 'Оголошення недоступне', saveTarget: 'Зберегти', cancel: 'Скасувати',
    invalidTarget: 'Вкажи бажану ціну, більшу за нуль.', targetError: 'Не вдалося змінити бажану ціну.',
    removeError: 'Не вдалося видалити запис. Спробуй ще раз.',
    conditions: { excellent: 'Відмінний', good: 'Добрий', fair: 'Задовільний', damaged: 'Пошкоджений' },
  },
  en: {
    saved: 'Saved searches', alerts: 'Price watches', trade: 'Trade-In estimates',
    noSearches: 'Save a catalog search to return to the same filters.',
    noAlerts: 'You can start watching a price from the listing page.',
    noTrade: 'Estimates from comparable listings will appear here.',
    matches: 'Matching listings', target: 'Target price', remove: 'Remove', open: 'Open', catalog: 'Browse catalog',
    editTarget: 'Change target', reached: 'Target price reached', unavailable: 'Listing unavailable', saveTarget: 'Save', cancel: 'Cancel',
    invalidTarget: 'Enter a target price greater than zero.', targetError: 'Could not update the target price.',
    removeError: 'Could not remove the saved item. Try again.',
    conditions: { excellent: 'Excellent', good: 'Good', fair: 'Fair', damaged: 'Damaged' },
  },
};

function savedSearchUrl(item) {
  const params = new URLSearchParams(item.query);
  const condition = params.get('condition');
  params.delete('condition');
  params.set('region', item.region);
  return `${sectionPath(condition === 'new' || condition === 'used' ? condition : 'all')}?${params}`;
}

function PriceWatch({ item, copy: c, language, formatPrice, removing, onRemove, onSave }) {
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const updated = await api('/marketplace/alerts', {
        method: 'POST',
        body: JSON.stringify({ productId: item.productId, targetPrice: Number(target) }),
      });
      onSave(item.id, updated);
      setEditing(false);
    } catch (requestError) {
      setError(requestError.code === 'INVALID_TARGET_PRICE' ? 'invalidTarget' : 'targetError');
    } finally { setSaving(false); }
  };
  return <article>
    <ProductImage src={item.images?.[0]} category={item.category} language={language} alt="" />
    <div className="watch-details">
      {item.publicListing === false ? <span>{item.title}</span> : <Link to={`/product/${item.productId}`}>{item.title}</Link>}
      {item.publicListing !== false && <b>{formatPrice(item.price, item.currency)}</b>}
      {item.targetPrice > 0 && <small>{c.target}: {formatPrice(item.targetPrice, item.currency)}</small>}
      {item.available === false && <small>{c.unavailable}</small>}
      {item.targetReached && <span className="watch-target-reached">{c.reached}</span>}
      {editing ? <form className="watch-target-form" onSubmit={save} aria-busy={saving}>
        <label>{c.target} · {item.currency}<input type="number" min="0.01" max="10000000" step="0.01" required value={target} disabled={saving} onChange={(event) => setTarget(event.target.value)} /></label>
        <button type="submit" className="quiet-button" disabled={saving}>{c.saveTarget}</button>
        <button type="button" className="text-button" disabled={saving} onClick={() => { setEditing(false); setError(''); }}>{c.cancel}</button>
        {error && <small role="alert">{c[error]}</small>}
      </form> : item.publicListing !== false && <button className="text-button" type="button" onClick={() => { setTarget(String(item.targetPrice ?? item.price)); setEditing(true); }}>{c.editTarget}</button>}
    </div>
    <button type="button" disabled={removing || saving} aria-label={`${c.remove} · ${item.title}`} onClick={onRemove}>×</button>
  </article>;
}

export default function MarketplaceCenter() {
  const { language, formatPrice } = useStore();
  const c = words[language] || words.pl;
  const account = accountCopy[language] || accountCopy.pl;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    Promise.all([
      api('/marketplace/searches'),
      api('/marketplace/alerts'),
      api('/marketplace/trade-in'),
    ]).then(([searches, alerts, trade]) => {
      if (current) setData({ searches, alerts, trade });
    }).catch(() => {
      if (current) setError('load');
    });
    return () => { current = false; };
  }, [attempt]);

  const remove = async (group, id, endpointId = id) => {
    if (removing) return;
    setRemoving(id);
    setError('');
    try {
      await api(`/marketplace/${group}/${endpointId}`, { method: 'DELETE' });
      setData((current) => ({ ...current, [group]: current[group].filter((item) => item.id !== id) }));
    } catch {
      setError('remove');
    } finally {
      setRemoving('');
    }
  };

  if (error === 'load') return <div role="alert"><p>{account.error}</p><button className="quiet-button" type="button" onClick={() => { setError(''); setAttempt((value) => value + 1); }}>{account.retry}</button></div>;
  if (!data) return <p role="status">{account.loading}</p>;

  return (
    <div className="marketplace-center">
      {error === 'remove' && <p className="form-error" role="alert">{c.removeError}</p>}
      <section>
        <header><h2>{c.saved}</h2><Link to="/catalog">{c.catalog}</Link></header>
        {data.searches.length ? <div className="saved-search-list">
          {data.searches.map((item) => <article key={item.id}>
            <div><b>{item.query?.q || item.name}</b><small>{item.region.toUpperCase()}{item.matches != null && ` · ${c.matches}: ${item.matches}`}</small></div>
            <Link to={savedSearchUrl(item)} aria-label={`${c.open} · ${item.query?.q || item.name}`}>→</Link>
            <button type="button" disabled={Boolean(removing)} aria-label={`${c.remove} · ${item.query?.q || item.name}`} onClick={() => remove('searches', item.id)}>×</button>
          </article>)}
        </div> : <p className="soft-empty">{c.noSearches}</p>}
      </section>
      <section>
        <header><h2>{c.alerts}</h2></header>
        {data.alerts.length ? <div className="watch-list">
          {data.alerts.map((item) => <PriceWatch
            key={item.id} item={item} copy={c} language={language} formatPrice={formatPrice}
            removing={Boolean(removing)} onRemove={() => remove('alerts', item.id, item.productId)}
            onSave={(id, next) => setData((current) => ({ ...current, alerts: current.alerts.map((entry) => entry.id === id ? { ...entry, ...next } : entry) }))}
          />)}
        </div> : <p className="soft-empty">{c.noAlerts}</p>}
      </section>
      <section>
        <header><h2>{c.trade}</h2><Link to="/trade-in">Trade-In</Link></header>
        {data.trade.length ? <div className="trade-history">
          {data.trade.map((item) => <article key={item.id}>
            <span>{item.brand}</span><b>{item.model}</b><strong>{formatPrice(item.estimate, item.currency)}</strong>
            <small>{c.conditions[item.condition]}{item.region && ` · ${item.region.toUpperCase()}`}</small>
          </article>)}
        </div> : <p className="soft-empty">{c.noTrade}</p>}
      </section>
    </div>
  );
}
