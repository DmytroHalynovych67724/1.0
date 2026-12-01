import { useEffect, useRef, useState } from 'react';
import { createPath, Link, useLocation } from 'react-router-dom';
import { api } from '../api';
import ProductImage from './ProductImage';
import { specLabels } from '../specLabels.mjs';
import { useStore } from '../store';
import BrandMark from './BrandMark';
import { sectionPath } from '../catalogSections.mjs';

const copy = {
  pl: {
    chat: 'Rozmowa', specs: 'Parametry', specPrompt: 'Marka i dokładny model', source: 'Źródło',
    specGuest: 'Zaloguj się, aby sprawdzić parametry w źródłach.', specHint: 'Wpisz dokładny model, np. Motorola Moto G84 5G.',
    specFound: 'Parametry znalezione w źródłach. Sprawdź wariant urządzenia przed zakupem.',
    specMissing: 'Brak parametrów z cytatem dla tego modelu. Sprawdź pisownię i dopisz pełną nazwę wraz z wersją.',
    specLimit: 'Limit sprawdzania parametrów. Spróbuj za kilka minut.', specError: 'Nie udało się sprawdzić źródeł. Spróbuj ponownie.',
    title: 'Doradca NaShary', beta: 'elektronika · dobór ofert', ai: 'AI · Groq', local: 'Wyszukiwanie', restricted: 'Tylko elektronika', setup: 'AI nie jest jeszcze podłączone. Wyszukiwanie ofert działa.',
    lead: 'AI przez Groq może się mylić. Sprawdzaj dokładny wariant; ceny i dostępność są w kartach ofert.',
    welcome: 'Cześć! Zapytaj o parametry, porównanie lub zgodność sprzętu. Podaj model i budżet, a znajdę rzeczywiste oferty NaShary w Twoim regionie.',
    placeholder: 'Czego szukasz?', send: 'Wyślij', clear: 'Wyczyść rozmowę', close: 'Zamknij',
    showAll: 'Pokaż wszystkie wyniki', error: 'Nie udało się teraz przeszukać katalogu. Spróbuj ponownie.',
    region: 'Oferty tylko z regionu', used: 'Używane', new: 'Nowe', verified: 'Zweryfikowany',
    quick: ['Czym OLED różni się od IPS?', 'Ile RAM potrzebuje laptop?', 'Używany iPhone do 2000 zł'],
  },
  uk: {
    chat: 'Консультація', specs: 'Характеристики', specPrompt: 'Бренд і точна модель', source: 'Джерело',
    specGuest: 'Увійди, щоб перевірити характеристики за джерелами.', specHint: 'Введи точну модель, наприклад Motorola Moto G84 5G.',
    specFound: 'Знайдені характеристики з джерелами. Перед покупкою звір версію пристрою.',
    specMissing: 'Для цієї моделі бракує характеристик із цитатами. Перевір написання й додай повну назву з версією.',
    specLimit: 'Досягнуто ліміту перевірок. Спробуй за кілька хвилин.', specError: 'Не вдалося перевірити джерела. Спробуй ще раз.',
    title: 'Техноконсультант NaShary', beta: 'техніка · підбір товарів', ai: 'AI · Groq', local: 'Пошук каталогу', restricted: 'Лише про техніку', setup: 'AI-консультації ще не підключені. Пошук товарів працює.',
    lead: 'AI через Groq може помилятися. Перевіряй точну версію пристрою; ціни й наявність — у картках товарів.',
    welcome: 'Привіт! Запитай про характеристики, порівняння чи сумісність техніки. Або напиши модель і бюджет — підберу реальні оголошення NaShary у твоєму регіоні.',
    placeholder: 'Що шукаєш?', send: 'Надіслати', clear: 'Очистити розмову', close: 'Закрити',
    showAll: 'Показати всі результати', error: 'Зараз не вдалося перевірити каталог. Спробуй ще раз.',
    region: 'Пропозиції лише з регіону', used: 'Вживане', new: 'Нове', verified: 'Позначений акаунт продавця',
    quick: ['Чим OLED відрізняється від IPS?', 'Скільки RAM потрібно ноутбуку?', 'Вживаний iPhone до 2000'],
  },
  en: {
    chat: 'Advice', specs: 'Specifications', specPrompt: 'Brand and exact model', source: 'Source',
    specGuest: 'Sign in to check device specifications against sources.', specHint: 'Enter the exact model, for example Motorola Moto G84 5G.',
    specFound: 'Specifications found in sources. Check the device variant before buying.',
    specMissing: 'No specifications with quotes for this model. Check the spelling and include the full model name and version.',
    specLimit: 'Specification lookup limit reached. Try in a few minutes.', specError: 'Could not check the sources. Try again.',
    title: 'NaShary tech adviser', beta: 'electronics · product finder', ai: 'AI · Groq', local: 'Catalog search', restricted: 'Electronics only', setup: 'AI is not connected yet. Product search still works.',
    lead: 'AI via Groq can make mistakes. Verify the exact device version; prices and availability appear in product cards.',
    welcome: 'Hi! Ask about device specifications, comparisons or compatibility. Give me a model and budget to find real NaShary offers in your region.',
    placeholder: 'What are you looking for?', send: 'Send', clear: 'Clear conversation', close: 'Close',
    showAll: 'Show all results', error: 'I could not search the catalog right now. Please try again.',
    region: 'Offers only from', used: 'Pre-owned', new: 'New', verified: 'Verified',
    quick: ['How does OLED differ from IPS?', 'How much RAM does a laptop need?', 'Used iPhone under 2000'],
  },
};

