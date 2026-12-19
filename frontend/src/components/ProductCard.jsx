import ProductImage from './ProductImage';
import { conditionCopy } from '../deviceCondition.mjs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { categoryLabel } from '../catalogTaxonomy';
import { accountCopy } from '../accountCopy';
import { ownsListing, canBuyListing, cartLabel, canSimulatePurchase, ownerCopy } from '../listingPolicy.mjs';
import { availabilityFor, supplyCopy } from '../supplyDetails.mjs';

const copy = {
  pl: { compare: 'Porównaj', low: 'Ostatnie sztuki', verified: 'Zweryfikowany', quick: 'Szybki podgląd', urgent: 'Pilne', reserved: 'Zarezerwowane' },
  uk: { compare: 'Порівняти', low: 'Останні одиниці', verified: 'Перевірений', quick: 'Швидкий перегляд', urgent: 'Терміново', reserved: 'Зарезервовано' },
  en: { compare: 'Compare', low: 'Low stock', verified: 'Verified', quick: 'Quick view', urgent: 'Urgent', reserved: 'Reserved' },
};



function PreviewIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M2.8 12s3.4-5.2 9.2-5.2 9.2 5.2 9.2 5.2-3.4 5.2-9.2 5.2S2.8 12 2.8 12Z" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  );
}

function CompareIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M4 7h15m0 0-3-3m3 3-3 3M20 17H5m0 0 3-3m-3 3 3 3" />
    </svg>
  );
}

export default function ProductCard({ product, view = 'grid', conditionContext, onQuickView }) {
  const {
    t,
    formatPrice,
    addToCart,
    favorites,
    toggleFavorite,
    comparison,
    toggleCompare,
    language,
    user,
  } = useStore();
  const c = copy[language] || copy.pl;
  const own = ownsListing(user, product);
  const oc = ownerCopy[language] || ownerCopy.pl;
  const demoLabel = (accountCopy[language] || accountCopy.pl).demo;
  const sold = product.stock < 1 || product.status === 'sold';
  const supply = supplyCopy[language] || supplyCopy.pl;
  const available = availabilityFor(product);
  const images = product.images?.length ? product.images : [''];
  const [activeImage, setActiveImage] = useState(0);
  const compared = comparison.some((item) => item.id === product.id);
  const favorite = favorites.includes(product.id);
  const showCondition = conditionContext !== product.condition;
  const lowStock = !sold && available === 'in_stock' && product.stock <= 2;
  const showBadges = !product.isDemo && (product.urgent || product.status === 'reserved' || product.sellerVerified || lowStock);
  const selectImage = (event) => {
    if (images.length < 2) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const position = Math.max(0, Math.min(0.999, (event.clientX - bounds.left) / bounds.width));
    setActiveImage(Math.floor(position * images.length));
  };

  return (
    <article className={`product-card-react product-card-react--${view}`}>
      <div className="product-card-react__media">
        <Link
          to={`/product/${product.id}`}
          onMouseMove={selectImage}
          onMouseLeave={() => setActiveImage(0)}
        >
          <ProductImage thumbnail src={images[activeImage] || images[0]} category={product.category} language={language} alt={product.title} loading="lazy" decoding="async"/>
        </Link>
        {showCondition && (
          <span className={`condition condition--${product.condition}`}>
            {t(product.condition === 'new' ? 'new' : 'used')}
          </span>
        )}
        <div className="product-card-actions">
          {onQuickView && (
            <button className="quick-card-button" type="button" onClick={() => onQuickView(product)} aria-label={c.quick} title={c.quick}><PreviewIcon /></button>
          )}
          <button
            className={`compare-card-button${compared ? ' is-active' : ''}`}
            type="button"
            onClick={() => toggleCompare(product)}
            aria-label={c.compare}
            title={c.compare}
            aria-pressed={compared}
          >
            <CompareIcon />
          </button>
          <button
            className={`heart${favorite ? ' is-active' : ''}`}
            type="button"
            onClick={() => toggleFavorite(product.id)}
            aria-label={favorite ? (language === 'pl' ? 'Usuń z ulubionych' : language === 'uk' ? 'Видалити з обраного' : 'Remove from favourites') : (language === 'pl' ? 'Dodaj do ulubionych' : language === 'uk' ? 'Додати до обраного' : 'Add to favourites')}
            aria-pressed={favorite}
            disabled={own}
          >
            {favorite ? '♥' : '♡'}
          </button>
        </div>
        {images.length > 1 && (
          <div className="product-image-dots" aria-hidden="true">
            {images.map((_, index) => (
              <i className={index === activeImage ? 'is-active' : ''} key={index} />
            ))}
          </div>
        )}
      </div>
      <div className="product-card-react__body">
        <span className="product-kicker">
          {categoryLabel(product.category, language)} · {product.location}
        </span>
        <Link className="product-title" to={`/product/${product.id}`}>
          {product.title}
        </Link>
        {product.seller && !product.seller.startsWith('NaShary DEMO') && <small className="product-kicker">{product.seller}</small>}
        {showBadges && (
          <div className="product-card-badges">
            {product.urgent && <span className="is-urgent">{c.urgent}</span>}
            {product.status === 'reserved' && <span>{c.reserved}</span>}
            {product.sellerVerified && <span title={(conditionCopy[language] || conditionCopy.pl).profileHint}>{(conditionCopy[language] || conditionCopy.pl).profile}</span>}
            {lowStock && <span className="is-low">{c.low}</span>}
          </div>
        )}
        <div className="product-card-buy">
          <small className={`product-supply-status${product.isDemo ? '' : ` is-${available}`}`}>{product.isDemo && !product.demoPurchase ? demoLabel : supply[available]}</small>
          <div className="product-price">
            <strong>{formatPrice(product.price, product.currency)}</strong>
            {product.oldPrice ? <del>{formatPrice(product.oldPrice, product.currency)}</del> : null}
          </div>
          {own ? <Link className="quiet-button" to={`/account?tab=listings&edit=${product.id}`}>{oc.manage}</Link> : (!product.isDemo || product.demoPurchase || canSimulatePurchase(product)) && <button
            className="primary-button"
            type="button"
            disabled={!canBuyListing(user, product)}
            onClick={() => addToCart(product)}
          >
            {available !== 'in_stock' ? supply[available] : sold ? t('out') : cartLabel(product, language, t('add'))}
          </button>}
        </div>
      </div>
    </article>
  );
}
