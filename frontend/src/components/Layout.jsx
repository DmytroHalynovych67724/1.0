import { useEffect, useRef } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import Assistant from './Assistant';
import { useStore } from '../store';
import { isStaticDemo } from '../api';

const demoCopy = {
  pl: 'Wersja demonstracyjna: katalog i koszyk działają lokalnie. Konto, czat i zakupy wymagają uruchomionego serwera.',
  uk: 'Демонстраційна версія: каталог і кошик працюють локально. Акаунт, чат і покупки потребують запущеного сервера.',
  en: 'Demo version: the catalog and cart work locally. Accounts, chat and checkout require a running server.',
};

const skipCopy = {
  uk: 'Перейти до основного вмісту',
  pl: 'Przejdź do głównej treści',
  en: 'Skip to main content',
};

const pageTitles = {
  uk: { '/search': 'Пошук товарів', '/': 'Техніка ближче до тебе', '/catalog': 'Нова техніка', '/marketplace': 'Б/в маркетплейс', '/favorites': 'Обране', '/cart': 'Кошик', '/auth': 'Вхід і реєстрація', '/account': 'Кабінет', '/sell': 'Нове оголошення', '/games': 'Мініігри', '/games/quiz': 'Техноквіз', '/games/tictactoe': 'Хрестики-нулики', '/games/precision': 'Зона точності', missing: 'Сторінку не знайдено' },
  pl: { '/search': 'Wyszukiwanie produktów', '/': 'Elektronika bliżej Ciebie', '/catalog': 'Nowy sprzęt', '/marketplace': 'Używany sprzęt', '/favorites': 'Ulubione', '/cart': 'Koszyk', '/auth': 'Logowanie i rejestracja', '/account': 'Moje konto', '/sell': 'Nowe ogłoszenie', '/games': 'Minigry', '/games/quiz': 'Quiz technologiczny', '/games/tictactoe': 'Kółko i krzyżyk', '/games/precision': 'Strefa precyzji', missing: 'Nie znaleziono strony' },
  en: { '/search': 'Product search', '/': 'Electronics closer to you', '/catalog': 'New devices', '/marketplace': 'Pre-owned marketplace', '/favorites': 'Favorites', '/cart': 'Cart', '/auth': 'Sign in and register', '/account': 'My account', '/sell': 'New listing', '/games': 'Minigames', '/games/quiz': 'Tech quiz', '/games/tictactoe': 'Tic-tac-toe', '/games/precision': 'Precision zone', missing: 'Page not found' },
};

export default function Layout() {
  const { notice, language, t } = useStore();
  const location = useLocation();
  const authOnly = location.pathname === '/auth';
  const mainRef = useRef(null);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function skipToMain(event) {
    event.preventDefault();
    mainRef.current?.focus({ preventScroll: true });
    mainRef.current?.scrollIntoView({ block: 'start' });
  }

  useEffect(() => {
    const path = location.pathname.replace(/\/+$/, '') || '/';
    // These pages provide their own title, including the fetched device name.
    if (/^\/(product|model)\//.test(path) || ['/guides', '/trade-in'].includes(path)) return;
    const titles = pageTitles[language] || pageTitles.pl;
    document.title = `${titles[path] || titles.missing} — NaShary`;
  }, [location.pathname, language]);
  return (
    <div className="app-frame">
      {!authOnly && <a className="skip-link" href="#main-content" onClick={skipToMain}>{skipCopy[language] || skipCopy.pl}</a>}
      {authOnly ? null : <Header />}
      {isStaticDemo && !authOnly && (
        <div className="pages-demo-note" role="status">
          {demoCopy[language] || demoCopy.pl}
        </div>
      )}
      <main className="route-stage" id="main-content" tabIndex={-1} ref={mainRef} key={location.pathname}>
        <Outlet />
      </main>
      {authOnly ? null : <Footer />}
      {authOnly ? null : <Assistant />}
      {notice && (
        <div className="toast">
          <span role="status">{notice}</span>
          {notice === t('added') && location.pathname !== '/cart' && <Link to="/cart">{t('cart')}</Link>}
        </div>
      )}
      <ScrollRestoration />
    </div>
  );
}
