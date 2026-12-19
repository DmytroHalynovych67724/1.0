import ListingPriceCheck from '../components/ListingPriceCheck';
import ProductImage from '../components/ProductImage';
import SaleTerms from '../components/SaleTerms';
import { specLabels as specWords } from '../specLabels.mjs';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { isMarketListing } from '../market.mjs';
import { useStore } from '../store';
import ProductCard from '../components/ProductCard';
import { ownsListing, canBuyListing, cartLabel, canSimulatePurchase, testListingNote, ownerCopy } from '../listingPolicy.mjs';
import '../productDetails.css';
import { sectionCopy, sectionPath } from '../catalogSections.mjs';
import { categoryLabel } from '../catalogTaxonomy';
import SupplySummary from '../components/SupplySummary';
import UsedConditionSummary from '../components/UsedConditionSummary';
import { conditionCopy } from '../deviceCondition.mjs';
import { availabilityFor, supplyCopy } from '../supplyDetails.mjs';
import { safeStorage, readJson, compactProduct } from '../browserStorage.mjs';

const words = {
  pl: {
    loading: 'Ładowanie…',
    missing: 'Nie znaleziono produktu',
    unavailable: 'Nie udało się wczytać ogłoszenia',
    retry: 'Spróbuj ponownie',
    verified: 'zweryfikowany',
    offerTime: 'Oferta będzie ważna przez 48 godzin.',
    safeChat: 'Bezpieczna rozmowa w NaShary',
    negotiated: 'Cena oferty trafia do koszyka po akceptacji',
    history: 'Zweryfikowany stan i historia zamówienia',
    brand: 'Marka',
    state: 'Stan',
    available: 'Dostępne',
    details: 'Parametry techniczne',
    fair: 'Cena rynkowa', great: 'Świetna cena', high: 'Powyżej średniej', watch: 'Obserwuj spadek ceny', watched: 'Obserwowanie włączone', similar: 'Podobne ogłoszenia', recent: 'Ostatnio oglądane', reviews: 'Opinie o sprzedawcy', addReview: 'Oceń sprzedawcę', report: 'Zgłoś ogłoszenie', reported: 'Dziękujemy. Zgłoszenie trafiło do moderacji.', inspection: 'Sprawdzone przez sprzedawcę', faq: 'Przed zakupem', warranty: 'Gwarancja', status: 'Status', negotiable: 'Możliwa negocjacja', modelOffers: 'Porównaj wszystkie oferty tego modelu', icecatSpecs: 'Dane Icecat', icecatDisclaimer: 'Dane są udostępniane „AS IS” i mogą być niepełne lub ulec zmianie.', noReviews: 'Brak opinii', newSeller: 'Nowy sprzedawca', purchaseRequired: 'Sprzedawcę można ocenić po zakończonym zakupie.', alreadyReviewed: 'Ten zakup został już oceniony.', ownListing: 'Nie możesz ocenić własnego ogłoszenia.', reviewHint: 'Ocena dotyczy całej współpracy ze sprzedawcą, nie samego urządzenia.',
  },
  uk: {
    loading: 'Завантаження…',
    missing: 'Товар не знайдено',
    unavailable: 'Не вдалося завантажити оголошення',
    retry: 'Спробувати ще раз',
    verified: 'перевірений',
    offerTime: 'Пропозиція буде дійсна 48 годин.',
    safeChat: 'Безпечна розмова в NaShary',
    negotiated: 'Погоджена ціна потрапляє до кошика',
    history: 'Перевірений стан та історія замовлення',
    brand: 'Бренд',
    state: 'Стан',
    available: 'В наявності',
    details: 'Технічні характеристики',
    fair: 'Ринкова ціна', great: 'Чудова ціна', high: 'Вище середньої', watch: 'Стежити за зниженням', watched: 'Стеження ввімкнено', similar: 'Схожі оголошення', recent: 'Нещодавно переглянуті', reviews: 'Відгуки про продавця', addReview: 'Оцінити продавця', report: 'Поскаржитися', reported: 'Дякуємо. Скаргу передано модерації.', inspection: 'Перевірено продавцем', faq: 'Перед покупкою', warranty: 'Гарантія', status: 'Статус', negotiable: 'Можливий торг', modelOffers: 'Порівняти всі пропозиції цієї моделі', icecatSpecs: 'Дані Icecat', icecatDisclaimer: 'Дані надаються «AS IS» і можуть бути неповними або змінюватися.', noReviews: 'Відгуків ще немає', newSeller: 'Новий продавець', purchaseRequired: 'Продавця можна оцінити після завершеної покупки.', alreadyReviewed: 'Цю покупку вже оцінено.', ownListing: 'Не можна оцінити власне оголошення.', reviewHint: 'Оцінка стосується всієї співпраці з продавцем, а не лише пристрою.',
  },
  en: {
    loading: 'Loading…',
    missing: 'Product not found',
    unavailable: 'Could not load this listing',
    retry: 'Try again',
    verified: 'verified',
    offerTime: 'The offer will be valid for 48 hours.',
    safeChat: 'Secure conversation in NaShary',
    negotiated: 'Accepted offer price carries into the cart',
    history: 'Verified condition and order history',
    brand: 'Brand',
    state: 'Condition',
    available: 'Available',
    details: 'Technical specifications',
    fair: 'Market price', great: 'Great price', high: 'Above average', watch: 'Watch price drop', watched: 'Price watch enabled', similar: 'Similar listings', recent: 'Recently viewed', reviews: 'Seller reviews', addReview: 'Rate the seller', report: 'Report listing', reported: 'Thank you. The report was sent to moderation.', inspection: 'Seller-checked', faq: 'Before you buy', warranty: 'Warranty', status: 'Status', negotiable: 'Negotiable', modelOffers: 'Compare all offers for this model', icecatSpecs: 'Icecat data', icecatDisclaimer: 'Data is provided “AS IS” and may be incomplete or change without notice.', noReviews: 'No reviews yet', newSeller: 'New seller', purchaseRequired: 'You can rate the seller after a completed purchase.', alreadyReviewed: 'This purchase has already been reviewed.', ownListing: 'You cannot review your own listing.', reviewHint: 'The rating covers the full experience with the seller, not only the device.',
  },
};





