import { useEffect, useState } from 'react';
import { api } from '../api';

const copy = {
  pl: { title: 'Historia stanu', intake: 'Przyjęcie', adjustment: 'Korekta', sale: 'Sprzedaż', cancellation: 'Anulowanie', remaining: 'pozostało', empty: 'Brak zapisanych zmian.', loading: 'Ładowanie…', failed: 'Nie udało się pobrać historii.', more: 'Pokaż więcej' },
  uk: { title: 'Історія залишків', intake: 'Надходження', adjustment: 'Коригування', sale: 'Продаж', cancellation: 'Скасування', remaining: 'залишилось', empty: 'Змін ще не записано.', loading: 'Завантаження…', failed: 'Не вдалося завантажити історію.', more: 'Показати більше' },
  en: { title: 'Stock history', intake: 'Intake', adjustment: 'Adjustment', sale: 'Sale', cancellation: 'Cancellation', remaining: 'remaining', empty: 'No recorded movements.', loading: 'Loading…', failed: 'Stock history could not be loaded.', more: 'Show more' },
};
const pageSize = 10;

function Movements({ id, language, c }) {
  const [before, setBefore] = useState(null);
  const [rows, setRows] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ limit: pageSize });
    if (before) query.set('before', before);
    api(`/products/${encodeURIComponent(id)}/inventory?${query}`, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setRows(current => before ? [...current, ...result.items] : result.items);
        setNextBefore(result.nextBefore);
        setStatus('success');
      })
      .catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [id, before]);

  const date = new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' });
  return <>
    {rows.length > 0 && <ul>
      {rows.map(row => <li key={row.id}>
        <strong>{c[row.reason]} {row.delta > 0 ? '+' : ''}{row.delta}</strong> · {c.remaining} {row.stock} · <time dateTime={new Date(row.createdAt).toISOString()}>{date.format(row.createdAt)}</time>
      </li>)}
    </ul>}
    {status === 'loading' && <p role="status">{c.loading}</p>}
    {status === 'error' && <p role="alert">{c.failed}</p>}
    {status === 'success' && !rows.length && <p>{c.empty}</p>}
    {status === 'success' && nextBefore && <button type="button" className="text-button" onClick={() => {
      setStatus('loading');
      setBefore(nextBefore);
    }}>{c.more}</button>}
  </>;
}

export default function InventoryHistory({ id, language }) {
  const [open, setOpen] = useState(false);
  const c = copy[language] || copy.pl;
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{c.title}</summary>
    {open && <Movements id={id} language={language} c={c} />}
  </details>;
}
