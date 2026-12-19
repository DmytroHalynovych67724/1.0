import DemoOrders, { useDemoOrders } from '../components/DemoOrders';
import InPostSandboxPoints from '../components/InPostSandboxPoints';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { safeSessionStorage } from '../browserStorage.mjs';
import { placeDemoOrder } from '../demoOrders.mjs';
import ProductImage from '../components/ProductImage';
import dpdLogo from '../../assets/carriers/dpd.png';
import novaPoshtaLogo from '../../assets/carriers/nova-poshta.png';
import ukrposhtaLogo from '../../assets/carriers/ukrposhta.png';
import parcelLockerIcon from '../../assets/carriers/parcel-locker.png';
import pickupSellerLogo from '../../assets/carriers/pickup-seller.png';
import checkoutContactIcon from '../../assets/carriers/checkout-contact.png';
import checkoutDeliveryIcon from '../../assets/carriers/checkout-delivery.png';
import blikLogo from '../../assets/payments/blik.png';
import googlePayLogo from '../../assets/payments/google-pay.png';
import {
  checkoutErrorMessage,
  deliveryDescriptions,
  deliveryNames,
  fulfillmentFallback,
  localized,
  paymentDescriptions,
  paymentNames,
} from '../checkoutOptions';
import { useStore } from '../store';
import { ownsListing, canSimulatePurchase, ownerCopy } from '../listingPolicy.mjs';
import { supplyCopy } from '../supplyDetails.mjs';

const words = {
  pl: {
    created: 'Zamówienie zostało utworzone.', hint: 'Najlepsza okazja może być dwa kliknięcia stąd.', remove: 'Usuń', contact: 'Dane kontaktowe', receiver: 'Dane odbiorcy', name: 'Imię i nazwisko', phone: 'Telefon', deliveryTitle: 'Dostawa', paymentTitle: 'Płatność', address: 'Ulica i numer', city: 'Miasto', postal: 'Kod pocztowy', country: 'Kraj', point: 'Numer lub adres punktu', pointPlaceholder: 'np. WAW01M albo Oddział 12', shippingPrice: 'Dostawa', free: 'Bezpłatnie', days: 'dni robocze', packages: 'przesyłki', package: 'przesyłka', comment: 'Uwagi do zamówienia', commentPlaceholder: 'np. proszę zadzwonić przed dostawą', check: 'Cena, dostępność i rabat są ponownie sprawdzane na serwerze. Utworzenie zamówienia nie pobiera pieniędzy.', unavailable: 'Wybrany sposób nie jest dostępny dla produktów w koszyku.', pickupMulti: 'Odbiór osobisty jest dostępny tylko dla produktów od jednego sprzedawcy.', secure: 'Śledzenie', trackingSeller: 'U sprzedawcy', onlinePending: 'Płatności online nie są podłączone. Zapłać przy odbiorze.', cashInfo: 'Zapłacisz dopiero przy odbiorze.', deliveryFor: 'Cena za', eta: 'Przewidywany czas', order: 'Złóż zamówienie', paymentPending: 'Oczekuje na płatność', dueOnDelivery: 'Płatność przy odbiorze', serverTariff: 'Koszt orientacyjny; potwierdź wysyłkę ze sprzedawcą.', validation: 'Sprawdź wymagane pole:',
  },
  uk: {
    created: 'Замовлення створено.', hint: 'Найкраща пропозиція може бути лише за два кліки.', remove: 'Видалити', contact: 'Контактні дані', receiver: 'Дані отримувача', name: 'Ім’я та прізвище', phone: 'Телефон', deliveryTitle: 'Доставка', paymentTitle: 'Оплата', address: 'Вулиця та номер будинку', city: 'Місто', postal: 'Поштовий індекс', country: 'Країна', point: 'Номер або адреса пункту', pointPlaceholder: 'наприклад, поштомат 1234 або відділення 12', shippingPrice: 'Доставка', free: 'Безкоштовно', days: 'робочі дні', packages: 'посилки', package: 'посилка', comment: 'Коментар до замовлення', commentPlaceholder: 'наприклад, зателефонуйте перед доставкою', check: 'Ціна, наявність і знижка повторно перевіряються сервером. Створення замовлення не списує коштів.', unavailable: 'Цей спосіб недоступний для товарів у кошику.', pickupMulti: 'Самовивіз доступний лише для товарів одного продавця.', secure: 'Відстеження', trackingSeller: 'У продавця', onlinePending: 'Онлайн-оплата ще не підключена. Доступна оплата при отриманні.', cashInfo: 'Оплата лише під час отримання.', deliveryFor: 'Вартість за', eta: 'Орієнтовний термін', order: 'Оформити замовлення', paymentPending: 'Очікує на оплату', dueOnDelivery: 'Оплата при отриманні', serverTariff: 'Розрахункова вартість; уточни відправлення у продавця.', validation: 'Перевірте обов’язкове поле:',
  },
  en: {
    created: 'Your order has been created.', hint: 'The best deal may be just two clicks away.', remove: 'Remove', contact: 'Contact details', receiver: 'Recipient details', name: 'Full name', phone: 'Phone', deliveryTitle: 'Delivery', paymentTitle: 'Payment', address: 'Street and building number', city: 'City', postal: 'Postal code', country: 'Country', point: 'Point number or address', pointPlaceholder: 'e.g. locker WAW01M or Branch 12', shippingPrice: 'Delivery', free: 'Free', days: 'business days', packages: 'parcels', package: 'parcel', comment: 'Order notes', commentPlaceholder: 'e.g. please call before delivery', check: 'Price, stock and discounts are revalidated by the server. Creating an order does not charge you.', unavailable: 'This option is unavailable for the products in your cart.', pickupMulti: 'Personal collection is available only for products from one seller.', secure: 'Tracking', trackingSeller: 'Ask the seller', onlinePending: 'Online payments are not connected. Pay on receipt.', cashInfo: 'You will pay only when collecting the order.', deliveryFor: 'Price for', eta: 'Estimated time', order: 'Place order', paymentPending: 'Awaiting payment', dueOnDelivery: 'Payment on collection', serverTariff: 'Estimated cost; confirm dispatch with the seller.', validation: 'Check the required field:',
  },
};


