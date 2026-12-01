import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

const copy = {
  pl: { title: 'Testowe punkty InPost', find: 'Szukaj w mieście', choose: 'Wybierz punkt testowy', loading: 'Szukamy…', empty: 'Brak punktów testowych w tym mieście.', failed: 'Nie udało się pobrać punktów. Sprawdź nazwę miasta i spróbuj ponownie.' },
  uk: { title: 'Тестові поштомати InPost', find: 'Шукати в місті', choose: 'Обрати тестовий пункт', loading: 'Шукаємо…', empty: 'У цьому місті немає тестових пунктів.', failed: 'Не вдалося завантажити пункти. Перевірте назву міста й спробуйте ще раз.' },
  en: { title: 'InPost test lockers', find: 'Search this city', choose: 'Choose a test point', loading: 'Searching…', empty: 'No test points in this city.', failed: 'Could not load test points. Check the city name and try again.' },
};

export default function InPostSandboxPoints({ city, point, onChoose, language }) {
  const c = copy[language] || copy.pl;
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('idle');
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);

  const search = async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setResults([]);
    setStatus('loading');
    try {
      const response = await api('/orders/inpost-sandbox/points?city=' + encodeURIComponent(city), { signal: controller.signal });
      if (!controller.signal.aborted) {
        setResults(response.points);
        setStatus('success');
      }
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    } finally {
      if (active.current === controller) active.current = null;
    }
  };

  return <div className="checkout-address">
    <strong>{c.title}</strong>
    <button className="quiet-button" type="button" disabled={city.trim().length < 2 || status === 'loading'} onClick={search}>
      {status === 'loading' ? c.loading : c.find}
    </button>
    {status === 'error' && <p role="alert" className="form-error">{c.failed}</p>}
    {status === 'success' && !results.length && <p role="status">{c.empty}</p>}
    {results.length > 0 && <label>{c.choose}
      <select value={results.some(item => item.code === point) ? point : ''} onChange={event => {
        if (event.target.value) onChoose(event.target.value);
      }}>
        <option value="">{c.choose}</option>
        {results.map(item => <option key={item.code} value={item.code}>{item.code} · {item.address}</option>)}
      </select>
    </label>}
  </div>;
}
