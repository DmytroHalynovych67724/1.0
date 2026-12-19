import DemoOrders, { useDemoOrders } from '../components/DemoOrders';
import PurchaseReview from '../components/PurchaseReview';
import { ShipmentSummary, FulfillmentHistory } from '../components/Shipment';
import SaleTerms, { SaleTermsFields } from '../components/SaleTerms';
import { preparePhoto } from '../preparePhoto';
import { photoCopy } from '../photoPolicy.mjs';
import { specLabels as listingSpecLabels } from '../specLabels.mjs';
import SellerSales, { salesCopy } from '../components/SellerSales';
import SellerInventory from '../components/SellerInventory';
import { canListNew, initialListingCondition } from '../sellerInventory.mjs';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { api, imageUrl } from '../api';
import { deliveryNames, localized, paymentNames } from '../checkoutOptions';
import { useStore } from '../store';
import { languages } from '../i18n';
import MarketplaceCenter from '../components/MarketplaceCenter';
import AccountSettings from '../components/AccountSettings';
import StaffPanel from '../components/StaffPanel';
import { accountCopy } from '../accountCopy';
import { categoryLabel } from '../catalogTaxonomy';
import { specCopy } from '../specCopy';
import { aiSpecCopy } from '../aiSpecCopy';
import { selectSpecLookupResult, specsAfterLookup, lookupRequestKey } from '../specLookupSelection.mjs';
import { listingFormCopy } from '../listingFormCopy';
import AccountAccess, { accessLabel } from '../components/AccountAccess';
import SupplyFields from '../components/SupplyFields';
import UsedConditionFields from '../components/UsedConditionFields';
import { newSellerCopy, supplyCopy } from '../supplyDetails.mjs';

const blankListing = {
  title: '',
  description: '',
  price: '',
  category: 'Smartfony',
  location: 'Warszawa',
  condition: 'used',
  brand: '',
  stock: 1,
  image: '',
  images: [],
  delivery: 'both',
  specs: {},
  supplyDetails: {},
  model: '', warranty: 'none', negotiable: true, urgent: false, status: 'active',
  inspection: { screen: false, battery: false, cameras: false, buttons: false, connectivity: false, serialNumber: false },
  deviceDetails: { batteryHealth: '', display: '', body: '', completeness: '', defects: '', grade: '', serialChecked: false, specSource: '', specSourceId: '' },
};

const listingCategories = [
  'Smartfony',
  'Laptopy',
  'Tablety',
  'Gaming',
  'Audio',
  'Monitory',
  'Foto',
  'Akcesoria',
];
const listingSpecs = {
  Smartfony: ['color', 'screen', 'displayType', 'resolution', 'refreshRate', 'displayFeatures', 'processor', 'ram', 'ramType', 'storage', 'battery', 'charging', 'mainCamera', 'frontCamera', 'cameraFeatures', 'features', 'sim', 'os', 'connectivity', 'wifi', 'bluetooth', 'weight'],
  Laptopy: ['color', 'screen', 'displayType', 'resolution', 'refreshRate', 'processor', 'ram', 'ramType', 'storage', 'gpu', 'battery', 'os', 'connectivity', 'wifi', 'bluetooth', 'weight'],
  Tablety: ['color', 'screen', 'displayType', 'resolution', 'refreshRate', 'processor', 'ram', 'storage', 'battery', 'charging', 'os', 'connectivity', 'wifi', 'bluetooth', 'weight'],
  Gaming: ['color', 'platform', 'processor', 'ram', 'storage', 'gpu', 'resolution', 'refreshRate', 'connectivity', 'wifi', 'bluetooth'],
  Audio: ['color', 'audioType', 'connectivity', 'bluetooth', 'battery', 'charging', 'features', 'weight'],
  Monitory: ['color', 'screen', 'displayType', 'resolution', 'refreshRate', 'displayFeatures', 'connectivity', 'features'],
  Foto: ['color', 'resolution', 'displayType', 'connectivity', 'wifi', 'bluetooth', 'features', 'weight'],
  Akcesoria: ['color', 'accessoryType', 'connectivity', 'bluetooth', 'battery', 'charging', 'features', 'weight'],
};