const deliveryVisuals = {
  inpost_locker: { label: 'InPost', tone: 'inpost', serviceIcon: parcelLockerIcon },
  dpd_courier: { src: dpdLogo, tone: 'dpd' },
  dpd_parcelshop: { src: dpdLogo, tone: 'dpd' },
  gls_parcelshop: { label: 'GLS', tone: 'gls' },
  nova_poshta_locker: { src: novaPoshtaLogo, tone: 'nova' },
  nova_poshta_branch: { src: novaPoshtaLogo, tone: 'nova' },
  nova_poshta_courier: { src: novaPoshtaLogo, tone: 'nova' },
  ukrposhta_branch: { src: ukrposhtaLogo, tone: 'ukrposhta' },
  ukrposhta_courier: { src: ukrposhtaLogo, tone: 'ukrposhta' },
  dhl_standard: { label: 'DHL', tone: 'dhl' },
  dhl_express: { label: 'DHL', tone: 'dhl' },
};

function DeliveryMark({ option, compact = false }) {
  if (option?.kind === 'pickup') {
    return <span className={`fulfillment-mark fulfillment-mark--pickup${compact ? ' is-compact' : ''}`} aria-hidden="true">
      <img className="fulfillment-logo" src={pickupSellerLogo} alt="" />
    </span>;
  }

  const visual = deliveryVisuals[option?.id];
  if (!visual) return <span className={`fulfillment-mark${compact ? ' is-compact' : ''}`} aria-hidden="true">{option?.carrier?.slice(0, 3).toUpperCase()}</span>;

  return <span className={`fulfillment-mark fulfillment-mark--${visual.tone}${compact ? ' is-compact' : ''}`} aria-hidden="true">
    {visual.src
      ? <img className="fulfillment-logo" src={visual.src} alt="" />
      : <strong className="fulfillment-wordmark">{visual.label}</strong>}
    {visual.serviceIcon && <span className="fulfillment-service-icon"><img src={visual.serviceIcon} alt="" /></span>}
  </span>;
}

