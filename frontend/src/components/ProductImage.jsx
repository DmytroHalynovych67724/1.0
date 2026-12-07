import { useState } from 'react';
import { imageUrl } from '../api';
import { catalogCategories } from '../catalogTaxonomy';
import { localCatalogThumbnail } from '../photoPolicy.mjs';
export default function ProductImage({ src, category, alt = '', language = 'uk', thumbnail = false, ...props }) {
  const [failed,setFailed]=useState(null);
  const [failedThumbnail, setFailedThumbnail] = useState(null);
  const preview = thumbnail && failedThumbnail !== src ? localCatalogThumbnail(src) : '';
  const artwork=catalogCategories.find(([key])=>key===category)?.[1] || 'phone';
  const fallback=imageUrl(`/assets/products/${artwork}.svg`);
  const missing=!src || failed===src;
  const note={uk:'Ілюстрація категорії — фото недоступне',pl:'Ilustracja kategorii — zdjęcie niedostępne',en:'Category illustration — photo unavailable'}[language] || 'Photo unavailable';
  return <img {...props} src={missing ? fallback : preview || imageUrl(src)} alt={missing ? `${alt}${alt ? ' — ' : ''}${note}` : alt} title={missing ? note : undefined} onError={()=>{if (preview) setFailedThumbnail(src); else if (!missing) setFailed(src);}}/>;
}