function AssistantProduct({ product, language, formatPrice, close }) {
  const c = copy[language] || copy.pl;
  return (
    <Link className="assistant-product" to={`/product/${product.id}`} onClick={close}>
      <ProductImage src={product.images?.[0]} category={product.category} language={language} alt="" />
      <span>
        <b>{product.title}</b>
        <small>{product.location} · {product.condition === 'new' ? c.new : c.used}{product.sellerVerified ? ` · ${c.verified}` : ''}</small>
      </span>
      <strong>{formatPrice(product.price, product.currency)}</strong>
    </Link>
  );
}

function sourcedFacts(result, language) {
  const facts = result.ai?.referenceFacts ?? Object.entries(result.ai?.evidence || {}).map(([key, evidence]) => ({
    key, value: result.specs?.[key], ...evidence,
  }));
  return facts.flatMap(({ key, value, url, quote }) => {
    const label = Object.hasOwn(specLabels, key) && specLabels[key][language];
    if (!label || !value || !quote || typeof url !== 'string' || !url.startsWith('https://')) return [];
    return [{ key, label, value, url, quote }];
  });
}

export default function Assistant() {
  const { region, language } = useStore();
  return <CatalogSearchAssistant key={`${region}:${language}`} />;
}

function CatalogSearchAssistant() {
  const { language, region, regions, formatPrice, user, t } = useStore();
  const location = useLocation();
  const { pathname } = location;
  const c = copy[language] || copy.pl;
  const [open, setOpen] = useState(false);
  const [aiConfigured, setAIConfigured] = useState(null);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('chat');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const messagesRef = useRef(null);
  const requestRef = useRef(0);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    api('/marketplace/assistant/status').then(data => { if (active) setAIConfigured(data.configured); }).catch(() => {});
    return () => { active = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages, busy, open]);

  const runSearch = async (value, requestMode = mode) => {
    const text = String(value || '').trim();
    if (busy || (requestMode === 'specs' ? !user || text.length < 3 || text.length > 100 : text.length < 2)) return;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    const messageId = `assistant-${requestId}`;
    setMessages((current) => [...current, { id: `${messageId}-user`, role: 'user', text, mode: requestMode }]);
    setQuery('');
    setBusy(true);
    try {
      const history = messages
        .filter((message) => message.mode === 'chat')
        .slice(-6)
        .map((message) => ({
          role: message.role,
          content: message.role === 'user' ? message.text : message.reply,
        }))
        .filter((message) => message.content);
      const response = requestMode === 'specs'
        ? await api('/device-specs/ai', { method: 'POST', body: JSON.stringify({ query: text }) })
        : await api('/marketplace/assistant', { method: 'POST', body: JSON.stringify({ q: text, region, language, history }) });
      if (requestId !== requestRef.current) return;
      if (requestMode === 'specs') {
        const models = (response.results || []).map((result) => ({
          title: result.title || [result.brand, result.model].filter(Boolean).join(' '),
          facts: sourcedFacts(result, language),
        })).filter((model) => model.title && model.facts.length);
        setMessages((current) => [...current, {
          id: `${messageId}-assistant`, role: 'assistant', mode: requestMode,
          reply: models.length ? c.specFound : c.specMissing, models,
        }]);
      } else {
        setMessages((current) => [...current, { id: `${messageId}-assistant`, role: 'assistant', mode: requestMode, ...response }]);
      }
    } catch (error) {
      if (requestId !== requestRef.current) return;
      const reply = requestMode === 'specs' ? (error.code === 'AI_SPEC_RATE_LIMIT' ? c.specLimit : c.specError) : c.error;
      setMessages((current) => [...current, { id: `${messageId}-error`, role: 'assistant', mode: requestMode, reply }]);
    } finally {
      if (requestId === requestRef.current) setBusy(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    runSearch(query);
  };

  const clearConversation = () => {
    requestRef.current += 1;
    setBusy(false);
    setMessages([]);
    setQuery('');
  };

  if (pathname.startsWith('/games') || pathname === '/cart' || pathname === '/auth') return null;
  return (
    <div className={`assistant${open ? ' is-open' : ''}`}>
      <button className="assistant-toggle" type="button" onClick={() => setOpen((value) => !value)} aria-label={c.title} aria-expanded={open} aria-controls="nashary-assistant">
        <BrandMark /><b>?</b>
      </button>
      {open && (
        <section className="assistant-panel" id="nashary-assistant" role="dialog" aria-label={c.title}>
          <header className="assistant-panel__header">
            <div><h3>{c.title}</h3><small>{c.region}: {regions[region].label[language]}</small></div>
            <div className="assistant-header-actions">
              {messages.length > 0 && <button type="button" onClick={clearConversation} aria-label={c.clear} title={c.clear}>↺</button>}
              <button type="button" onClick={() => setOpen(false)} aria-label={c.close}>×</button>
            </div>
          </header>

          <div className="assistant-messages-react" ref={messagesRef} aria-live="polite">
            {mode === 'chat' && aiConfigured === false && <p className="assistant-connection-note">{c.setup}</p>}
            <div className="assistant-bubble assistant-bubble--assistant"><span className="assistant-avatar"><BrandMark /></span><p>{mode === 'specs' ? c.specHint : c.welcome}</p></div>
            {messages.map((message) => message.role === 'user' ? (
              <div className="assistant-bubble assistant-bubble--user" key={message.id}><p>{message.text}</p></div>
            ) : (
              <div className="assistant-bubble assistant-bubble--assistant" key={message.id}>
                <span className="assistant-avatar"><BrandMark /></span>
                <div className="assistant-answer">
                  {message.assistantMode && <small className="assistant-mode">{message.assistantMode === 'ai' ? c.ai : message.assistantMode === 'restricted' ? c.restricted : c.local}</small>}
                  <p>{message.reply}</p>
                  {message.models?.map((model, index) => <div className="assistant-spec-model" key={`${model.title}-${index}`}>
                    <h4>{model.title}</h4>
                    <dl>{model.facts.map((fact) => <div key={fact.key}>
                      <dt>{fact.label}</dt>
                      <dd>{fact.value} <a href={fact.url} target="_blank" rel="noreferrer" title={fact.quote} aria-label={`${c.source} · ${fact.label}`}>{c.source} ↗</a></dd>
                    </div>)}</dl>
                  </div>)}
                  {message.results?.length > 0 && <div className="assistant-products">{message.results.map((product) => <AssistantProduct product={product} language={language} formatPrice={formatPrice} close={() => setOpen(false)} key={product.id} />)}</div>}
                  {message.catalogQuery && <Link className="assistant-show-all" to={`${sectionPath(message.filters?.condition || 'all')}?${message.catalogQuery}`} onClick={() => setOpen(false)}>{c.showAll}<span>→</span></Link>}
                </div>
              </div>
            ))}
            {busy && <div className="assistant-bubble assistant-bubble--assistant"><span className="assistant-avatar"><BrandMark /></span><span className="assistant-typing"><i /><i /><i /></span></div>}
          </div>

          <div className="assistant-controls">
            <div className="assistant-modes">
              <button type="button" aria-pressed={mode === 'chat'} disabled={busy} onClick={() => setMode('chat')}>{c.chat}</button>
              <button type="button" aria-pressed={mode === 'specs'} disabled={busy} onClick={() => setMode('specs')}>{c.specs}</button>
            </div>
            {mode === 'chat' && <div className="assistant-quick-react">{c.quick.map((item) => <button type="button" onClick={() => runSearch(item, 'chat')} disabled={busy} key={item}>{item}</button>)}</div>}
          </div>
          {mode === 'specs' && !user ? <div className="assistant-spec-login"><p>{c.specGuest}</p><Link className="quiet-button" to="/auth" state={{ from: createPath(location) }}>{t('login')}</Link></div> :
            <form className="assistant-form-react" onSubmit={submit}>
              <input maxLength={mode === 'specs' ? 100 : 600} aria-label={mode === 'specs' ? c.specPrompt : c.placeholder} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={mode === 'specs' ? c.specPrompt : c.placeholder} autoComplete="off" />
              <button type="submit" disabled={busy || (mode === 'specs' ? query.trim().length < 3 || query.trim().length > 100 : query.trim().length < 2)} aria-label={c.send}>↑</button>
            </form>}
          <p className="assistant-disclaimer">{c.lead}</p>
        </section>
      )}
    </div>
  );
}
