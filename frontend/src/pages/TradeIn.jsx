import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useStore } from '../store';
import { categoryLabel } from '../catalogTaxonomy';

const words = {
  pl: { eyebrow: 'NaShary Circular', title: 'Wyceń swój stary sprzęt', text: 'Trzy krótkie kroki: urządzenie, stan i sprawność. Otrzymasz orientacyjną cenę dla swojego regionu.', category: 'Rodzaj urządzenia', brand: 'Marka', model: 'Dokładny model', brandHint: 'np. Apple', modelHint: 'np. iPhone 15 Pro 256 GB', condition: 'Stan wizualny', excellent: 'Jak nowy', excellentNote: 'Bez widocznych śladów', good: 'Dobry', goodNote: 'Lekkie ślady używania', fair: 'Zużyty', fairNote: 'Rysy i wyraźne ślady', damaged: 'Uszkodzony', damagedNote: 'Wymaga naprawy', check: 'Co działa poprawnie?', submit: 'Oblicz wycenę', calculating: 'Obliczam…', result: 'Szacowana wartość', waiting: 'Uzupełnij formularz, aby zobaczyć wycenę.', create: 'Wystaw urządzenie', disclaimer: 'Wycena jest orientacyjna. Dokładna cena zależy od pamięci, zdjęć, kompletu i popytu.' },
  uk: { eyebrow: 'NaShary Circular', title: 'Оцініть стару техніку', text: 'Три короткі кроки: пристрій, стан і справність. Ви отримаєте орієнтовну ціну для свого регіону.', category: 'Тип пристрою', brand: 'Бренд', model: 'Точна модель', brandHint: 'наприклад Apple', modelHint: 'наприклад iPhone 15 Pro 256 GB', condition: 'Зовнішній стан', excellent: 'Як новий', excellentNote: 'Без помітних слідів', good: 'Добрий', goodNote: 'Легкі сліди використання', fair: 'Зношений', fairNote: 'Подряпини та помітні сліди', damaged: 'Пошкоджений', damagedNote: 'Потребує ремонту', check: 'Що працює правильно?', submit: 'Розрахувати оцінку', calculating: 'Розраховую…', result: 'Орієнтовна вартість', waiting: 'Заповніть форму, щоб побачити оцінку.', create: 'Створити оголошення', disclaimer: 'Оцінка орієнтовна. Точна ціна залежить від пам’яті, фотографій, комплекту та попиту.' },
  en: { eyebrow: 'NaShary Circular', title: 'Value your old device', text: 'Three short steps: device, condition and functionality. You will get an estimated regional value.', category: 'Device type', brand: 'Brand', model: 'Exact model', brandHint: 'e.g. Apple', modelHint: 'e.g. iPhone 15 Pro 256 GB', condition: 'Cosmetic condition', excellent: 'Like new', excellentNote: 'No visible wear', good: 'Good', goodNote: 'Light signs of use', fair: 'Worn', fairNote: 'Scratches and visible wear', damaged: 'Damaged', damagedNote: 'Needs repair', check: 'What works correctly?', submit: 'Calculate estimate', calculating: 'Calculating…', result: 'Estimated value', waiting: 'Complete the form to see an estimate.', create: 'List this device', disclaimer: 'This is an estimate. Final value depends on storage, photos, included items and demand.' },
};

const marketCopy = {
  pl: ['Pamięć (opcjonalnie)', 'Mediana cen ofert', 'Za mało danych do wyceny', 'Potrzeba co najmniej dwóch aktywnych ofert tej samej wersji i stanu w tym regionie.', 'Oferty referencyjne', 'Inny lub niepodany stan', 'To ceny ogłoszeń, nie ceny sprzedaży ani oferta odkupu.', 'Porównaj ogłoszenia tego samego modelu. Możesz zawęzić wyniki do pojemności pamięci.', 'Zakres cen ofert'],
  uk: ['Накопичувач (необов’язково)', 'Медіана цін оголошень', 'Замало даних для оцінки', 'Потрібні щонайменше дві активні пропозиції тієї самої моделі й стану в цьому регіоні.', 'Оголошення для орієнтиру', 'Інший або невказаний стан', 'Це ціни в оголошеннях. Фактична ціна продажу й сума викупу можуть відрізнятися.', 'Порівняй ціни на ту саму модель. За бажанням уточни обсяг накопичувача.', 'Діапазон цін оголошень'],
  en: ['Storage (optional)', 'Median asking price', 'Too few comparable listings', 'At least two active offers for the same model and condition are needed in this market.', 'Reference listings', 'Different or unknown condition', 'These are asking prices. Actual sale and buyback prices may differ.', 'Compare prices for the same model. Specify storage to narrow the results.', 'Asking price range'],
};
const errors = {
  pl: {
    storage: 'Podaj pojemność pamięci, np. 256 GB lub 1 TB.',
    model: 'Sprawdź pojemność podaną w nazwie modelu, np. 256 GB.',
    invalid: 'Sprawdź markę, model i stan urządzenia.',
  },
  uk: {
    storage: 'Вкажи обсяг пам’яті, наприклад 256 ГБ або 1 ТБ.',
    model: 'Перевір обсяг пам’яті в назві моделі, наприклад 256 ГБ.',
    invalid: 'Перевір бренд, модель і стан пристрою.',
  },
  en: {
    storage: 'Enter a storage capacity such as 256 GB or 1 TB.',
    model: 'Check the storage capacity in the model name, for example 256 GB.',
    invalid: 'Check the device brand, model and condition.',
  },
};