const paymentBrandAssets = {
  blik: blikLogo,
  google_pay: googlePayLogo,
};

function PaymentMark({ method }) {
  const brandAsset = paymentBrandAssets[method];
  if (brandAsset) return <span className={`payment-mark payment-mark--${method}`} aria-hidden="true"><img src={brandAsset} alt="" /></span>;

  const type = method === 'card'
    ? 'card'
    : ['bank_transfer', 'sepa_transfer'].includes(method)
      ? 'bank'
      : ['cash_on_delivery', 'cash_on_pickup'].includes(method)
        ? 'cash'
        : 'wallet';

  return <span className={`payment-mark payment-mark--${type}`} aria-hidden="true">
    {type === 'card' && <svg viewBox="0 0 24 24" fill="none"><rect x="2.5" y="5" width="19" height="14" rx="3" /><path d="M2.5 9h19M6 15h5" /></svg>}
    {type === 'bank' && <svg viewBox="0 0 24 24" fill="none"><path d="M3 9h18L12 3 3 9ZM5 20h14M7 9v8M12 9v8M17 9v8" /></svg>}
    {type === 'cash' && <svg viewBox="0 0 24 24" fill="none"><path d="M3 7.5h18v10H3zM7 12.5h.01M17 12.5h.01" /><circle cx="12" cy="12.5" r="2.5" /></svg>}
    {type === 'wallet' && <strong>P</strong>}
  </span>;
}

function paymentFitsDelivery(method, kind) {
  if (!kind) return false;
  if (method === 'cash_on_pickup') return kind === 'pickup';
  if (method === 'cash_on_delivery') return kind !== 'pickup';
  return true;
}

const cartControls = {
  pl: { minus: 'Zmniejsz ilość', plus: 'Zwiększ ilość', signIn: 'Zaloguj się, aby uzupełnić dane i wybrać dostawę.', noDelivery: 'Te produkty nie mają wspólnej opcji dostawy i płatności. Zmień zawartość koszyka lub skontaktuj się ze sprzedawcą.' },
  uk: { minus: 'Зменшити кількість', plus: 'Збільшити кількість', signIn: 'Увійди, щоб заповнити контактні дані й обрати спосіб отримання.', noDelivery: 'Для цих товарів немає сумісного способу отримання й оплати. Зміни склад кошика або зв’яжись із продавцем.' },
  en: { minus: 'Decrease quantity', plus: 'Increase quantity', signIn: 'Sign in to enter your contact details and choose delivery.', noDelivery: 'These items have no compatible delivery and payment option. Adjust your cart or contact the seller.' },
};

