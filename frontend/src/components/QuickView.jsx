import ProductImage from './ProductImage';
import { previewFacts } from '../previewFacts.mjs';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useStore } from '../store';
import { ownsListing, canBuyListing, cartLabel, canSimulatePurchase, testListingNote, ownerCopy } from '../listingPolicy.mjs';
import { availabilityFor, supplyCopy } from '../supplyDetails.mjs';

const words = {
  pl: { title: 'Szybki podgląd', details: 'Zobacz produkt', chat: 'Napisz do sprzedawcy', alert: 'Obserwuj cenę', saved: 'Obserwowanie ceny włączone' },
  uk: { title: 'Швидкий перегляд', details: 'Відкрити товар', chat: 'Написати продавцю', alert: 'Стежити за ціною', saved: 'Стеження за ціною ввімкнено' },
  en: { title: 'Quick view', details: 'View product', chat: 'Message seller', alert: 'Watch price', saved: 'Price watch enabled' },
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
  const facts = previewFacts(product, language);
  const buyable = canBuyListing(user, product);
  const canContact = !own && !product.isDemo && product.status !== 'sold' &&
    product.sellerAccountStatus !== 'suspended' && (!product.moderationStatus || product.moderationStatus === 'approved');
  const contactFirst = !buyable && canContact;
  const availability = availabilityFor(product);
  const reason = availability === 'in_stock' ? oc.unavailable : (supplyCopy[language] || supplyCopy.pl)[availability];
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
            <h2>{product.title}</h2>
            <div className="preview-price">
              <strong>{formatPrice(product.price, product.currency)}</strong>
              <span>{t(product.condition === 'new' ? 'new' : 'used')}</span>
            </div>
            {!!facts.length && <dl>{facts.map(([label, value, type]) => (
              <div key={label} className={type === 'description' ? 'preview-description' : undefined}>
                <dt>{label}</dt>
                <dd lang={type === 'description' && product.isDemo ? 'pl' : undefined}>{value}</dd>
              </div>
            ))}</dl>}
            {!own && !buyable && <small role="status">{reason}</small>}
            <div className="quick-view-actions">
              {contactFirst && <button className="primary-button" type="button" onClick={chat}>{c.chat}</button>}
              <Link className={contactFirst ? 'quiet-button' : 'primary-button'} to={`/product/${product.id}`}>{c.details}</Link>
              {own ? (
                <Link className="quiet-button" to={`/account?tab=listings&edit=${product.id}`}>{oc.edit}</Link>
              ) : buyable && (
                <button className="quiet-button" type="button" onClick={() => addToCart(product)}>
                  {cartLabel(product, language, t('add'))}
                </button>
              )}
            </div>
            {own && <small>{oc.own}</small>}
            {canSimulatePurchase(product) && <small>{testListingNote[language] || testListingNote.pl}</small>}
            {canContact && !contactFirst && <div className="preview-secondary">
              <button className="text-button" type="button" onClick={chat}>{c.chat}</button>
              <button className="text-button" type="button" onClick={watch}>♡ {c.alert}</button>
            </div>}
          </div>
        </div>
      </article>
    </div>,
    document.body
  );
}
