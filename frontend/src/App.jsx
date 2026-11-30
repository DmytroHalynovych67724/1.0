import {
  createPath,
  Link,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
  createBrowserRouter,
  createHashRouter,
} from 'react-router-dom';
import { isStaticDemo } from './api';
import { useStore } from './store';
import Layout from './components/Layout';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import Product from './pages/Product';
import Cart from './pages/Cart';
import Auth from './pages/Auth';
import NotFound from './pages/NotFound';
import TradeIn from './pages/TradeIn';
import Guides from './pages/Guides';
import Model from './pages/Model';
import RouteError from './components/RouteError';

import Account from './pages/Account';
import Sell from './pages/Sell';
import Games from './pages/Games';
import GamesHub from './pages/GamesHub';

function AccountGate() {
  const { user, restoringSession, language, t } = useStore();
  const location = useLocation();
  const state = { from: createPath(location) };
  if (user) return <Outlet />;
  if (restoringSession) {
    const message = {
      pl: 'Sprawdzamy sesję…',
      uk: 'Перевіряємо сесію…',
      en: 'Checking your session…',
    }[language];
    return <div className="shell empty-panel"><p role="status">{message}</p><Link className="quiet-button" to="/auth" replace state={state}>{t('login')}</Link></div>;
  }
  return <Navigate to="/auth" replace state={state} />;
}

const routes = [
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Home /> },
      { path: 'catalog', element: <Catalog /> },
      { path: 'search', element: <Catalog section="all" /> },
      { path: 'marketplace', element: <Catalog section="used" /> },
      { path: 'favorites', element: <Catalog favoritesOnly /> },
      { path: 'product/:id', element: <Product /> },
      { path: 'model/:brand/:model', element: <Model /> },
      { path: 'games', element: <GamesHub /> },
      { path: 'games/precision', element: <Games game="precision" /> },
      { path: 'games/quiz', element: <Games game="quiz" /> },
      { path: 'games/tictactoe', element: <Games game="tictactoe" /> },
      { path: 'cart', element: <Cart /> },
      { path: 'auth', element: <Auth /> },
      {
        element: <AccountGate />,
        children: [
          { path: 'account', element: <Account /> },
          { path: 'sell', element: <Sell /> },
          { path: 'trade-in', element: <TradeIn /> },
        ],
      },
      { path: 'guides', element: <Guides /> },
      { path: 'index.html', element: <Navigate to="/" replace /> },
      { path: 'product.html', element: <Navigate to="/catalog" replace /> },
      { path: 'auth.html', element: <Navigate to="/auth" replace /> },
      { path: 'admin.html', element: <Navigate to="/account" replace /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];

const router = isStaticDemo
  ? createHashRouter(routes)
  : createBrowserRouter(routes, {
      basename: import.meta.env.BASE_URL === '/' ? undefined : import.meta.env.BASE_URL,
    });

export default function App() {
  return <RouterProvider router={router} />;
}