export default function Cart() {
  const { t, cart, updateQty, removeFromCart, formatPrice, user, setCart, flash, language, region: selectedRegion } = useStore();
  const c = words[language] || words.pl;
  const controls = cartControls[language] || cartControls.pl;
  const oc = ownerCopy[language] || ownerCopy.pl;
  const containsOwn = cart.some((item) => ownsListing(user, item.product));
  const simulatedCart = cart.some(({ product }) => canSimulatePurchase(product));
  const demoCart = simulatedCart || cart.some(({ product }) => product.demoPurchase);
  const mixedCart = simulatedCart
    ? cart.some(({ product }) => !canSimulatePurchase(product))
    : demoCart && cart.some(({ product }) => !product.demoPurchase);
  const test = {
    uk: { note: 'Тестова покупка. Оплати та відправлення не буде.', submit: 'Оформити тестове замовлення', saved: 'Тестове замовлення оформлено', mixed: 'Для тестових товарів потрібне окреме замовлення.' },
    pl: { note: 'Zakup testowy. Zamówienie nie zostanie opłacone ani wysłane.', submit: 'Złóż zamówienie testowe', saved: 'Zamówienie testowe złożone', mixed: 'Produkty testowe wymagają oddzielnego zamówienia.' },
    en: { note: 'Test purchase. No payment or shipment will occur.', submit: 'Place test order', saved: 'Test order placed', mixed: 'Test items require a separate order.' },
  }[language] || { note: 'Test purchase. No payment or shipment will occur.', submit: 'Place test order', saved: 'Test order placed', mixed: 'Test items require a separate order.' };
  const navigate = useNavigate();
  const [promoCode, setPromoCode] = useState('');
  const [checkout, setCheckout] = useState({ name: '', phone: '', email: '', paymentMethod: '', address: '', city: '', postalCode: '', country: '', deliveryPoint: '', comment: '' });
  const [busy, setBusy] = useState(false);
  const [history, refreshHistory] = useDemoOrders(user);
  const [demoReceipt, setDemoReceipt] = useState(null);
  const submitting = useRef(false);
  const region = cart[0]?.product.region || selectedRegion || 'pl';
  const currency = cart[0]?.product.currency || { pl: 'PLN', ua: 'UAH', eu: 'EUR' }[region];
  const [remoteFulfillment, setRemoteFulfillment] = useState({});
  const fulfillment = (!simulatedCart && remoteFulfillment[region]) || fulfillmentFallback[region];

  useEffect(() => {
    if (simulatedCart || !cart.length) return;
    api(`/orders/options?region=${encodeURIComponent(region)}`)
      .then((options) => {
        if (Array.isArray(options?.delivery) && Array.isArray(options?.payments)) {
          setRemoteFulfillment((current) => ({ ...current, [region]: { ...options, payments: options.payments.filter((method) => fulfillmentFallback[region].payments.includes(method)) } }));
        }
      })
      .catch(() => {});
  }, [region, simulatedCart, cart.length]);

  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + item.product.price * item.qty, 0), [cart]);
  const packageCount = useMemo(() => new Set(cart.map((item) => item.product.sellerId || `seller:${item.product.seller}`)).size, [cart]);
  const shippingAllowed = cart.every((item) => item.product.delivery !== 'pickup');
  const pickupAllowed = packageCount === 1 && cart.every((item) => item.product.delivery !== 'shipping');
  const deliveryOptions = useMemo(() => (fulfillment?.delivery || []).filter((option) => (option.kind === 'pickup' ? pickupAllowed : shippingAllowed) && fulfillment.payments.some((method) => paymentFitsDelivery(method, option.kind))), [fulfillment, pickupAllowed, shippingAllowed]);
  const deliveryKey = ['nashary-delivery', user?.id || 'guest', region, demoCart ? 'demo' : 'live'].join(':');
  const readChoice = () => ({ key: deliveryKey, id: safeSessionStorage.getItem(deliveryKey) });
  const [deliveryChoice, setDeliveryChoice] = useState(readChoice);
  if (deliveryChoice.key !== deliveryKey) setDeliveryChoice(readChoice());
  const chooseDelivery = id => {
    safeSessionStorage.setItem(deliveryKey, id);
    setDeliveryChoice({ key: deliveryKey, id });
  };
  const selectedDelivery = deliveryOptions.find(option =>
    deliveryChoice.key === deliveryKey && option.id === deliveryChoice.id
  ) || deliveryOptions[0];
  const paymentOptions = useMemo(() => (fulfillment?.payments || []).filter((method) => paymentFitsDelivery(method, selectedDelivery?.kind)), [fulfillment, selectedDelivery?.kind]);
  const selectedPayment = paymentOptions.includes(checkout.paymentMethod) ? checkout.paymentMethod : paymentOptions[0];
  const shipping = selectedDelivery ? (selectedDelivery.priceCents / 100) * (selectedDelivery.kind === 'pickup' ? 1 : packageCount) : 0;
  const total = subtotal + shipping;

  const change = (field) => (event) => setCheckout((value) => ({ ...value, [field]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    if (submitting.current) return;
    if (containsOwn) return flash(oc.cart);
    if (mixedCart) return flash(test.mixed);
    if (!selectedDelivery || !selectedPayment) return flash(c.unavailable);
    if (simulatedCart) {
      const orders = placeDemoOrder(user, cart, selectedDelivery.id, shipping, currency);
      if (!orders) return flash(oc.unavailable);
      refreshHistory();
      setDemoReceipt(orders[0].id);
      window.scrollTo(0, 0);
      safeSessionStorage.removeItem(deliveryKey);
      setDeliveryChoice({ key: deliveryKey, id: null });
      setCart([]);
      return;
    }
    if (!user) return;
    const checkoutPayload = {
      customerName: checkout.name.trim(),
      phone: checkout.phone.trim(),
      email: checkout.email.trim(),
      deliveryOption: selectedDelivery.id,
      paymentMethod: selectedPayment,
      ...(checkout.comment.trim() ? { comment: checkout.comment.trim() } : {}),
      ...(selectedDelivery.kind === 'point'
        ? { city: checkout.city.trim(), deliveryPoint: checkout.deliveryPoint.trim() }
        : {}),
      ...(selectedDelivery.kind === 'courier'
        ? {
            address: checkout.address.trim(),
            city: checkout.city.trim(),
            postalCode: checkout.postalCode.trim(),
            ...(region === 'eu' ? { country: checkout.country.trim() } : {}),
          }
        : {}),
    };
    submitting.current = true;
    setBusy(true);
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map((item) => ({ id: item.id, qty: item.qty })),
          promoCode,
          checkout: checkoutPayload,
        }),
      });
      safeSessionStorage.removeItem(deliveryKey);
      setDeliveryChoice({ key: deliveryKey, id: null });
      setCart([]);
      flash(`#${order.id.slice(0, 8)} · ${order.checkout?.demoPurchase ? test.saved : c.created}`);
      navigate('/account?tab=orders');
    } catch (error) {
      if (error.code === 'PRODUCT_NOT_IN_STOCK') { flash((supplyCopy[language] || supplyCopy.pl).changed); return; }
      const fieldLabels = {
        customerName: c.name,
        phone: c.phone,
        email: 'Email',
        address: c.address,
        city: c.city,
        postalCode: c.postal,
        country: c.country,
        deliveryPoint: c.point,
      };
      flash(checkoutErrorMessage(error, language, fieldLabels, c.validation));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  if (!cart.length) return (
    <div className="shell cart-history">
      <h1>{demoReceipt && history[0]?.id === demoReceipt && history[0].status === 'placed' ? test.saved : t('cartEmpty')}</h1>
      {!history.length && <p>{c.hint}</p>}
      <Link className="quiet-button" to="/catalog">{t('continue')}</Link>
      <DemoOrders orders={history} refreshHistory={refreshHistory} />
    </div>
  );

  return (
    <>
    <form className="cart-page-react shell" onSubmit={submit}>
      <section className="cart-lines">
        <div className="page-heading page-heading--compact"><h1>{t('cartTitle')}</h1></div>
        {containsOwn && <div className="listing-owner-panel" role="alert"><p>{oc.cart}</p><button className="quiet-button" type="button" onClick={() => setCart((items) => items.filter((item) => !ownsListing(user, item.product)))}>{oc.remove}</button></div>}
        {cart.map((item) => <article className="cart-line" key={item.id}>
          <ProductImage src={item.product.images?.[0]} category={item.product.category} language={language} alt="" />
          <div><Link to={`/product/${item.id}`}>{item.product.title}</Link><small>{t(item.product.condition === 'new' ? 'new' : 'used')} · {item.product.location} · {item.product.seller}</small><button type="button" onClick={() => removeFromCart(item.id)}>{c.remove}</button></div>
          <div className="qty"><button type="button" aria-label={controls.minus + ' · ' + item.product.title} onClick={() => updateQty(item.id, item.qty - 1)}>−</button><b>{item.qty}</b><button type="button" aria-label={controls.plus + ' · ' + item.product.title} onClick={() => updateQty(item.id, item.qty + 1)}>+</button></div>
          <strong>{formatPrice(item.product.price * item.qty, item.product.currency)}</strong>
        </article>)}

        {(user || simulatedCart) && !mixedCart && <>
          {!simulatedCart && <section className="checkout-step">
            <header><span className="checkout-step-icon"><img src={checkoutContactIcon} alt="" /></span><div><h2>{c.receiver}</h2></div></header>
            <div className="form-grid-react">
              <label>{c.name}<input required autoComplete="name" value={checkout.name} onChange={change('name')} /></label>
              <label>{c.phone}<input required type="tel" autoComplete="tel" value={checkout.phone} onChange={change('phone')} /></label>
              <label className="span-2">Email<input required type="email" autoComplete="email" value={checkout.email} onChange={change('email')} /></label>
            </div>
          </section>}

          <section className="checkout-step">
            <header><span className="checkout-step-icon"><img src={checkoutDeliveryIcon} alt="" /></span><div><h2>{c.deliveryTitle.replace(/^\d+\s·\s/, '')}</h2></div></header>
            {!selectedDelivery && <p className="checkout-note checkout-note--unavailable" role="status">{controls.noDelivery}</p>}
            {selectedDelivery && !pickupAllowed && packageCount > 1 && <p className="checkout-note">{c.pickupMulti}</p>}
            <div className="fulfillment-options">
              {deliveryOptions.map((option) => <button type="button" key={option.id} aria-pressed={selectedDelivery?.id === option.id} className={selectedDelivery?.id === option.id ? 'is-active' : ''} onClick={() => chooseDelivery(option.id)}>
                <DeliveryMark option={option} />
                <span><b>{localized(deliveryNames, option.id, language)}</b>{!simulatedCart && <small>{localized(deliveryDescriptions, option.kind, language)}</small>}</span>
                <span className="fulfillment-price"><b>{option.priceCents ? formatPrice(option.priceCents / 100, currency) : c.free}</b><small>{option.etaMax ? `${option.etaMin}–${option.etaMax} ${c.days}` : '—'}</small></span>
              </button>)}
            </div>

            {!simulatedCart && selectedDelivery?.kind === 'point' && <div className="form-grid-react checkout-address"><label>{c.city}<input required autoComplete="address-level2" value={checkout.city} onChange={change('city')} /></label><label>{c.point}<input required placeholder={c.pointPlaceholder} value={checkout.deliveryPoint} onChange={change('deliveryPoint')} /></label></div>}
            {!simulatedCart && fulfillment.inPostSandbox && selectedDelivery?.id === 'inpost_locker' && <InPostSandboxPoints
              key={checkout.city.trim()} city={checkout.city} point={checkout.deliveryPoint} language={language}
              onChoose={(code) => setCheckout(value => ({ ...value, deliveryPoint: code }))}
            />}
            {!simulatedCart && selectedDelivery?.kind === 'courier' && <div className="form-grid-react checkout-address">
              <label className="span-2">{c.address}<input required autoComplete="street-address" value={checkout.address} onChange={change('address')} /></label>
              <label>{c.city}<input required autoComplete="address-level2" value={checkout.city} onChange={change('city')} /></label>
              <label>{c.postal}<input required autoComplete="postal-code" value={checkout.postalCode} onChange={change('postalCode')} /></label>
              {region === 'eu' && <label className="span-2">{c.country}<input required autoComplete="country-name" value={checkout.country} onChange={change('country')} /></label>}
            </div>}
            {!simulatedCart && selectedDelivery?.kind === 'pickup' && <div className="pickup-explainer"><DeliveryMark option={selectedDelivery} compact /><p>{localized(deliveryDescriptions, 'pickup', language)}</p></div>}
            {!simulatedCart && selectedDelivery && selectedDelivery.kind !== 'pickup' && <div className="delivery-meta"><span><small>{c.eta}</small><b>{selectedDelivery.etaMin}–{selectedDelivery.etaMax} {c.days}</b></span><span><small>{c.deliveryFor}</small><b>{packageCount} {packageCount === 1 ? c.package : c.packages}</b></span><span><small>{c.secure}</small><b>{c.trackingSeller}</b></span></div>}
          </section>

          <section className="checkout-step">
            <header><div><h2>{c.paymentTitle.replace(/^\d+\s·\s/, '')}</h2></div></header>
            <div className="payment-options">
              {paymentOptions.map((method) => <button type="button" key={method} aria-pressed={selectedPayment === method} className={selectedPayment === method ? 'is-active' : ''} onClick={() => setCheckout((value) => ({ ...value, paymentMethod: method }))}>
                <PaymentMark method={method} /><span><b>{localized(paymentNames, method, language)}</b>{!simulatedCart && <small>{localized(paymentDescriptions, method, language)}</small>}</span><span className="payment-radio" />
              </button>)}
            </div>
            {!demoCart && <p className="checkout-note">{c.onlinePending}</p>}
            {!simulatedCart && <label className="checkout-comment">{c.comment}<textarea value={checkout.comment} onChange={change('comment')} placeholder={c.commentPlaceholder} maxLength="500" /></label>}
          </section>
        </>}
      </section>

      <aside className="cart-summary">
        <h2>{t('summary')}</h2>
        {demoCart && <p className="checkout-note" role="status">{mixedCart ? test.mixed : test.note}</p>}
        <dl><div><dt>{t('subtotal')}</dt><dd>{formatPrice(subtotal, currency)}</dd></div>{(user || simulatedCart) && <><div><dt>{c.shippingPrice}</dt><dd>{!selectedDelivery ? '—' : shipping ? formatPrice(shipping, currency) : c.free}</dd></div><div className="summary-total"><dt>{t('total')}</dt><dd>{selectedDelivery ? formatPrice(total, currency) : '—'}</dd></div></>}</dl>
        {mixedCart ? null : (user || simulatedCart) ? <>
          {selectedDelivery && <div className="summary-choice"><DeliveryMark option={selectedDelivery} compact /><div><span>{selectedDelivery.carrier}</span><small>{packageCount} {packageCount === 1 ? c.package : c.packages}{!simulatedCart && ` · ${c.serverTariff}`}</small></div></div>}
          {!simulatedCart && <label>{t('promo')}<div className="promo-input"><input value={promoCode} onChange={(event) => setPromoCode(event.target.value.toUpperCase())} placeholder="KOD-123" /></div></label>}
          <button className="primary-button primary-button--wide" disabled={busy || containsOwn || mixedCart || !selectedDelivery || !selectedPayment} type="submit">{busy ? '…' : demoCart ? test.submit : c.order}</button>
          {!simulatedCart && <small>{c.check}</small>}
        </> : <>
          <p className="checkout-note">{controls.signIn}</p>
          <Link className="primary-button primary-button--wide" to="/auth" state={{ from: '/cart' }}>{t('login')}</Link>
        </>}
      </aside>
    </form>
    {!!history.length && <div className="shell cart-history"><DemoOrders orders={history} refreshHistory={refreshHistory} /></div>}
    </>
  );
}
