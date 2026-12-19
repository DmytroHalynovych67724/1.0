import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
export default function GlobalSearch({ initialQuery, language, placeholder, onSearch }) {
  const [query,setQuery]=useState(initialQuery);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 800px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 800px)');
    const update = () => setCompact(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const shortHint = { pl: 'Szukaj produktów', uk: 'Пошук товарів', en: 'Search products' }[language];
  const navigate=useNavigate();
  const c={uk:{find:'Знайти',clear:'Очистити пошук'},pl:{find:'Szukaj',clear:'Wyczyść wyszukiwanie'},en:{find:'Search',clear:'Clear search'}}[language] || {find:'Search',clear:'Clear search'};
  return <form className="global-search" role="search" onSubmit={event=>{event.preventDefault();onSearch();navigate(query.trim()?`/search?q=${encodeURIComponent(query.trim())}`:'/search');}}>
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>
    <input type="search" value={query} maxLength={160} onChange={event=>setQuery(event.target.value)} placeholder={compact ? shortHint : placeholder} aria-label={placeholder}/>
    {!!query && <button className="global-search__clear" type="button" aria-label={c.clear} onClick={()=>{setQuery('');navigate('/search');}}>×</button>}
    <button className="global-search__submit" type="submit">{c.find}</button>
  </form>;
}
