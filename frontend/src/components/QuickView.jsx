import ProductImage from './ProductImage';
import { specLabels } from '../specLabels.mjs';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useStore } from '../store';
import { ownsListing, canBuyListing, cartLabel, canSimulatePurchase, testListingNote, ownerCopy } from '../listingPolicy.mjs';
import SupplySummary from './SupplySummary';
import { categoryLabel } from '../catalogTaxonomy';

const words = {
  pl: { title: 'Szybki podgląd', details: 'Pełne ogłoszenie', chat: 'Napisz', alert: 'Obserwuj cenę', saved: 'Obserwowanie ceny włączone', condition: 'Stan', delivery: 'Dostawa', trade: 'Możliwa negocjacja', both: 'Dostawa lub odbiór', shipping: 'Dostawa', pickup: 'Odbiór osobisty' },
  uk: { title: 'Швидкий перегляд', details: 'Повне оголошення', chat: 'Написати', alert: 'Стежити за ціною', saved: 'Стеження за ціною ввімкнено', condition: 'Стан', delivery: 'Доставка', trade: 'Можливий торг', both: 'Доставка або самовивіз', shipping: 'Доставка', pickup: 'Самовивіз' },
  en: { title: 'Quick view', details: 'Full listing', chat: 'Message', alert: 'Watch price', saved: 'Price watch enabled', condition: 'Condition', delivery: 'Delivery', trade: 'Negotiable', both: 'Delivery or pickup', shipping: 'Delivery', pickup: 'Pickup' },
};



export default function QuickView({ product: preview, onClose }) {
  const dialogRef = useRef(null);
  const [product, setProduct] = useState(preview);
  useEffect(() => {
    let active = true;
    api(`/products/${preview.id}`).then((full) => { if (active) setProduct(full); }).catch(() => {});
    return () => { active = false; };
  }, [preview.id]);
  const { language, formatPrice, addToCart, user, flash, t } = useStore();
  const c = words[language] || words.pl;
  const own = ownsListing(user, product);
  const oc = ownerCopy[language] || ownerCopy.pl;
  const navigate = useNavigate();
  const [image, setImage] = useState(0);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Tab') {
        const controls = [...(dialogRef.current?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') || [])].filter((element) => element.getClientRects().length);
        const first = controls[0]; const last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); dialogRef.current?.focus(); }
        else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
      if (previousFocus?.isConnected) previousFocus.focus?.();
    };
  }, [onClose]);
  const watch = async () => {
    if (own) return flash(oc.text);
    if (!user) return navigate('/auth', { state: { from: `/product/${product.id}` } });
    try {
      await api('/marketplace/alerts', { method: 'POST', body: JSON.stringify({ productId: product.id, targetPrice: Math.round(product.price * 0.9) }) });
      flash(c.saved);
    } catch (error) { flash(error.message); }
  };
  const chat = async () => {
    if (own) return flash(oc.text);
    if (!user) return navigate('/auth', { state: { from: `/product/${product.id}` } });
    try {
      const conversation = await api('/chats', { method: 'POST', body: JSON.stringify({ productId: product.id }) });
      navigate(`/account?tab=messages&conversation=${conversation.id}`);
    } catch (error) { flash(error.message); }
  };
  const images = product.images?.length ? product.images : [''];
  return createPortal(
    <div className="modal-backdrop quick-view-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <article className="quick-view-modal" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={c.title}>
        <header><span>{c.title}</span><button type="button" aria-label={language === 'uk' ? 'Закрити перегляд' : language === 'en' ? 'Close preview' : 'Zamknij podgląd'} onClick={onClose}>×</button></header>
        <div className="quick-view-grid">
          <div className="quick-view-gallery">
            <ProductImage src={images[image]} category={product.category} language={language} alt={product.title}/>
            {images.length > 1 && <div>{images.map((item, index) => <button className={image === index ? 'is-active' : ''} type="button" aria-label={`${language === 'uk' ? 'Фото' : language === 'en' ? 'Photo' : 'Zdjęcie'} ${index + 1}`} aria-pressed={image === index} key={`${item}-${index}`} onClick={() => setImage(index)}><ProductImage src={item} category={product.category} language={language} alt=""/></button>)}</div>}
          </div>
          <div className="quick-view-info">
            <small>{categoryLabel(product.category, language)} · {product.location}</small>
            <h2>{product.title}</h2>
            {canSimulatePurchase(product) && <p className="demo-listing-notice" role="note">{testListingNote[language] || testListingNote.pl}</p>}
            {product.isDemo && !canSimulatePurchase(product) && <p className="demo-listing-notice" role="note">{language === 'uk' ? 'Приклад оголошення. Фото ілюстративне, товар не продається.' : language === 'en' ? 'Demo listing. Illustrative photo; this item is not for sale.' : 'Oferta demonstracyjna. Zdjęcie ilustracyjne; produkt nie jest na sprzedaż.'}</p>}
            <strong>{formatPrice(product.price, product.currency)}</strong>
            <SupplySummary product={product} language={language} />
            <dl><div><dt>{c.condition}</dt><dd>{t(product.condition === 'new' ? 'new' : 'used')}</dd></div><div><dt>{c.delivery}</dt><dd>{c[product.delivery] || product.delivery}</dd></div>{product.negotiable && <div><dt>{c.trade}</dt><dd>✓</dd></div>}{Object.entries(product.specs || {}).slice(0, 4).map(([key, value]) => <div key={key}><dt>{specLabels[key]?.[language] || key}</dt><dd>{value}</dd></div>)}</dl>
            {own ? <div className="listing-owner-panel"><b>{oc.own}</b><p>{oc.text}</p><Link className="primary-button" to={`/account?tab=listings&edit=${product.id}`}>{oc.edit}</Link></div> : <><div className="quick-view-actions"><button className="primary-button" disabled={!canBuyListing(user, product)} type="button" onClick={() => addToCart(product)}>{cartLabel(product, language, t('add'))}</button>{!canSimulatePurchase(product) && <button className="quiet-button" type="button" onClick={chat}>{c.chat}</button>}</div>{!canSimulatePurchase(product) && <button className="text-button" type="button" onClick={watch}>♡ {c.alert}</button>}</>}
            <Link to={`/product/${product.id}`}>{c.details}</Link>
          </div>
        </div>
      </article>
    </div>,
    document.body
  );
}
