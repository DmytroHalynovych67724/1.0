import GlobalSearch from './GlobalSearch';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import Logo from './Logo';
import ComparePanel from './ComparePanel';
import CategoryMenu from './CategoryMenu';
import { useStore } from '../store';
import { languages } from '../i18n';
import { sectionCopy, sectionLink } from '../catalogSections.mjs';

function Icon({ name }) {
  const paths = {
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M3.5 12h17M12 3.5c2.2 2.4 3.3 5.2 3.3 8.5S14.2 18.2 12 20.5C9.8 18.2 8.7 15.4 8.7 12S9.8 5.8 12 3.5Z" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5.5 20c.6-4 2.8-6 6.5-6s5.9 2 6.5 6" />
      </>
    ),
    bag: (
      <>
        <path d="M5 8h14l-1 12H6L5 8Z" />
        <path d="M9 9V7a3 3 0 0 1 6 0v2" />
      </>
    ),
    heart: (
      <path d="M20.5 9.2c0 5-8.5 10-8.5 10s-8.5-5-8.5-10A4.7 4.7 0 0 1 12 6a4.7 4.7 0 0 1 8.5 3.2Z" />
    ),
    compare: <path d="M5 20V10M12 20V4M19 20V7" />,
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    moon: <path d="M20 15.4A8.2 8.2 0 0 1 8.6 4 8.5 8.5 0 1 0 20 15.4Z" />,
    sun: (
      <>
        <circle cx="12" cy="12" r="3.5" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    ),
  };
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export default function Header() {
  const { t, language, setLanguage, theme, setTheme, user, cart, favorites, comparison } =
    useStore();
  const [localeOpen, setLocaleOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const localeRef = useRef(null);
  const location = useLocation();
  const compareLabel = language === 'uk' ? 'Порівняти товари' : language === 'pl' ? 'Porównaj produkty' : 'Compare products';
  const sc = sectionCopy[language] || sectionCopy.pl;
  useEffect(() => {
    const close = (event) => {
      if (!localeRef.current?.contains(event.target)) setLocaleOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const catalogSearch = ['/catalog', '/marketplace', '/search'].includes(location.pathname) ? location.search : '';
  const links = [
    ['/', t('home')],
    [sectionLink('new', catalogSearch), sc.new],
    [sectionLink('used', catalogSearch), sc.used],
    ['/games', t('games')],
    ['/trade-in', 'Trade-In'],
    ['/guides', language === 'pl' ? 'Poradnik' : language === 'uk' ? 'Порадник' : 'Guides'],
  ];
  return (
    <header className="app-header">
      <div className="shell app-header__main" onClick={(event) => { if (event.target.closest('a')) setMenuOpen(false); }}>
        <button
          className="icon-button mobile-only"
          type="button"
          aria-label={t('menu')}
          aria-expanded={menuOpen}
          onClick={() => {
            setLocaleOpen(false);
            setMenuOpen((value) => !value);
          }}
        >
          <Icon name="menu" />
        </button>
        <Logo />
        <div className="header-search-row">
          <GlobalSearch key={`${location.pathname}:${new URLSearchParams(location.search).get('q') || ''}`} initialQuery={new URLSearchParams(location.search).get('q') || ''} language={language} placeholder={t('search')} onSearch={()=>setMenuOpen(false)}/>
          <NavLink className="mobile-catalog-link" to={sectionLink('new', catalogSearch)} onClick={() => setMenuOpen(false)}>{t('catalog')}</NavLink>
        </div>
        <div className="header-tools">
          <button className="icon-button header-compare" type="button" aria-label={compareLabel} onClick={() => setCompareOpen(true)}>
            <Icon name="compare" />
            {comparison.length > 0 && <b>{comparison.length}</b>}
          </button>
          <button
            className="icon-button theme-toggle"
            type="button"
            aria-label={t(theme === 'dark' ? 'lightMode' : 'darkMode')}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <div className="locale" ref={localeRef}>
            <button
              className="icon-button"
              type="button"
              aria-label={t('language')}
              aria-expanded={localeOpen}
              onClick={() => {
                setMenuOpen(false);
                setLocaleOpen((value) => !value);
              }}
            >
              <Icon name="globe" />
              <span className="locale-current">{language.toUpperCase()}</span>
            </button>
            {localeOpen && (
              <div className="locale-panel">
                <span>{t('language')}</span>
                {Object.entries(languages).map(([code, item]) => (
                  <button
                    className={language === code ? 'is-active' : ''}
                    type="button"
                    key={code}
                    aria-pressed={language === code}
                    onClick={() => { setLanguage(code); setLocaleOpen(false); }}
                  >
                    {item.label}
                  </button>
                ))}

              </div>
            )}
          </div>
          <Link
            className={`icon-button account-indicator${user ? ' is-authenticated' : ''}`}
            to={user ? '/account' : '/auth'}
            aria-label={t('account')}
          >
            <Icon name="user" />
          </Link>
          <Link
            className="icon-button favorites-indicator"
            to="/favorites"
            aria-label={language === 'pl' ? 'Ulubione' : language === 'uk' ? 'Обране' : 'Favourites'}
          >
            <Icon name="heart" />
            {favorites.length > 0 && <b>{favorites.length}</b>}
          </Link>
          <Link className="icon-button cart-indicator" to="/cart" aria-label={t('cart')}>
            <Icon name="bag" />
            {cart.length > 0 && <b>{cart.reduce((sum, item) => sum + item.qty, 0)}</b>}
          </Link>
        </div>
      </div>
      <div className={`app-nav${menuOpen ? ' is-open' : ''}`}>
        <nav className="shell">
          <CategoryMenu />
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenuOpen(false)}>
              {label}
            </NavLink>
          ))}
          <NavLink
            to="/sell"
            className="nav-sell"
            onClick={() => setMenuOpen(false)}
          >
            ＋ {t('sell')}
          </NavLink>
          <div className="mobile-nav-extras mobile-only">
            <div className="mobile-languages" role="group" aria-label={t('language')}>
              {Object.entries(languages).map(([code, item]) => (
                <button key={code} type="button" lang={code} aria-pressed={language === code}
                  onClick={() => setLanguage(code)}>
                  {item.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => { setMenuOpen(false); setCompareOpen(true); }}>
              <Icon name="compare" />
              <span>{compareLabel}</span>
              {comparison.length > 0 && <b>{comparison.length}</b>}
            </button>
            <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
              <span>{theme === 'dark' ? (language === 'pl' ? 'Tryb jasny' : language === 'uk' ? 'Світла тема' : 'Light mode') : (language === 'pl' ? 'Tryb ciemny' : language === 'uk' ? 'Темна тема' : 'Dark mode')}</span>
            </button>
          </div>
        </nav>
      </div>
      {compareOpen && <ComparePanel onClose={() => setCompareOpen(false)} />}
    </header>
  );
}
