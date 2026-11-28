import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

const copy = {
  uk: {
    action: 'Оцінити ціну', loading: 'Зіставляємо оголошення…', error: 'Не вдалося перевірити ціну. Спробуй ще раз.',
    below: 'Нижче діапазону', within: 'У межах діапазону', above: 'Вище діапазону', insufficient: 'Замало зіставних оголошень',
    sample: 'Зіставних оголошень', sources: 'Порівняти оголошення', note: 'Зіставляємо ціни пропозицій NaShary. Вони можуть відрізнятися від сум фактичних продажів.',
    advice: 'Порада AI', tip: 'Що перевірити',
    checks: { condition: 'Звір стан і дефекти на фото та під час огляду.', configuration: 'Звір точну модель і комплектацію перед покупкою.', warranty: 'Перевір строк і умови гарантії.', completeness: 'Уточни, що входить у комплект.', photos: 'Попроси актуальні фото саме цього пристрою.' },
  },
  pl: {
    action: 'Oceń cenę', loading: 'Porównujemy ogłoszenia…', error: 'Nie udało się sprawdzić ceny. Spróbuj ponownie.',
    below: 'Poniżej zakresu', within: 'W zakresie', above: 'Powyżej zakresu', insufficient: 'Za mało porównywalnych ofert',
    sample: 'Porównywalne oferty', sources: 'Porównaj ogłoszenia', note: 'Porównujemy ceny ofert NaShary. Rzeczywiste ceny sprzedaży mogą być inne.',
    advice: 'Wskazówka AI', tip: 'Co sprawdzić',
    checks: { condition: 'Sprawdź stan i wady na zdjęciach oraz przy oględzinach.', configuration: 'Sprawdź dokładny model i konfigurację przed zakupem.', warranty: 'Sprawdź okres i warunki gwarancji.', completeness: 'Ustal, co jest w zestawie.', photos: 'Poproś o aktualne zdjęcia tego egzemplarza.' },
  },
  en: {
    action: 'Check price', loading: 'Comparing listings…', error: 'Could not check the price. Try again.',
    below: 'Below the range', within: 'Within the range', above: 'Above the range', insufficient: 'Too few comparable listings',
    sample: 'Comparable listings', sources: 'Compare listings', note: 'NaShary asking prices can differ from actual sale prices.',
    advice: 'AI tip', tip: 'What to check',
    checks: { condition: 'Check the condition and defects in photos and in person.', configuration: 'Verify the exact model and configuration before buying.', warranty: 'Check the warranty length and terms.', completeness: 'Confirm what comes with the device.', photos: 'Ask for current photos of this exact device.' },
  },
};

export default function ListingPriceCheck({ product, language, formatPrice }) {
  const c = copy[language] || copy.pl;
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function check() {
    if (busy || result) return;
    setBusy(true);
    setError(false);
    try {
      setResult(await api(`/marketplace/products/${encodeURIComponent(product.id)}/price-check`, {
        method: 'POST',
        body: JSON.stringify({ language }),
      }));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="listing-price-check">
      {!result && <button className="quiet-button" type="button" onClick={check} disabled={busy} aria-busy={busy}>{busy ? c.loading : c.action}</button>}
      {error && <p role="alert">{c.error}</p>}
      {result && (
        <>
          <div role="status">
            <b className={`listing-price-verdict is-${result.verdict}`}>{c[result.verdict]}</b>
            {result.range && <p>{formatPrice(result.range.min, result.currency)} – {formatPrice(result.range.max, result.currency)}</p>}
            <p>{c.sample}: {result.count}. {c.note}</p>
            <p><b>{result.assistant === 'groq' ? c.advice : c.tip}:</b> {c.checks[result.check]}</p>
          </div>
          {result.comparables.length > 0 && (
            <details>
              <summary>{c.sources}</summary>
              <ul>{result.comparables.map((offer) => <li key={offer.id}><Link to={`/product/${offer.id}`}>{offer.title}</Link> · {formatPrice(offer.price, result.currency)}</li>)}</ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