const categories = [['Smartfony', '▯'], ['Laptopy', '⌨'], ['Tablety', '▭'], ['Gaming', '◇'], ['Audio', '◉']];

export default function TradeIn() {
  const { user, language, region, regions, formatPrice } = useStore();
  const c = words[language] || words.pl;
  const navigate = useNavigate();
  const [storageLabel, medianLabel, insufficient, insufficientHelp, references, otherGrade, askingNote, pageLead, rangeLabel] = marketCopy[language] || marketCopy.pl;
  const [form, setForm] = useState({ category: 'Smartfony', brand: '', model: '', condition: 'good', storage: '' });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [failure, setFailure] = useState(null);
  const currentFailure = failure?.region === region ? failure : null;
  const errorCopy = errors[language] || errors.pl;
  const error = errorCopy[currentFailure?.field] || currentFailure?.message;
  useEffect(() => { document.title = `${c.title} — NaShary`; }, [c.title]);
  if (!user) return <Navigate to="/auth" state={{ from: '/trade-in' }} replace />;
  const currentResult = result?.region === region ? result : null;
  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setResult(null);
    setFailure(null);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    setResult(null);
    try {
      setResult(await api('/marketplace/trade-in', { method: 'POST', body: JSON.stringify({ ...form, region }) }));
    } catch (requestError) {
      const detail = requestError.details?.[0]?.field;
      const field = requestError.code === 'VALIDATION_ERROR' ? (detail === 'storage' || detail === 'model' ? detail : 'invalid') : null;
      setFailure({ field, region, message: requestError.message });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="shell trade-in-page">
      <header><h1>{c.title}</h1><p>{pageLead}</p></header>
      <div className="trade-in-layout">
        <form onSubmit={submit} aria-busy={busy}>
          <fieldset className="trade-fields" disabled={busy}>
            <section className="trade-step">
              <header><div><b>{c.category}</b></div></header>
              <div className="trade-category-grid">
                {categories.map(([value, icon]) => (
                  <button className={form.category === value ? 'is-active' : ''} aria-pressed={form.category === value} type="button" onClick={() => update('category', value)} key={value}>
                    <i aria-hidden="true">{icon}</i><span>{categoryLabel(value, language)}</span>
                  </button>
                ))}
              </div>
              <div className="trade-device-fields">
                <label><span>{c.brand}</span><input required maxLength={60} placeholder={c.brandHint} value={form.brand} onChange={(event) => update('brand', event.target.value)} /></label>
                <label><span>{c.model}</span><input required maxLength={100} aria-invalid={currentFailure?.field === 'model'} aria-describedby={currentFailure?.field === 'model' ? 'trade-error' : undefined} value={form.model} onChange={(event) => update('model', event.target.value)} /></label>
                <label className="trade-storage"><span>{storageLabel}</span><input maxLength={16} aria-invalid={currentFailure?.field === 'storage'} aria-describedby={currentFailure?.field === 'storage' ? 'trade-error' : undefined} placeholder="256 GB" value={form.storage} onChange={(event) => update('storage', event.target.value)} /></label>
              </div>
            </section>
            <section className="trade-step">
              <header><div><b>{c.condition}</b></div></header>
              <div className="trade-condition-grid">
                {['excellent', 'good', 'fair', 'damaged'].map((value) => (
                  <label className={form.condition === value ? 'is-active' : ''} key={value}>
                    <input type="radio" name="condition" value={value} checked={form.condition === value} onChange={() => update('condition', value)} />
                    <b>{c[value]}</b><small>{c[`${value}Note`]}</small>
                  </label>
                ))}
              </div>
            </section>
            {error && <p id="trade-error" className="trade-error" role="alert">{error}</p>}
            <button className="primary-button trade-submit" type="submit">{busy ? c.calculating : c.submit}</button>
          </fieldset>
        </form>
        <aside className="trade-market-result">
          <div role="status">
            <span className="trade-result-label">{currentResult?.range ? medianLabel : c.result}</span>
            {currentResult?.range ? (
              <>
                <strong>{formatPrice(currentResult.estimate, currentResult.currency)}</strong>
                <p>{rangeLabel}: {formatPrice(currentResult.range.min, currentResult.currency)} – {formatPrice(currentResult.range.max, currentResult.currency)} ({currentResult.count})</p>
              </>
            ) : currentResult ? (
              <><h2>{insufficient}</h2><p>{insufficientHelp}</p></>
            ) : <p>{busy ? c.calculating : c.waiting}</p>}
          </div>
          <small>{regions[region].label[language]}</small>
          {currentResult?.comparables?.length > 0 && (
            <div className="trade-comparables">
              <h3>{references}</h3>
              <ul>{currentResult.comparables.map((offer) => (
                <li key={offer.id}>
                  <Link to={`/product/${offer.id}`}>{offer.title}</Link>
                  <b>{formatPrice(offer.price, currentResult.currency)}</b>
                  {!offer.sameCondition && <small>{otherGrade}</small>}
                </li>
              ))}</ul>
              <p>{askingNote}</p>
            </div>
          )}
          {currentResult && <button className="quiet-button" type="button" onClick={() => navigate('/sell')}>{c.create}</button>}
        </aside>
      </div>
    </div>
  );
}