const detailValues = {
  warranty: {
    none: { pl: 'Nie podano', uk: 'Не вказано', en: 'Not specified' },
    seller: { pl: 'Sprzedawcy', uk: 'Від продавця', en: 'Seller warranty' },
    manufacturer: { pl: 'Producenta', uk: 'Від виробника', en: 'Manufacturer warranty' },
  },
  status: {
    active: { pl: 'Aktywne', uk: 'Активне', en: 'Active' },
    reserved: { pl: 'Zarezerwowane', uk: 'Зарезервовано', en: 'Reserved' },
    sold: { pl: 'Sprzedane', uk: 'Продано', en: 'Sold' },
    draft: { pl: 'Szkic', uk: 'Чернетка', en: 'Draft' },
  },
};

export default function Product() {
  const { id } = useParams();
  return <ProductDetails key={id} id={id} />;
}

function ProductDetails({ id }) {
  const navigate = useNavigate();
  const { t, user, formatPrice, addToCart, flash, language } = useStore();
  const c = words[language] || words.pl;
  const oc = ownerCopy[language] || ownerCopy.pl;
  const supply = supplyCopy[language] || supplyCopy.pl;
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [offer, setOffer] = useState('');
  const [activeImage, setActiveImage] = useState(0);
  const [related, setRelated] = useState([]);
  const [sellerReviews, setSellerReviews] = useState({ rating: null, count: 0, reviews: [] });
  const [reviewEligibility, setReviewEligibility] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [recent, setRecent] = useState([]);
  const own = ownsListing(user, product);
  const tabs = language === 'uk' ? ['Огляд', 'Характеристики', 'Відгуки', 'Фото продавця', 'Ключові характеристики', 'Без торгу', 'Доставка або самовивіз', 'Доставка', 'Самовивіз'] : language === 'en' ? ['Overview', 'Specifications', 'Reviews', 'Seller photos', 'At a glance', 'Fixed price', 'Delivery or pickup', 'Delivery', 'Pickup'] : ['Przegląd', 'Specyfikacja', 'Opinie', 'Zdjęcia sprzedawcy', 'Najważniejsze parametry', 'Cena bez negocjacji', 'Dostawa lub odbiór', 'Dostawa', 'Odbiór osobisty'];
  useEffect(() => {
    let cancelled = false;
    api(`/products/${encodeURIComponent(id)}`)
      .then((value) => { if (!cancelled) setProduct(isMarketListing(value) ? value : null); })
      .catch((error) => { if (!cancelled) setLoadFailed(error?.status !== 404); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id, loadAttempt]);
  useEffect(() => {
    if (!product) return;
    const rawStored = readJson('nashary-recent', []);
    const stored = (Array.isArray(rawStored) ? rawStored : []).filter((item) => item && typeof item.id === 'string').slice(0, 8).map(compactProduct);
    let active = true;
    Promise.all([
      api(`/products/${product.id}/related`).catch(() => []),
      !product.isDemo && product.sellerId
        ? api(`/trust/sellers/${product.sellerId}/reviews`).catch(() => ({ rating: null, count: 0, reviews: [] }))
        : Promise.resolve({ rating: null, count: 0, reviews: [] }),
      user
        ? api(`/trust/products/${product.id}/review-eligibility`).catch(() => null)
        : Promise.resolve(null),
      Promise.all(stored.filter((item) => item.id !== product.id).slice(0, 4).map((item) => api(`/products/${encodeURIComponent(item.id)}`).catch(() => null))),
    ]).then(([items, reviewData, eligibility, recentItems]) => { if (!active) return; setRelated(items.filter(isMarketListing)); setSellerReviews(reviewData); setReviewEligibility(eligibility); setRecent(recentItems.filter(isMarketListing)); });
    safeStorage.setItem('nashary-recent', JSON.stringify([compactProduct(product), ...stored.filter((item) => item.id !== product.id)].slice(0, 8)));
    document.title = `${product.title} — NaShary`;
    const script = document.createElement('script'); script.type = 'application/ld+json'; script.dataset.nashary = 'product';
    script.text = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: product.title, image: product.images, description: product.description, offers: { '@type': 'Offer', price: product.price, priceCurrency: product.currency, availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } });
    document.head.querySelector('script[data-nashary="product"]')?.remove(); document.head.appendChild(script);
    return () => { active = false; script.remove(); };
  }, [product, user]);
  const watchPrice = async () => {
    if (own) return flash(oc.text);
    if (!user) return navigate('/auth', { state: { from: `/product/${id}` } });
    try {
      await api('/marketplace/alerts', { method: 'POST', body: JSON.stringify({ productId: id, targetPrice: Math.round(product.price * 0.9) }) }); flash(c.watched);
    } catch (error) { flash(error.message); }
  };
  const report = async () => {
    if (!user) return navigate('/auth', { state: { from: `/product/${id}` } });
    const details = window.prompt(c.report)?.trim();
    if (!details) return;
    try {
      await api('/marketplace/reports', { method: 'POST', body: JSON.stringify({ productId: id, reason: 'listing', details }) });
      flash(c.reported);
    } catch (error) {
      flash(error.code === 'VALIDATION_ERROR'
        ? { pl: 'Nie udało się wysłać zgłoszenia. Sprawdź jego treść.', uk: 'Не вдалося надіслати скаргу. Перевір її текст.', en: 'Could not send the report. Check its details.' }[language]
        : error.message);
    }
  };
  const submitReview = async (event) => {
    event.preventDefault();
    if (!user) return navigate('/auth', { state: { from: `/product/${id}` } });
    if (!reviewEligibility?.eligible) return flash(c.purchaseRequired);
    await api('/trust/reviews', { method: 'POST', body: JSON.stringify({ orderId: reviewEligibility.orderId, productId: id, rating, comment }) });
    const summary = await api(`/trust/sellers/${product.sellerId}/reviews`);
    setSellerReviews(summary);
    setReviewEligibility({ eligible: false, reason: 'already_reviewed' });
    setComment('');
  };
  const openChat = async (withOffer = false) => {
    if (own) return flash(oc.text);
    if (withOffer && (!product.negotiable || !Number.isFinite(Number(offer)) || Number(offer) <= 0)) return;
    if (!user) return navigate('/auth', { state: { from: `/product/${id}` } });
    try {
      const conversation = await api('/chats', {
        method: 'POST',
        body: JSON.stringify({ productId: id }),
      });
      if (withOffer && Number(offer) > 0)
        await api(`/chats/${conversation.id}/offers`, {
          method: 'POST',
          body: JSON.stringify({ amount: Number(offer) }),
        });
      navigate(`/account?tab=messages&conversation=${conversation.id}`);
    } catch (error) {
      flash(error.message);
    }
  };
  if (loading) return <div className="shell page-loader">{c.loading}</div>;
  if (!product)
    return (
      <div className="shell empty-panel">
        <h1>{loadFailed ? c.unavailable : c.missing}</h1>
        {loadFailed && (
          <button type="button" className="primary-button" onClick={() => {
            setLoadFailed(false);
            setLoading(true);
            setLoadAttempt((attempt) => attempt + 1);
          }}>{c.retry}</button>
        )}
        <Link to="/catalog">{t('continue')}</Link>
      </div>
    );
  const simulated = canSimulatePurchase(product);
  const photoCount = product.images?.length || 0;
  const photoLabel = product.isDemo
    ? { uk: 'Ілюстративне фото', en: 'Illustrative photo', pl: 'Zdjęcie ilustracyjne' }[language]
    : tabs[3];
  const photoControls = {
    uk: ['Попереднє фото', 'Наступне фото'],
    en: ['Previous photo', 'Next photo'],
    pl: ['Poprzednie zdjęcie', 'Następne zdjęcie'],
  }[language];

  return (
    <div className="product-page-react">
      <div className="shell breadcrumbs">
        <Link to={sectionPath(product.condition)}>{(sectionCopy[language] || sectionCopy.pl)[product.condition === 'used' ? 'used' : 'new']}</Link>
        <span>/</span>
        <Link to={`${sectionPath(product.condition)}?category=${encodeURIComponent(product.category)}`}>{categoryLabel(product.category, language) || product.category}</Link>
      </div>
      <nav className="shell listing-section-nav" aria-label={product.title}><a href="#listing-overview">{tabs[0]}</a><a href="#listing-specs">{tabs[1]}</a>{product.condition === 'used' && <a href="#listing-condition">{c.state}</a>}<a href="#listing-reviews">{tabs[2]} ({sellerReviews.count})</a></nav>
      <div className="shell product-react-grid" id="listing-overview">
        <section className="product-gallery-react">
          <div className="product-main-image">
            <ProductImage key={activeImage} src={product.images?.[activeImage]} category={product.category} language={language} alt={product.title}/>
            {photoCount > 1 && (
              <>
                <button className="listing-gallery-arrow listing-gallery-arrow--prev" type="button" aria-label={photoControls[0]} onClick={() => setActiveImage((index) => (index + photoCount - 1) % photoCount)}>‹</button>
                <button className="listing-gallery-arrow listing-gallery-arrow--next" type="button" aria-label={photoControls[1]} onClick={() => setActiveImage((index) => (index + 1) % photoCount)}>›</button>
                <span className="listing-gallery-count" aria-live="polite">{activeImage + 1} / {photoCount}</span>
              </>
            )}
          </div>
          {photoCount > 1 && (
            <div className="product-thumbs" aria-label={photoLabel} role="group">
              {product.images.map((image, index) => (
                <button className={activeImage === index ? 'is-active' : ''} type="button" aria-label={`${photoLabel} ${index + 1}`} aria-pressed={activeImage === index} key={`${image}-${index}`} onClick={() => setActiveImage(index)}>
                  <ProductImage src={image} category={product.category} language={language} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <div className="listing-photo-caption">{photoLabel}</div>
        </section>
        <aside className="buy-panel">
          <span className="product-kicker">
            {categoryLabel(product.category, language) || product.category} · {product.location}
          </span>
          <h1>{product.title}</h1>
          {simulated && <p className="demo-listing-notice" role="note">{testListingNote[language] || testListingNote.pl}</p>}
          {product.isDemo && !product.demoPurchase && !simulated && <p className="demo-listing-notice" role="note">{language === 'uk' ? 'Демонстраційний товар. Ціна, залишок і стан тестові; фото ілюстративне. Цей товар не продається.' : language === 'en' ? 'Demo listing. Price, stock and condition are test data; photos are illustrative. This item is not for sale.' : 'Produkt demonstracyjny. Cena, stan i ilość są testowe; zdjęcia są ilustracyjne. Produkt nie jest na sprzedaż.'}</p>}
          <div className="listing-status-row">{(!product.isDemo || product.demoPurchase) && <span className={availabilityFor(product) === 'in_stock' ? 'is-available' : ''}>{supply[availabilityFor(product)]}</span>}<span>{t(product.condition === 'new' ? 'new' : 'used')}</span>{product.supplyDetails?.marketVersion && <span>{product.supplyDetails.marketVersion}</span>}</div>
          <div className="buy-price">
            {formatPrice(product.price, product.currency)}
            {product.oldPrice ? <del>{formatPrice(product.oldPrice, product.currency)}</del> : null}
          </div>
          {!product.isDemo && product.status === 'active' && product.stock > 0 && (
            <ListingPriceCheck key={language} product={product} language={language} formatPrice={formatPrice} />
          )}
          {own ? <div className="listing-owner-panel"><span className="section-label">{oc.own}</span><p>{oc.text}</p><Link className="primary-button primary-button--wide" to={`/account?tab=listings&edit=${product.id}`}>{oc.edit}</Link><Link className="quiet-button quiet-button--wide" to="/account?tab=messages">{oc.messages}</Link></div> : <div className="listing-buyer-actions">
          <button
            className="primary-button primary-button--wide"
            disabled={!canBuyListing(user, product)}
            type="button"
            onClick={() => addToCart(product)}
          >
            {product.isDemo && !product.demoPurchase && !simulated ? (language === 'uk' ? 'Демонстраційне оголошення' : language === 'pl' ? 'Oferta demonstracyjna' : 'Example listing') : availabilityFor(product) !== 'in_stock' ? supply[availabilityFor(product)] : cartLabel(product, language, t('add'))}
          </button>
          {!simulated && <button className="watch-price-button" type="button" onClick={watchPrice}>♡ {c.watch}</button>}
          {!simulated && <button
            className="quiet-button quiet-button--wide"
            type="button"
            onClick={() => openChat(false)}
          >
            {['on_order', 'expected'].includes(availabilityFor(product)) ? supply.inquiry : t('message')}
          </button>}
          {!simulated && product.negotiable && canBuyListing(user, product) ? <div className="offer-box">
            <label>
              {t('negotiate')}
              <div>
                <input
                  aria-label={t('negotiate')}
                  inputMode="decimal"
                  value={offer}
                  onChange={(event) => setOffer(event.target.value)}
                  placeholder={String(Math.round(product.price * 0.9))}
                />
                <button type="button" aria-label={t('negotiate')} disabled={!Number.isFinite(Number(offer)) || Number(offer) <= 0} onClick={() => openChat(true)}>
                  →
                </button>
              </div>
            </label>
            <small>{c.offerTime}</small>
          </div> : <small className="listing-fixed-price">{tabs[5]}</small>}
          </div>}
          <div className="listing-highlights" aria-label={tabs[4]}>{['storage', 'ram', 'screen', 'processor'].filter((key) => product.specs?.[key]).map((key) => <div key={key}><small>{specWords[key]?.[language]}</small><b>{product.specs[key]}</b></div>)}</div>
          {product.brand && product.model && <Link className="model-offers-link" to={`/model/${encodeURIComponent(product.brand)}/${encodeURIComponent(product.model)}`}>{c.modelOffers}</Link>}
          <div className="seller-line">
            <span className="avatar">
              {!product.isDemo && product.sellerAvatar ? (
                <img src={product.sellerAvatar} alt="" />
              ) : (
                product.seller?.[0] || 'N'
              )}
            </span>
            <div>
              <small>{product.isDemo ? (language === 'pl' ? 'Przykładowy sprzedawca' : language === 'en' ? 'Example seller' : 'Демонстраційний продавець') : t('seller')}</small>
              <b>{product.seller}</b>
            </div>
            {product.sellerVerified && <em title={(conditionCopy[language] || conditionCopy.pl).profileHint}>✓ {(conditionCopy[language] || conditionCopy.pl).profile}</em>}
          </div>
          {!product.isDemo && <div className="seller-rating">
            <span>{sellerReviews.rating ?? product.sellerRating ? `★ ${Number(sellerReviews.rating ?? product.sellerRating).toFixed(1)}` : c.newSeller}</span>
            <small>{(sellerReviews.count || product.sellerReviewCount) > 0 ? `${sellerReviews.count || product.sellerReviewCount} ${language === 'pl' ? 'opinii' : language === 'uk' ? 'відгуків' : 'reviews'}` : c.noReviews}</small>
          </div>}
          <div className="listing-fulfillment"><div><small>{c.warranty}</small><b>{detailValues.warranty[product.warranty]?.[language] || detailValues.warranty.none[language]}</b></div><div><small>{product.location}</small><b>{product.delivery === 'pickup' ? tabs[8] : product.delivery === 'shipping' ? tabs[7] : tabs[6]}</b></div></div>
          <SupplySummary product={product} language={language} />
        </aside>
      </div>
      <SaleTerms product={product} language={language}/>
      <div className={`shell product-info-react${product.description?.trim() ? '' : ' product-info-react--specs-only'}`}>
        {product.description?.trim() && <section className="product-description-card">
          <span className="section-label">{t('description')}</span>
          <h2>{t('description')}</h2>
          {product.isDemo && language !== 'pl' && (
            <small>{language === 'uk' ? 'Мова опису — польська' : 'Description in Polish'}</small>
          )}
          <p lang={product.isDemo ? 'pl' : undefined}>{product.description}</p>
        </section>}
        <section id="listing-specs">
          <h2>{c.details}</h2>
          <dl>
            <div>
              <dt>{c.brand}</dt>
              <dd>{product.brand}</dd>
            </div>
            <div>
              <dt>{c.state}</dt>
              <dd>{t(product.condition === 'new' ? 'new' : 'used')}</dd>
            </div>
            <div>
              <dt>{c.available}</dt>
              <dd>{product.stock}</dd>
            </div>
            <div><dt>{c.warranty}</dt><dd>{detailValues.warranty[product.warranty]?.[language] || product.warranty}</dd></div>
            <div><dt>{c.status}</dt><dd>{detailValues.status[product.status]?.[language] || product.status}</dd></div>
            {product.negotiable && <div><dt>{c.negotiable}</dt><dd>✓</dd></div>}
            {Object.entries(product.specs || {}).map(([key, value]) => (
              <div key={key}>
                <dt>{specWords[key]?.[language] || key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {product.deviceDetails?.specSource === 'icecat' && <p className="icecat-attribution"><a href="https://icecat.biz/" target="_blank" rel="noreferrer">{c.icecatSpecs}</a><span> · {c.icecatDisclaimer} </span><a href="https://icecat.biz/en/menu/disclaimer" target="_blank" rel="noreferrer">ⓘ</a></p>}
        </section>
      </div>
      <UsedConditionSummary product={product} language={language}/>

      <section className="shell model-reviews-section seller-reviews-section" id="listing-reviews">
        <header>
          <div><h2>{c.reviews}</h2><p>{c.reviewHint}</p></div>
          <strong>{sellerReviews.rating ? `${Number(sellerReviews.rating).toFixed(1)} ★` : '—'}</strong>
        </header>
        <div className="model-reviews-grid">
          {sellerReviews.reviews.slice(0, 6).map((review) => <article key={review.id}><b>{review.buyerName}</b><span>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span><p>{review.comment}</p></article>)}
          {!sellerReviews.reviews.length && <div className="seller-review-empty"><b>{c.noReviews}</b><p>{c.reviewHint}</p></div>}
          {reviewEligibility?.eligible ? <form onSubmit={submitReview}><label>{c.addReview}<select value={rating} onChange={(event) => setRating(Number(event.target.value))}>{[5,4,3,2,1].map((value) => <option key={value} value={value}>{value} ★</option>)}</select></label><textarea required maxLength="500" value={comment} onChange={(event) => setComment(event.target.value)} /><button className="primary-button" type="submit">{c.addReview}</button></form> : <div className="seller-review-locked"><span>{reviewEligibility?.reason === 'already_reviewed' ? '✓' : 'i'}</span><p>{reviewEligibility?.reason === 'already_reviewed' ? c.alreadyReviewed : reviewEligibility?.reason === 'own_listing' ? c.ownListing : c.purchaseRequired}</p></div>}
        </div>
      </section>
      <section className="shell product-faq"><h2>{c.faq}</h2><details><summary>{language === 'pl' ? 'Jak bezpiecznie sprawdzić urządzenie?' : language === 'uk' ? 'Як безпечно перевірити пристрій?' : 'How to inspect the device safely?'}</summary><p>{language === 'pl' ? 'Sprawdź numer seryjny, baterię, ekran i aparaty. Uzgodnij płatność ze sprzedawcą: zapis zamówienia nie zapewnia ochrony płatności.' : language === 'uk' ? 'Перевірте серійний номер, батарею, екран і камери. Погодьте спосіб оплати з продавцем: запис замовлення не є захищеною оплатою.' : 'Check the serial number, battery, display and cameras. Agree payment with the seller: an order record does not provide payment protection.'}</p></details><details><summary>{language === 'pl' ? 'Co daje weryfikacja?' : language === 'uk' ? 'Що дає верифікація?' : 'What does verification mean?'}</summary><p>{language === 'pl' ? 'Potwierdza profil sprzedawcy, ale nadal warto zachować standardowe zasady bezpieczeństwa.' : language === 'uk' ? 'Вона підтверджує профіль продавця, але стандартних правил безпеки все одно слід дотримуватися.' : 'It confirms the seller profile, while normal safety rules still apply.'}</p></details></section>
      {related.length > 0 && <section className="shell product-recommendations"><header><h2>{c.similar}</h2></header><div className="product-grid-react">{related.slice(0, 4).map((item) => <ProductCard key={item.id} product={item} />)}</div></section>}
      {recent.length > 0 && <section className="shell product-recommendations"><header><h2>{c.recent}</h2></header><div className="product-grid-react">{recent.map((item) => <ProductCard key={item.id} product={item} />)}</div></section>}
      {!own && <div className="shell report-listing"><button type="button" onClick={report}>⚑ {c.report}</button></div>}
    </div>
  );
}