const words = {
  pl: {
    hello: 'Dzień dobry',
    overview: 'Przegląd',
    listings: 'Ogłoszenia',
    orders: 'Zamówienia',
    messages: 'Wiadomości',
    saved: 'Zapisane', moderation: 'Moderacja',
    add: 'Nowe ogłoszenie',
    emptyListings: 'Nie masz jeszcze własnych ogłoszeń.',
    emptyOrders: 'Nie masz jeszcze zamówień.',
    emptyChats: 'Rozmowy ze sprzedawcami i kupującymi pojawią się tutaj.',
    edit: 'Edytuj',
    remove: 'Usuń',
    save: 'Zapisz ogłoszenie',
    cancel: 'Anuluj',
    send: 'Wyślij',
    offer: 'Zaproponuj cenę',
    accept: 'Akceptuj',
    reject: 'Odrzuć',
    sellerZone: 'Twoja strefa sprzedaży',
    accountText: 'Ogłoszenia, zamówienia i negocjacje w jednym spokojnym miejscu.',
    title: 'Nazwa',
    price: 'Cena',
    quantity: 'Liczba sztuk',
    brand: 'Marka',
    category: 'Kategoria',
    condition: 'Stan',
    used: 'Używany',
    new: 'Nowy',
    location: 'Lokalizacja',
    image: 'URL zdjęcia (opcjonalnie)',
    description: 'Opis',
    newChat: 'Nowa rozmowa',
    negotiation: 'Negocjacja',
    proposal: 'Oferta',
    messagePlaceholder: 'Napisz wiadomość…',
    deleteConfirm: 'Usunąć ogłoszenie?',
    pieces: 'szt.',
    sellerInfo: 'Dodawaj i edytuj oferty, kontroluj stan magazynowy.',
    orderInfo: 'Historia zakupów, ceny po negocjacji i status realizacji.',
    chatInfo: 'Bezpieczny czat i uporządkowane propozycje cenowe.',
    avatar: 'Zmień zdjęcie',
    avatarSaved: 'Zdjęcie profilowe zapisane.',
    deleteMessage: 'Usuń wiadomość',
    model: 'Rozpoznany model', autoSpecs: 'Pobierz dane modelu', searchingSpecs: 'Rozpoznaję model i pobieram parametry…', chooseModel: 'Wybierz znaleziony model', noSpecs: 'Nie rozpoznano modelu. Uzupełnij markę, model i parametry ręcznie.', specsApplied: 'Model rozpoznany — dane techniczne uzupełniono automatycznie.', photos: 'Zdjęcia (maks. 8)', photoHint: 'Kliknij lub przeciągnij pliki JPG, PNG albo WebP. Pierwsze zdjęcie będzie główne.', warranty: 'Gwarancja', negotiable: 'Cena do negocjacji', urgent: 'Pilne ogłoszenie', status: 'Status ogłoszenia', inspection: 'Co zostało sprawdzone?', active: 'Aktywne', reserved: 'Zarezerwowane', sold: 'Sprzedane', draft: 'Szkic', deviceState: 'Szczegółowy stan', batteryHealth: 'Kondycja baterii %', displayState: 'Stan ekranu', bodyState: 'Stan obudowy', completeness: 'Zestaw', defects: 'Wady i usterki', grade: 'Klasa stanu', serialChecked: 'Numer seryjny sprawdzony',
  },
  uk: {
    hello: 'Вітаємо',
    overview: 'Огляд',
    listings: 'Оголошення',
    orders: 'Замовлення',
    messages: 'Повідомлення',
    saved: 'Збережене', moderation: 'Модерація',
    add: 'Нове оголошення',
    emptyListings: 'У вас ще немає власних оголошень.',
    emptyOrders: 'У вас ще немає замовлень.',
    emptyChats: 'Діалоги з продавцями й покупцями з’являться тут.',
    edit: 'Редагувати',
    remove: 'Видалити',
    save: 'Зберегти оголошення',
    cancel: 'Скасувати',
    send: 'Надіслати',
    offer: 'Запропонувати ціну',
    accept: 'Прийняти',
    reject: 'Відхилити',
    sellerZone: 'Ваша зона продажів',
    accountText: 'Оголошення, покупки й торг в одному спокійному місці.',
    title: 'Назва',
    price: 'Ціна',
    quantity: 'Кількість',
    brand: 'Бренд',
    category: 'Категорія',
    condition: 'Стан',
    used: 'Вживаний',
    new: 'Новий',
    location: 'Локація',
    image: 'URL фото (необов’язково)',
    description: 'Опис',
    newChat: 'Нова розмова',
    negotiation: 'Торг',
    proposal: 'Пропозиція',
    messagePlaceholder: 'Напишіть повідомлення…',
    deleteConfirm: 'Видалити оголошення?',
    pieces: 'шт.',
    sellerInfo: 'Додавайте й редагуйте пропозиції та контролюйте залишки.',
    orderInfo: 'Історія покупок, погоджені ціни та статус виконання.',
    chatInfo: 'Безпечний чат і впорядковані цінові пропозиції.',
    avatar: 'Змінити фото',
    avatarSaved: 'Фото профілю збережено.',
    deleteMessage: 'Видалити повідомлення',
    model: 'Розпізнана модель', autoSpecs: 'Завантажити дані моделі', searchingSpecs: 'Розпізнаю модель і завантажую характеристики…', chooseModel: 'Оберіть знайдену модель', noSpecs: 'Модель не розпізнано. Заповніть бренд, модель і параметри вручну.', specsApplied: 'Модель розпізнано — характеристики заповнено автоматично.', photos: 'Фотографії (до 8)', photoHint: 'Натисніть або перетягніть JPG, PNG чи WebP. Перше фото буде головним.', warranty: 'Гарантія', negotiable: 'Можливий торг', urgent: 'Термінове оголошення', status: 'Статус оголошення', inspection: 'Що було перевірено?', active: 'Активне', reserved: 'Зарезервовано', sold: 'Продано', draft: 'Чернетка', deviceState: 'Детальний стан', batteryHealth: 'Стан батареї %', displayState: 'Стан екрана', bodyState: 'Стан корпусу', completeness: 'Комплектація', defects: 'Дефекти', grade: 'Клас стану', serialChecked: 'Серійний номер перевірено',
  },
  en: {
    hello: 'Hello',
    overview: 'Overview',
    listings: 'Listings',
    orders: 'Orders',
    messages: 'Messages',
    saved: 'Saved', moderation: 'Moderation',
    add: 'New listing',
    emptyListings: 'You do not have any listings yet.',
    emptyOrders: 'You do not have any orders yet.',
    emptyChats: 'Conversations with sellers and buyers will appear here.',
    edit: 'Edit',
    remove: 'Delete',
    save: 'Save listing',
    cancel: 'Cancel',
    send: 'Send',
    offer: 'Make an offer',
    accept: 'Accept',
    reject: 'Reject',
    sellerZone: 'Your selling space',
    accountText: 'Listings, orders and negotiations in one calm place.',
    title: 'Title',
    price: 'Price',
    quantity: 'Quantity',
    brand: 'Brand',
    category: 'Category',
    condition: 'Condition',
    used: 'Used',
    new: 'New',
    location: 'Location',
    image: 'Image URL (optional)',
    description: 'Description',
    newChat: 'New conversation',
    negotiation: 'Negotiation',
    proposal: 'Offer',
    messagePlaceholder: 'Write a message…',
    deleteConfirm: 'Delete this listing?',
    pieces: 'pcs.',
    sellerInfo: 'Add and edit listings and manage stock.',
    orderInfo: 'Purchase history, negotiated prices and fulfilment status.',
    chatInfo: 'Secure chat and structured price offers.',
    avatar: 'Change photo',
    avatarSaved: 'Profile photo saved.',
    deleteMessage: 'Delete message',
    model: 'Recognized model', autoSpecs: 'Fetch model data', searchingSpecs: 'Recognizing model and fetching specifications…', chooseModel: 'Choose a matching model', noSpecs: 'Model not recognized. Enter brand, model and specifications manually.', specsApplied: 'Model recognized — specifications filled automatically.', photos: 'Photos (up to 8)', photoHint: 'Click or drop JPG, PNG or WebP files. The first photo is the cover.', warranty: 'Warranty', negotiable: 'Negotiable price', urgent: 'Urgent listing', status: 'Listing status', inspection: 'What did you check?', active: 'Active', reserved: 'Reserved', sold: 'Sold', draft: 'Draft', deviceState: 'Detailed condition', batteryHealth: 'Battery health %', displayState: 'Display condition', bodyState: 'Body condition', completeness: 'Included items', defects: 'Defects', grade: 'Condition grade', serialChecked: 'Serial number checked',
  },
};

export const accountWords = words;

const orderGiftLabels = {
  pl: { care_kit: 'Zestaw do czyszczenia', eco_pack: 'Opakowanie ochronne', usb_c_cable: 'Kabel USB‑C', device_inspection: 'Bezpłatna kontrola urządzenia' },
  uk: { care_kit: 'Набір для чищення', eco_pack: 'Захисне пакування', usb_c_cable: 'Кабель USB‑C', device_inspection: 'Безкоштовна перевірка пристрою' },
  en: { care_kit: 'Care kit', eco_pack: 'Protective packaging', usb_c_cable: 'USB‑C cable', device_inspection: 'Free device inspection' },
};

const paymentStatusLabels = {
  demo: { pl: 'Zamówienie testowe', uk: 'Тестове замовлення', en: 'Test order' },
  awaiting_payment: { pl: 'Oczekuje na płatność', uk: 'Очікує на оплату', en: 'Awaiting payment' },
  awaiting_transfer: { pl: 'Oczekuje na przelew', uk: 'Очікує на переказ', en: 'Awaiting transfer' },
  due_on_delivery: { pl: 'Płatność przy odbiorze', uk: 'Оплата при отриманні', en: 'Payment on collection' },
  paid: { pl: 'Opłacone', uk: 'Оплачено', en: 'Paid' },
};



export function ListingForm({ initial, initialCondition, onClose, onSaved, region, language, c, page = false }) {
  const { user } = useStore();
  const canSellNew = canListNew(user);
  const sellerCopy = newSellerCopy[language] || newSellerCopy.pl;
  const supply = supplyCopy[language] || supplyCopy.pl;
  const sc = specCopy[language] || specCopy.pl;
  const ac = aiSpecCopy[language] || aiSpecCopy.pl;
  const fc = listingFormCopy[language] || listingFormCopy.pl;
  const specInputPrefix = useId();
  const [form, setForm] = useState(
    initial
      ? { ...blankListing, ...initial, specs: initial.specs || {}, images: initial.images || [], inspection: { ...blankListing.inspection, ...(initial.inspection || {}) }, deviceDetails: { ...blankListing.deviceDetails, ...(initial.deviceDetails || {}) } }
      : { ...blankListing, condition: initialListingCondition(user, initialCondition) }
  );
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [photosBusy, setPhotosBusy] = useState(false);
  const [photoNotice, setPhotoNotice] = useState('');
  const photosGate = useRef(false);
  const pc = photoCopy[language] || photoCopy.pl;
  const [specsBusy, setSpecsBusy] = useState(false);
  const [specMatches, setSpecMatches] = useState([]);
  const [selectedSpecKey, setSelectedSpecKey] = useState('');
  const [specNotice, setSpecNotice] = useState('');
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupMode, setLookupMode] = useState('sources');
  const [specMetadata, setSpecMetadata] = useState(null);
  const [replaceSpecs, setReplaceSpecs] = useState(false);
  const replaceSpecsRef = useRef(false);
  const manualSpecKeys = useRef(new Set(initial ? Object.keys(initial.specs || {}) : []));
  const lastLookup = useRef('');
  const lookupSequence = useRef(0);
  const change = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const changeSpec = (field, value) => {
    manualSpecKeys.current.add(field);
    setForm((current) => {
      const specs = { ...current.specs };
      if (value) specs[field] = value;
      else delete specs[field];
      return { ...current, specs };
    });
  };
  const addPhotoFiles = async (selectedFiles) => {
    if (photosGate.current) return;
    const selected = [...selectedFiles];
    const remaining = 8 - form.images.length;
    if (!selected.length) return;
    if (remaining <= 0) { setPhotoNotice(pc.limit); return; }
    photosGate.current = true; setPhotosBusy(true); setPhotoNotice(pc.busy);
    const files = selected.slice(0, remaining);
    const encoded = [];
    const problems = new Set();
    if (selected.length > files.length) problems.add(pc.limit);
    try {
      for (let index = 0; index < files.length; index += 1) {
        setPhotoNotice(`${pc.busy} ${index + 1}/${files.length}`);
        try { encoded.push(await preparePhoto(files[index])); }
        catch (error) { problems.add(pc[error.message] || pc.decode); }
      }
      setForm((current) => ({ ...current, images: [...current.images, ...encoded].slice(0, 8) }));
      const skipped = selected.length - encoded.length;
      setPhotoNotice(`${pc.added}: ${encoded.length}.${skipped ? ` ${pc.skipped}: ${skipped}.` : ''} ${[...problems].join(' ')}`);
    } finally { photosGate.current = false; setPhotosBusy(false); }
  };
  const addPhotos = async (event) => {
    const input = event.target;
    await addPhotoFiles(input.files);
    input.value = '';
  };
  const specKey = (match) => String(match.icecatId || `${match.source}:${match.title}`);
  const applySpecMatch = useCallback((match, query, preserveManual = false) => {
    const hasFacts = Object.values(match.specs || {}).some(Boolean);
    setSelectedSpecKey(hasFacts ? specKey(match) : '');
    setSpecMetadata(hasFacts ? match : null);
    if (hasFacts && replaceSpecsRef.current && !match.ai && !preserveManual) manualSpecKeys.current.clear();
    setForm((current) => ({
      ...current,
      brand: match.brand || current.brand,
      model: match.model || current.model,
      category: listingCategories.includes(match.category) ? match.category : current.category,
      specs: specsAfterLookup(current.specs || {}, match, query, [...manualSpecKeys.current]),
      deviceDetails: hasFacts ? {
        ...current.deviceDetails,
        specSource: match.source === 'Open Icecat' ? 'icecat' : match.source?.toLowerCase() || '',
        specSourceId: match.source === 'Open Icecat' ? String(match.icecatId || '') : '',
      } : current.deviceDetails,
    }));
  }, []);
  useEffect(() => {
    const query = (lookupQuery || form.title).trim();
    const productCode = form.category === 'Laptopy' ? (form.deviceDetails.productCode || '').trim() : '';
    const lookupKey = lookupRequestKey(`${query}:${productCode}`, lookupAttempt, lookupMode);
    if (!lookupKey || lookupKey === lastLookup.current) return undefined;
    const timer = window.setTimeout(async () => {
      const requestId = lookupSequence.current + 1;
      lookupSequence.current = requestId;
      lastLookup.current = lookupKey;
      setSpecsBusy(true);
      setSpecNotice('');
      setSpecMatches([]);
      try {
        const data = lookupMode === 'ai'
          ? await api('/device-specs/ai', { method: 'POST', body: JSON.stringify({ query, category: form.category, productCode }) })
          : await api(`/device-specs?q=${encodeURIComponent(query)}&category=${encodeURIComponent(form.category)}&language=${encodeURIComponent(language)}&productCode=${encodeURIComponent(productCode)}`);
        if (requestId !== lookupSequence.current) return;
        const matches = data.results || [];
        if (!matches.length) {
          setSpecMatches([]);
          setSelectedSpecKey('');
          setSpecNotice(data.ai?.status === 'unrecognized' ? ac.unrecognized : data.ai && data.ai.status !== 'ready' ? ac.unavailable : fc.tryAi);
          return;
        }
        setSpecMatches(matches);
        const requestedStorage = query.match(/\b(32|64|128|256|512|1024)\s*(?:GB|ГБ|TB|ТБ)\b/i)?.[1];
        const { match, autoApply, identityOnly } = selectSpecLookupResult(matches, { ai: lookupMode === 'ai', requestedStorage });
        if (identityOnly) {
          applySpecMatch(match, query, true);
          setSpecNotice(match.productCode && !match.configurationMatched ? fc.codeUnconfirmed : match.ai?.status === 'extraction_unavailable' ? ac.extractionUnavailable : fc.noFacts);
        } else if (!autoApply) {
          setSelectedSpecKey('');
          setSpecNotice(lookupMode === 'ai' ? (data.ai?.status === 'ready' ? ac.choose : ac.unavailable) : c.chooseModel);
        } else {
          applySpecMatch(match, query, lookupMode === 'ai');
          setSpecNotice(match.configurationSource === 'retailer' ? fc.retailerApplied : lookupMode === 'ai' ? ac.applied : c.specsApplied);
        }
      } catch (error) {
        if (requestId !== lookupSequence.current) return;
        setSpecNotice(error.code === 'AI_SPEC_RATE_LIMIT' ? ac.limit : error.message);
      } finally {
        if (requestId === lookupSequence.current) setSpecsBusy(false);
      }
    }, 650);
    return () => {
      window.clearTimeout(timer);
      lookupSequence.current += 1;
    };
  }, [applySpecMatch, c.chooseModel, c.noSpecs, c.specsApplied, form.category, form.title, form.deviceDetails.productCode, initial, language, lookupAttempt, lookupQuery, lookupMode, ac, fc.noFacts, fc.tryAi, fc.codeUnconfirmed, fc.retailerApplied]);
  const submit = async (event) => {
    event.preventDefault();
    if (busy || photosBusy || photosGate.current) return;
    setSaveError('');
    setBusy(true);
    const payload = {
      ...form,
      price: Number(form.price),
      stock: Number(form.stock),
      images: form.images || [],
      region: initial?.region || region,
    };
    delete payload.id;
    delete payload.currency;
    delete payload.createdAt;
    delete payload.updatedAt;
    delete payload.priceCents;
    delete payload.createdBy;
    try {
      const saved = await api(initial ? `/products/${initial.id}` : '/products', {
        method: initial ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      onSaved(saved);
      if (!page) onClose();
    } catch (error) {
      setSaveError(error.code === 'INVENTORY_CODE_CONFLICT'
        ? (language === 'uk' ? 'Цей SKU і партія вже є у твоєму списку. Зміни залишок наявної позиції або вкажи іншу партію.' : language === 'pl' ? 'Ten SKU i partia już istnieją na Twojej liście. Zmień stan istniejącej pozycji lub podaj inną partię.' : 'This SKU and batch already exist in your listings. Update the existing stock or use a different batch.')
        : error.message);
    } finally {
      setBusy(false);
    }
  };
  const allSpecKeys = listingSpecs[form.category] || [];
  const preferredKeys = ['color','storage','ram','processor','screen','battery','mainCamera','os','gpu','platform','audioType'];
  const primarySpecKeys = allSpecKeys.filter(key => preferredKeys.includes(key));
  if (primarySpecKeys.length < 4) primarySpecKeys.push(...allSpecKeys.filter(key => !primarySpecKeys.includes(key)).slice(0, 6-primarySpecKeys.length));
  const extraSpecKeys = allSpecKeys.filter(key => !primarySpecKeys.includes(key));
  const filledSpecCount = allSpecKeys.filter(key => form.specs?.[key]).length;
  const renderSpecField = key => <label key={key}>{listingSpecLabels[key][language] || listingSpecLabels[key].pl}<input maxLength={80} list={specMetadata?.choices?.[key]?.length ? specInputPrefix+key : undefined} placeholder={specMetadata?.choices?.[key]?.length ? sc.choose : ''} value={form.specs?.[key] || ''} onChange={event=>changeSpec(key,event.target.value)} />{specMetadata?.choices?.[key]?.length > 0 && <><datalist id={specInputPrefix+key}>{specMetadata.choices[key].map(option=><option value={option} key={option}/>)}</datalist><div className="spec-choice-buttons" aria-label={sc.choices}>{specMetadata.choices[key].map(option=><button type="button" key={option} className={form.specs?.[key]===option?'is-active':''} onClick={()=>changeSpec(key,option)}>{option}</button>)}</div></>}</label>;
  const formContent = (
<form className={`listing-modal listing-composer${page ? ' listing-page-form' : ''}`} onSubmit={submit}>
{!page && <div className="modal-title"><h2>{initial ? c.edit : c.add}</h2><button type="button" onClick={onClose} aria-label={c.cancel}>×</button></div>}
<div className="form-grid-react">
<section className="span-2 listing-form-section"><header className="listing-form-heading"><span>1</span><div><h2>{fc.device}</h2><p>{fc.deviceHint}</p></div></header><div className="form-grid-react"><div className="span-2 device-lookup-row">          <label className="listing-title-field">
            {c.title}
            <input
              required
              minLength="3"
              value={form.title}
              onChange={(event) => {
                setSpecMatches([]);
                setSelectedSpecKey('');
                setSpecNotice('');
                lastLookup.current = '';
                setLookupQuery('');
                setLookupAttempt(0);
                setSpecsBusy(false);
                setLookupMode('sources');
                setSpecMetadata(null);
                change('title', event.target.value);
              }}
              placeholder={language === 'pl' ? 'np. Apple iPhone 15 Pro 256 GB' : language === 'uk' ? 'наприклад Apple iPhone 15 Pro 256 GB' : 'e.g. Apple iPhone 15 Pro 256 GB'}
            />
          </label>
<button className="primary-button" type="button" disabled={specsBusy || form.title.trim().length < 3} onClick={() => { setLookupMode('ai'); setLookupQuery(form.title.trim()); setLookupAttempt(n => n + 1); }}>{specsBusy && lookupMode === 'ai' ? '…' : ac.button}</button></div>
<p className="span-2 lookup-feedback" role="status">{specsBusy ? (lookupMode === 'ai' ? ac.working : c.searchingSpecs) : specNotice}</p>
{specMetadata && <div className="span-2 device-model-summary"><span aria-hidden="true">✓</span><strong>{specMetadata.brand} {specMetadata.model}</strong><small>{filledSpecCount} / {allSpecKeys.length} {fc.filled}</small></div>}
{specMatches.length > 0 && (specMatches.length > 1 || (!selectedSpecKey && specMatches.some(match => Object.values(match.specs || {}).some(Boolean)))) && <div className="span-2 spec-lookup-results" aria-label={c.chooseModel}>{specMatches.slice(0,4).map(match => <button className={`spec-match-card${selectedSpecKey === specKey(match) ? ' is-selected' : ''}`} type="button" key={specKey(match)} onClick={() => { applySpecMatch(match, form.title, lookupMode === 'ai'); setSpecNotice(Object.values(match.specs || {}).some(Boolean) ? (match.configurationSource === 'retailer' ? fc.retailerApplied : match.ai ? ac.applied : c.specsApplied) : fc.noFacts); }}><span>{selectedSpecKey === specKey(match) ? '✓' : '→'}</span><div><b>{match.title}</b><small>{Object.values(match.specs || {}).filter(Boolean).length} {fc.specs.toLowerCase()}</small></div></button>)}</div>}
          <label className="auto-resolved-field">
            {c.brand}
            <input
              required
              value={form.brand}
              onChange={(event) => change('brand', event.target.value)}
            />
          </label>
<label>{fc.model}<input required value={form.model} onChange={event => change('model',event.target.value)} /></label>          <label>
            {c.category}
            <select
              required
              value={form.category}
              onChange={(event) => {
                setSpecMatches([]);
                setSelectedSpecKey('');
                setSpecNotice('');
                setSpecMetadata(null);
                lastLookup.current = '';
                manualSpecKeys.current.clear();
                setLookupMode('sources');
                setLookupQuery('');
                setLookupAttempt(0);
                setSpecsBusy(false);
                setForm((current) => ({ ...current, category: event.target.value, specs: {}, deviceDetails: { ...current.deviceDetails, specSource: '', specSourceId: '' } }));
              }}
            >
              {listingCategories.map((category) => (
                <option key={category} value={category}>{categoryLabel(category, language)}</option>
              ))}
            </select>
          </label>
{form.category === 'Laptopy' && <label className="span-2">{fc.productCode}<input maxLength={50} value={form.deviceDetails.productCode || ''} placeholder="21JK00Q8TH" onChange={event => { lookupSequence.current += 1; lastLookup.current = ''; setLookupAttempt(0); setLookupQuery(''); setSpecsBusy(false); setSpecMatches([]); setSpecNotice(''); setSpecMetadata(null); setForm(current => ({...current,deviceDetails:{...current.deviceDetails,productCode:event.target.value}})); }} /><small>{fc.productCodeHint}</small></label>}
<details className="span-2 listing-options"><summary>{fc.otherLookup}</summary><div className="lookup-alternatives"><button className="quiet-button" type="button" disabled={specsBusy} onClick={() => { setLookupMode('sources'); setLookupQuery([form.brand,form.model].filter(Boolean).join(' ') || form.title); setLookupAttempt(n => n+1); }}>{c.autoSpecs}</button><label className="check-filter"><input type="checkbox" checked={replaceSpecs} onChange={event => { replaceSpecsRef.current=event.target.checked;setReplaceSpecs(event.target.checked); }} /><span>{sc.replace}</span></label></div></details></div></section>
<section className="span-2 listing-form-section"><header className="listing-form-heading"><span>2</span><div><h2>{fc.sale}</h2><p>{fc.saleHint}</p></div></header><div className="form-grid-react">          <label>
            {c.price}
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={form.price}
              onChange={(event) => change('price', event.target.value)}
            />
          </label>
          <label>
            {c.quantity}
            <input
              required
              type="number"
              min="0"
              value={form.stock}
              onChange={(event) => change('stock', event.target.value)}
            />
          </label>
          <label>
            {c.condition}
            <select
              value={form.condition}
              onChange={(event) => change('condition', event.target.value)}
            >
              <option value="used">{c.used}</option>
              <option value="new" disabled={!canSellNew}>{c.new}</option>
            </select>
            {!canSellNew && <small>{sellerCopy.hint}</small>}
          </label>
          <label>
            {c.location}
            <input
              required
              value={form.location}
              onChange={(event) => change('location', event.target.value)}
            />
          </label>
<details className="span-2 listing-options"><summary>{fc.more}</summary><div className="form-grid-react">          <label>{c.warranty}<select value={form.warranty} onChange={(event) => change('warranty', event.target.value)}><option value="none">{supply.warrantyNone}</option><option value="seller">{supply.warrantySeller}</option><option value="manufacturer">{supply.warrantyManufacturer}</option></select></label>
          <label>{c.status}<select value={form.status} onChange={(event) => change('status', event.target.value)}>{['active','reserved','sold','draft'].map((value) => <option key={value} value={value}>{c[value]}</option>)}</select></label>
          <label className="check-filter"><input type="checkbox" checked={form.negotiable} onChange={(event) => change('negotiable', event.target.checked)} /><span>{c.negotiable}</span></label>
          <label className="check-filter"><input type="checkbox" checked={form.urgent} onChange={(event) => change('urgent', event.target.checked)} /><span>{c.urgent}</span></label>
</div></details>          {form.condition === 'used' && <UsedConditionFields value={form.deviceDetails} inspection={form.inspection} onChange={(value) => change('deviceDetails', value)} onInspectionChange={(value) => change('inspection', value)} language={language}/>}

</div></section>
<section className="span-2 listing-form-section"><header className="listing-form-heading"><span>3</span><div><h2>{fc.media}</h2><p>{fc.mediaHint}</p></div></header><div className="form-grid-react">          <div className="span-2 listing-photo-field"><span className="listing-field-label">{c.photos}</span>
            <label className="photo-dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addPhotoFiles(event.dataTransfer.files); }}>
              <input type="file" aria-label={c.photos} accept="image/png,image/jpeg,image/webp" multiple disabled={photosBusy} onChange={addPhotos}/><i>＋</i><b>{photosBusy ? pc.busy : language === 'pl' ? 'Dodaj zdjęcia urządzenia' : language === 'uk' ? 'Додайте фотографії пристрою' : 'Add device photos'}</b><small>{pc.hint}</small>
            </label>
            <p className="photo-status" role="status">{photoNotice}</p>
            {form.images.length > 0 && <div className="listing-photo-grid">{form.images.map((image, index) => <figure key={`${image.slice(0, 30)}-${index}`}><img src={imageUrl(image)} alt={`${language === 'uk' ? 'Фото' : language === 'en' ? 'Photo' : 'Zdjęcie'} ${index + 1}`}/>
              <button type="button" disabled={photosBusy} aria-label={`${pc.remove} ${index + 1}`} onClick={() => change('images', form.images.filter((_, itemIndex) => itemIndex !== index))}>×</button>
              {index === 0 ? <span>{pc.cover}</span> : <button type="button" className="make-cover" disabled={photosBusy} onClick={() => change('images', [image, ...form.images.filter((_, itemIndex) => itemIndex !== index)])}>{pc.makeCover}</button>}
            </figure>)}</div>}
          </div>
          <label className="span-2">
            {c.description}
            <textarea
              rows="5"
              value={form.description}
              onChange={(event) => change('description', event.target.value)}
            />
          </label>
</div></section>
{allSpecKeys.length > 0 && <section className="span-2 listing-form-section"><header className="listing-form-heading"><span>4</span><div><h2>{fc.specs}</h2><p>{fc.specsHint}</p></div></header><div className="form-grid-react"><div className="span-2 listing-spec-count">{filledSpecCount} / {allSpecKeys.length} {fc.filled}</div>{primarySpecKeys.map(renderSpecField)}{extraSpecKeys.length > 0 && <details className="span-2 listing-options spec-extra"><summary>{fc.moreSpecs} ({extraSpecKeys.length})</summary><div className="form-grid-react">{extraSpecKeys.map(renderSpecField)}</div></details>}{specMetadata && <details className="span-2 listing-options spec-reference"><summary>{fc.sources}</summary><p>{sc.hint}</p><div className="spec-sources">{(specMetadata.sources || (specMetadata.sourceUrl ? [{title:specMetadata.source,url:specMetadata.sourceUrl}] : [])).filter(source => /^https?:\/\//.test(source.url || '')).map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>)}</div>{specMetadata.ai?.fields?.length > 0 && <dl>{specMetadata.ai.fields.map(key => <div key={key}><dt>{listingSpecLabels[key]?.[language] || key}</dt><dd>{specMetadata.specs[key]} — <q>{specMetadata.ai.evidence[key]?.quote}</q></dd></div>)}</dl>}</details>}</div></section>}
{form.condition === 'new' && <section className="span-2 listing-form-section"><header className="listing-form-heading"><span>5</span><div><h2>{fc.supply}</h2><p>{fc.supplyHint}</p></div></header><div className="form-grid-react"><SupplyFields value={form.supplyDetails} onChange={value=>change('supplyDetails',value)} language={language}/></div></section>}
<SaleTermsFields value={form.supplyDetails} onChange={value => change('supplyDetails', value)} language={language}/>
</div>
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        <div className="modal-actions">
          <button className="quiet-button" type="button" onClick={onClose}>
            {c.cancel}
          </button>
          <button className="primary-button" disabled={busy || photosBusy} type="submit">
            {busy ? '…' : c.save}
          </button>
        </div>
      </form>
  );
  if (page) return <div className="sell-page shell"><div className="sell-page-intro"><h1>{c.add}</h1><p>{fc.intro}</p></div>{formContent}</div>;
  return createPortal(<div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="listing-modal-frame">{formContent}</div></div>, document.body);
}

function Messages({ conversations, c, user, formatPrice, preferred, language, onSelect, onConversationUpdate }) {
  const active = conversations.find((item) => item.id === preferred) || conversations[0];
  const locale = languages[language].locale;
  const time = (value) => value ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '';
  if (!conversations.length)
    return (
      <div className="account-empty">
        <span>↔</span>
        <p>{c.emptyChats}</p>
      </div>
    );
  return (
    <div className="messages-layout">
      <aside className="conversation-list">
        {conversations.map((conversation) => (
          <button
            className={active.id === conversation.id ? 'is-active' : ''}
            type="button"
            key={conversation.id}
            aria-pressed={active.id === conversation.id}
            onClick={() => onSelect(conversation.id)}
          >
            <span className="conversation-avatar">{(conversation.buyerId === user.id ? conversation.sellerAvatar : conversation.buyerAvatar) ? <img src={conversation.buyerId === user.id ? conversation.sellerAvatar : conversation.buyerAvatar} alt="" /> : (conversation.buyerId === user.id ? conversation.sellerName : conversation.buyerName)?.[0]?.toUpperCase()}</span>
            <span className="conversation-preview"><span><b>{conversation.buyerId === user.id ? conversation.sellerName : conversation.buyerName}</b><time>{time(conversation.lastMessageAt || conversation.updatedAt)}</time></span><small>{conversation.productTitle}</small><em>{conversation.lastMessage || c.newChat}</em></span>
            {conversation.unreadCount > 0 && <i className="conversation-unread">{conversation.unreadCount}</i>}
          </button>
        ))}
      </aside>
      <MessageThread
        key={active.id}
        activeConversation={active}
        c={c}
        user={user}
        formatPrice={formatPrice}
        language={language}
        time={time}
        onConversationUpdate={onConversationUpdate}
      />
    </div>
  );
}

function MessageThread({ activeConversation, c, user, formatPrice, language, time, onConversationUpdate }) {
  const [thread, setThread] = useState(null);
  const [message, setMessage] = useState('');
  const [amount, setAmount] = useState('');
  const [offerOpen, setOfferOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState(false);
  const chatScroll = useRef(null);
  const stickToBottom = useRef(true);
  const threadRequest = useRef(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const activeId = activeConversation.id;
  const otherName = activeConversation.buyerId === user.id ? activeConversation.sellerName : activeConversation.buyerName;
  const otherAvatar = activeConversation.buyerId === user.id ? activeConversation.sellerAvatar : activeConversation.buyerAvatar;
  const currency = activeConversation.productCurrency;
  const currencySymbol = currency ? new Intl.NumberFormat(languages[language].locale, { style: 'currency', currency })
    .formatToParts(0).find((part) => part.type === 'currency')?.value : '';
  const details = accountCopy[language] || accountCopy.pl;
  const ui = {
    online: language === 'uk' ? 'Активний діалог' : language === 'en' ? 'Active conversation' : 'Aktywna rozmowa',
    empty: language === 'uk' ? 'Напишіть перше повідомлення про цей товар.' : language === 'en' ? 'Send the first message about this listing.' : 'Napisz pierwszą wiadomość o tym ogłoszeniu.',
    offer: language === 'uk' ? 'Запропонувати ціну' : language === 'en' ? 'Make a price offer' : 'Zaproponuj cenę',
    cancelOffer: language === 'uk' ? 'Скасувати' : language === 'en' ? 'Cancel' : 'Anuluj',
    openProduct: language === 'uk' ? 'Відкрити товар' : language === 'en' ? 'Open listing' : 'Otwórz ogłoszenie',
    failed: language === 'uk' ? 'Не вдалося виконати дію. Перевір з’єднання й спробуй знову.' : language === 'en' ? 'Could not complete the action. Check your connection and try again.' : 'Nie udało się wykonać działania. Sprawdź połączenie i spróbuj ponownie.',
    statuses: {
      pending: language === 'uk' ? 'Очікує відповіді' : language === 'en' ? 'Awaiting response' : 'Oczekuje na odpowiedź',
      accepted: language === 'uk' ? 'Прийнято' : language === 'en' ? 'Accepted' : 'Zaakceptowana',
      rejected: language === 'uk' ? 'Відхилено' : language === 'en' ? 'Rejected' : 'Odrzucona',
      expired: language === 'uk' ? 'Термін минув' : language === 'en' ? 'Expired' : 'Wygasła',
      countered: language === 'uk' ? 'Замінено новою' : language === 'en' ? 'Countered' : 'Zmieniona kontrofertą',
    },
  };
  const refreshThread = useCallback(async () => {
    threadRequest.current?.abort();
    const controller = new AbortController();
    threadRequest.current = controller;
    try {
      const current = await api(`/chats/${activeId}/messages`, { signal: controller.signal });
      if (controller.signal.aborted) return false;
      setThread(current);
      setLoadError(false);
      return true;
    } catch {
      if (!controller.signal.aborted) setLoadError(true);
      return false;
    }
  }, [activeId]);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    queueMicrotask(() => {
      if (active) refreshThread().then((loaded) => { if (active && loaded) onConversationUpdate(); });
    });
    const timer = window.setInterval(() => { if (!inFlight.current) refreshThread(); }, 15000);
    return () => {
      active = false;
      mounted.current = false;
      threadRequest.current?.abort();
      window.clearInterval(timer);
    };
  }, [refreshThread, onConversationUpdate]);

  useEffect(() => {
    const node = chatScroll.current;
    if (node && stickToBottom.current) node.scrollTop = node.scrollHeight;
  }, [thread]);

  const changeThread = async (path, options, onSaved) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setActionError(false);
    try {
      await api(`/chats/${activeId}${path}`, options);
      if (!mounted.current) return;
      onSaved?.();
      await refreshThread();
      if (mounted.current) onConversationUpdate();
    } catch {
      if (mounted.current) setActionError(true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const send = (event) => {
    event.preventDefault();
    const body = message.trim();
    if (!body) return;
    changeThread('/messages', { method: 'POST', body: JSON.stringify({ body }) }, () => {
      setMessage('');
      stickToBottom.current = true;
    });
  };
  const offer = (event) => {
    event.preventDefault();
    if (!amount || !currencySymbol) return;
    changeThread('/offers', { method: 'POST', body: JSON.stringify({ amount: Number(amount) }) }, () => {
      setAmount('');
      setOfferOpen(false);
      stickToBottom.current = true;
    });
  };
  const respond = (offerId, action) =>
    changeThread(`/offers/${offerId}`, { method: 'PATCH', body: JSON.stringify({ action }) });
  const removeMessage = (messageId) =>
    changeThread(`/messages/${messageId}`, { method: 'DELETE' });

  return (
    <section className="chat-thread" aria-busy={busy}>
      <header className="chat-person-header">
        <span className="conversation-avatar conversation-avatar--large">{otherAvatar ? <img src={otherAvatar} alt="" /> : otherName?.[0]?.toUpperCase()}</span>
        <div><h3>{otherName || '…'}</h3><small><i />{ui.online}</small></div>
        {activeConversation?.productId && <Link to={`/product/${activeConversation.productId}`} title={ui.openProduct}><span>{activeConversation.productTitle}</span><strong>{activeConversation.productPrice ? formatPrice(activeConversation.productPrice, activeConversation.productCurrency) : '↗'}</strong></Link>}
      </header>
      <div className="chat-scroll" ref={chatScroll} onScroll={(event) => {
        const node = event.currentTarget;
        stickToBottom.current = node.scrollHeight - node.clientHeight - node.scrollTop < 50;
      }}>
        {(loadError || actionError) && <div className="chat-error" role="alert">
          <p>{actionError ? ui.failed : details.error}</p>
          {loadError && <button className="quiet-button" type="button" onClick={refreshThread}>{details.retry}</button>}
        </div>}
        {!thread && !loadError && <div className="chat-loading" role="status" aria-label={details.loading}><i /><i /><i /></div>}
        {thread && !thread.messages?.length && !thread.offers?.length && <div className="chat-empty-state"><span>✦</span><p>{ui.empty}</p></div>}
        {[...(thread?.messages || []).map((item) => ({ ...item, timelineType: 'message' })), ...(thread?.offers || []).map((item) => ({ ...item, timelineType: 'offer' }))].sort((a, b) => a.createdAt - b.createdAt).map((item) => item.timelineType === 'message' ? (
          <div className={`chat-bubble ${item.senderId === user.id ? 'is-mine' : ''}`} key={`message-${item.id}`}><p>{item.body}</p><span>{time(item.createdAt)}{item.senderId === user.id ? ` · ${item.readAt ? '✓✓' : '✓'}` : ''}</span>{item.senderId === user.id && <button className="message-delete" type="button" title={c.deleteMessage} disabled={busy} onClick={() => removeMessage(item.id)}>⌫</button>}</div>
        ) : (
          <div className={`offer-card ${item.createdBy === user.id ? 'is-mine' : ''} is-${item.status}`} key={`offer-${item.id}`}><span>{c.proposal}<small>{ui.statuses[item.status] || item.status}</small></span><strong>{formatPrice(item.amount, item.currency)}</strong><time>{time(item.createdAt)}</time>{item.recipientId === user.id && item.status === 'pending' && <div><button type="button" disabled={busy} onClick={() => respond(item.id, 'accept')}>{c.accept}</button><button type="button" disabled={busy} onClick={() => respond(item.id, 'reject')}>{c.reject}</button></div>}</div>
        ))}
      </div>
      {offerOpen && <form className="offer-form" onSubmit={offer}><span>{currencySymbol}</span><input type="number" min="1" step="0.01" disabled={busy} aria-label={c.price} placeholder={c.price} value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus /><button type="button" onClick={() => setOfferOpen(false)}>{ui.cancelOffer}</button><button type="submit" disabled={busy || !amount}>{c.offer}</button></form>}
      <form className="message-form" onSubmit={send}>
        <button className="message-tool" type="button" onClick={() => setOfferOpen((value) => !value)} aria-label={ui.offer} title={ui.offer} disabled={busy || !currencySymbol}>{currencySymbol || "—"}</button>
        <textarea rows="1" maxLength={1000} disabled={busy} aria-label={c.messagePlaceholder} placeholder={c.messagePlaceholder} value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
        <button className="message-emoji" type="button" disabled={busy} onClick={() => setMessage((value) => `${value}🙂`)} aria-label={language === 'pl' ? 'Wstaw emoji' : language === 'uk' ? 'Додати емодзі' : 'Insert emoji'}>☺</button>
        <button className="message-send" type="submit" disabled={busy || !message.trim()} aria-label={c.send}>↑</button>
      </form>
    </section>
  );
}

export default function Account() {
  const { user, language, region, formatPrice, signOut, updateProfile, flash, t } = useStore();
  const c = words[language] || words.pl;
  const details = accountCopy[language] || accountCopy.pl;
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get('tab');
  const [listings, setListings] = useState([]);
  const [history, refreshHistory] = useDemoOrders(user);
  const [orders, setOrders] = useState([]);
  const [receiptBusy,setReceiptBusy]=useState('');
  const [conversations, setConversations] = useState([]);
  const [editing, setEditing] = useState(undefined);
  const activeEditing = editing !== undefined ? editing : listings.find((item) => item.id === params.get('edit'));
  const [staffRevision, setStaffRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const avatarInput = useRef(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarGate = useRef(false);
  const uploadAvatar = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file || avatarGate.current) return;
    avatarGate.current = true; setAvatarBusy(true);
    try {
      const avatar = await preparePhoto(file, { maxSide: 384, maxLength: 180_000 });
      const result = await api('/auth/me', { method: 'PATCH', body: JSON.stringify({ avatar }) });
      updateProfile(result.user); flash(c.avatarSaved);
    } catch (error) { flash((photoCopy[language] || photoCopy.pl)[error.message] || error.message); }
    finally { avatarGate.current = false; setAvatarBusy(false); input.value = ''; }
  };
  const refresh = useCallback(() => {
    if (!user) return;
    Promise.all([api('/products/mine'), api('/orders?scope=mine'), api('/chats')]).then(
      ([mine, orderList, chatList]) => {
        setListings(mine);
        setOrders(orderList);
        setConversations(chatList);
        setLoadError('');
        setLoading(false);
      }
    ).catch((error) => { setLoadError(error.message); setLoading(false); });
  }, [user]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  const refreshConversations = useCallback(() => api('/chats').then(setConversations).catch(() => {}), []);
  const confirmReceipt = async (orderId, sellerId) => {
    if (receiptBusy) return;
    setReceiptBusy(`${orderId}:${sellerId}`);
    try {
      const received = await api(`/orders/${orderId}/receipt/${sellerId}`, { method: 'PATCH' });
      setOrders((current) => current.map((order) => order.id === received.id ? received : order));
    } catch (error) {
      flash(error.message);
    } finally {
      setReceiptBusy('');
    }
  };
  const remove = async (id) => {
    if (!window.confirm(c.deleteConfirm)) return;
    await api(`/products/${id}`, { method: 'DELETE' });
    setListings((items) => items.filter((item) => item.id !== id));
  };
  const nav = [
    ['overview', c.overview],
    ['listings', c.listings],
    ['orders', salesCopy[language].purchases],
    ['sales', salesCopy[language].title],
    ['messages', c.messages],
    ['saved', c.saved],
    ['profile', details.profile],
    ['security', details.security],
    ['access', accessLabel(language)],
    ...(['admin', 'moderator'].includes(user.role) ? [['moderation', c.moderation]] : []),
  ];
  const tab = nav.some(([id]) => id === requestedTab) ? requestedTab : requestedTab === 'moderation' ? 'access' : 'overview';
  return (
    <div className="account-page account-workspace shell">
      <header className="account-hero">
        <div className="account-identity">
          <button
            className="profile-avatar"
            type="button"
            onClick={() => avatarInput.current?.click()}
            title={avatarBusy ? (photoCopy[language] || photoCopy.pl).busy : c.avatar}
            disabled={avatarBusy}
            aria-busy={avatarBusy}
          >
            {user.avatar ? (
              <img src={user.avatar} alt="" />
            ) : (
              <span>{user.username[0].toUpperCase()}</span>
            )}
            <i>＋</i>
          </button>
          <input
            ref={avatarInput}
            className="visually-hidden"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={uploadAvatar}
          />
          <div>
            <h1>
              {c.hello}, {user.displayName || user.username}
            </h1>
            <p>{c.accountText}</p>
            <span className="role-badge">{details.role[user.role] || details.role.user} · @{user.username}</span>
          </div>
        </div>
        <button className="quiet-button" type="button" onClick={async () => { try { await api('/auth/logout', { method: 'POST' }); } catch (error) { flash(error.message); } finally { signOut(); } }}>
          {t('logout')}
        </button>
      </header>
      <nav className="account-tabs">
        {nav.map(([id, label]) => (
          <button
            className={tab === id ? 'is-active' : ''}
            aria-current={tab === id ? 'page' : undefined}
            type="button"
            key={id}
            onClick={() => setParams({ tab: id })}
          >
            {label}
            <span>
              {id === 'listings'
                ? listings.length
                : id === 'orders'
                  ? orders.length + history.length
                  : id === 'messages'
                    ? conversations.length
                    : ''}
            </span>
          </button>
        ))}
      </nav>
      {loadError && <div className="account-load-error" role="alert">{loadError} <button type="button" onClick={refresh}>{details.retry}</button></div>}
      {loading && <p className="account-loading" role="status">{details.loading}</p>}
      {tab === 'overview' && (
        <section className="account-overview">
          <article>
            <span className="metric">{listings.length}</span>
            <h2>{c.sellerZone}</h2>
            <p>{c.sellerInfo}</p>
            <button
              className="text-button"
              type="button"
              onClick={() => setParams({ tab: 'listings' })}
            >
              {c.listings} →
            </button>
            <button className="text-button" type="button" onClick={()=>setParams({tab:'sales'})}>{salesCopy[language].salesLink}</button>
          </article>
          <article>
            <span className="metric">{orders.length + history.length}</span>
            <h2>{salesCopy[language].purchases}</h2>
            <p>{c.orderInfo}</p>
            <button
              className="text-button"
              type="button"
              onClick={() => setParams({ tab: 'orders' })}
            >
              {salesCopy[language].purchases} →
            </button>
          </article>
          <article className="overview-dark">
            <span className="metric">{conversations.length}</span>
            <h2>{c.messages}</h2>
            <p>{c.chatInfo}</p>
            <button
              className="text-button"
              type="button"
              onClick={() => setParams({ tab: 'messages' })}
            >
              {c.messages} →
            </button>
          </article>
        </section>
      )}
      {tab === 'listings' && <SellerInventory region={region} onImported={refresh} listings={listings} user={user} language={language} c={c} formatPrice={formatPrice} onEdit={setEditing} onRemove={remove} loading={loading} />}
      {tab === 'sales' && <SellerSales />}
      {tab === 'orders' && (
        <section className="account-section">
          <div className="section-title">
            <div>
              <h2>{salesCopy[language].purchases}</h2>
            </div>
          </div>
          <DemoOrders orders={history} refreshHistory={refreshHistory} />
          {!orders.length && !history.length ? (
            <div className="account-empty">
              <span>□</span>
              <p>{c.emptyOrders}</p>
            </div>
          ) : (
            <div className="orders-grid">
              {orders.map((order) => (
                <article key={order.id}>
                  <header>
                    <span>#{order.id.slice(0, 8)}</span>
                    <b>{salesCopy[language].status[order.status] || order.status}</b>
                  </header>
                  {order.items.map((item) => (
                    <div className="order-item" key={item.id}>
                      <img src={imageUrl(item.image)} alt="" />
                      <div className="order-item-copy">
                        {item.title}
                        <SaleTerms product={item} language={language} compact snapshot/>
                        <small>
                          {item.qty} × {formatPrice(item.price, item.currency)}
                        </small>
                        {(order.reviewableProductIds?.includes(item.id) || order.reviewedProductIds?.includes(item.id)) && (
                          <PurchaseReview orderId={order.id} productId={item.id} reviewed={order.reviewedProductIds?.includes(item.id)} language={language} />
                        )}
                      </div>
                    </div>
                  ))}
                  {order.checkout?.deliveryOption && <div className="order-fulfillment">
                    <span><small>{language === 'uk' ? 'Доставка' : language === 'en' ? 'Delivery' : 'Dostawa'}</small><b>{localized(deliveryNames, order.checkout.deliveryOption, language)}</b></span>
                    <span><small>{language === 'uk' ? 'Оплата' : language === 'en' ? 'Payment' : 'Płatność'}</small><b>{localized(paymentNames, order.checkout.paymentMethod, language)}</b></span>
                    <em>{localized(paymentStatusLabels, order.checkout.paymentStatus, language)}</em>
                  </div>}
                  {(order.discount > 0 || order.shipping > 0 || order.rewardGift) && <dl className="order-benefits">
                    {order.discount > 0 && <div><dt>{t('discount')}</dt><dd>−{formatPrice(order.discount, order.currency)}</dd></div>}
                    {order.shipping > 0 && <div><dt>{language === 'uk' ? 'Доставка' : language === 'en' ? 'Delivery' : 'Dostawa'}</dt><dd>{order.shippingDiscount > 0 ? <><s>{formatPrice(order.shipping, order.currency)}</s> {formatPrice(Math.max(0, order.shipping - order.shippingDiscount), order.currency)}</> : formatPrice(order.shipping, order.currency)}</dd></div>}
                    {order.rewardGift && <div className="is-gift"><dt>{language === 'uk' ? 'Подарунок' : language === 'en' ? 'Gift' : 'Prezent'}</dt><dd>{orderGiftLabels[language]?.[order.rewardGift] || order.rewardGift}</dd></div>}
                  </dl>}
                  {order.promoCode && <p className="sales-note">{language === 'uk' ? 'Промокод' : language === 'en' ? 'Promo code' : 'Kod rabatowy'}: <b>{order.promoCode}</b>{order.promoReleasedAt && <span> · {language === 'uk' ? 'Використання скасовано разом з усім замовленням. Код можна застосувати знову за початковими умовами, якщо строк дії не минув. Це не повернення коштів.' : language === 'en' ? 'Redemption released after full cancellation. The code can be used again under its original terms if it has not expired. This is not a payment refund.' : 'Użycie cofnięto po anulowaniu całego zamówienia. Kod można wykorzystać ponownie na pierwotnych warunkach, jeśli nie wygasł. To nie jest zwrot płatności.'}</span>}</p>}
                  {order.fulfillments?.map(fulfillment=><div className="buyer-fulfillment" key={fulfillment.sellerId}><div className="buyer-fulfillment-info"><b>{order.items.find(item=>item.sellerId===fulfillment.sellerId)?.seller || 'NaShary'} · {salesCopy[language].status[fulfillment.status]}</b>{order.checkout?.deliveryMethod !== 'pickup' && <ShipmentSummary shipment={fulfillment.shipment} language={language}/>}<FulfillmentHistory history={fulfillment.history} language={language}/></div>{fulfillment.status==='delivered' && <button className="quiet-button" type="button" disabled={!!receiptBusy} onClick={()=>confirmReceipt(order.id,fulfillment.sellerId)}>{salesCopy[language].receipt}</button>}</div>)}
                  <footer>
                    <small>{new Date(order.createdAt).toLocaleDateString(languages[language].locale)}</small>
                    <div><small>{language==='uk'?'Сума під час оформлення':language==='pl'?'Kwota przy zamówieniu':'Total at checkout'}</small><strong>{formatPrice(order.total, order.currency)}</strong></div>
                  </footer>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {tab === 'messages' && (
        <section className="account-section account-section--messages">
          <div className="section-title">
            <div>
              <h2>{c.messages}</h2>
            </div>
          </div>
          <Messages
            conversations={conversations}
            c={c}
            user={user}
            formatPrice={formatPrice}
            preferred={params.get('conversation')}
            language={language}
            onSelect={(conversation) => setParams({ tab: 'messages', conversation })}
            onConversationUpdate={refreshConversations}
          />
        </section>
      )}
      {tab === 'saved' && <section className="account-section"><MarketplaceCenter /></section>}
      {tab === 'profile' && <AccountSettings key="profile" />}
      {tab === 'security' && <AccountSettings key="security" security />}
      {(tab === 'access' || (tab === 'moderation' && !['admin', 'moderator'].includes(user.role))) && <AccountAccess />}
      {tab === 'moderation' && ['admin', 'moderator'].includes(user.role) && <StaffPanel key={staffRevision} onEdit={setEditing} />}
      {activeEditing !== undefined && (
        <ListingForm
          initial={activeEditing}
          region={activeEditing?.region || region}
          language={language}
          c={c}
          onClose={() => { setEditing(undefined); if (params.has('edit')) { const next = new URLSearchParams(params); next.delete('edit'); setParams(next, { replace: true }); } }}
          onSaved={(saved) => {
            setStaffRevision((n) => n + 1);
            setListings((items) =>
              activeEditing
                ? items.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...items]
            );
          }}
        />
      )}
    </div>
  );
}
