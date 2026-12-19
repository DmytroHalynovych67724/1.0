import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { deliveryNames, localized } from '../checkoutOptions';
import { languages } from '../i18n';
import { demoOrders, historyKey, updateDemoOrder } from '../demoOrders.mjs';

const copy = {
  uk: {
    title: 'Тестові покупки', note: 'Історія в цьому браузері. Оплата й доставка імітуються.',
    placed: 'Оформлено', shipped: 'У дорозі', ready: 'Готове до видачі',
    received: 'Отримано', cancelled: 'Скасовано', cancel: 'Скасувати',
    ship: 'Імітувати відправлення', prepare: 'Підготувати до видачі', receive: 'Підтвердити отримання',
  },
  pl: {
    title: 'Zakupy testowe', note: 'Historia w tej przeglądarce. Płatność i dostawa są symulowane.',
    placed: 'Złożone', shipped: 'W drodze', ready: 'Do odbioru',
    received: 'Odebrane', cancelled: 'Anulowane', cancel: 'Anuluj',
    ship: 'Symuluj wysyłkę', prepare: 'Przygotuj do odbioru', receive: 'Potwierdź odbiór',
  },
  en: {
    title: 'Test purchases', note: 'Saved in this browser. Payment and delivery are simulated.',
    placed: 'Placed', shipped: 'In transit', ready: 'Ready for pickup',
    received: 'Received', cancelled: 'Cancelled', cancel: 'Cancel',
    ship: 'Simulate shipping', prepare: 'Prepare for pickup', receive: 'Confirm receipt',
  },
};

export function useDemoOrders(user) {
  const key = historyKey(user);
  const read = () => ({ key, orders: demoOrders(user) });
  const [snapshot, setSnapshot] = useState(read);
  if (snapshot.key !== key) setSnapshot(read());
  useEffect(() => {
    const refresh = event => {
      if (!event.key || event.key === key) setSnapshot({ key, orders: demoOrders(user) });
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [key, user]);
  return [snapshot.orders, () => setSnapshot(read())];
}

export default function DemoOrders({ orders, refreshHistory }) {
  const { user, language, formatPrice } = useStore();
  if (!orders.length) return null;
  const c = copy[language] || copy.pl;
  return (
    <section className="demo-orders">
      <h2>{c.title}</h2>
      <p>{c.note}</p>
      {orders.map(order => {
        const pickup = order.delivery === 'pickup_seller';
        const steps = ['placed', pickup ? 'ready' : 'shipped', 'received'];
        const current = steps.indexOf(order.status);
        const change = status => { updateDemoOrder(user, order.id, status); refreshHistory(); };
        return (
          <article key={order.id}>
            <header>
              <time dateTime={new Date(order.createdAt).toISOString()}>
                {new Date(order.createdAt).toLocaleDateString(languages[language].locale)}
              </time>
              <span>#{order.id.slice(0, 8)}</span>
            </header>
            {order.items.map((item, index) => (
              <div className="demo-order-line" key={index}>
                <span>{item.title} × {item.qty}</span>
                <b>{formatPrice(item.price * item.qty, order.currency)}</b>
              </div>
            ))}
            <div className="demo-order-line">
              <span>{localized(deliveryNames, order.delivery, language)}</span>
              <span>{formatPrice(order.shipping, order.currency)}</span>
            </div>
            <div className="demo-order-line" role="status">
              <strong>{c[order.status]}</strong>
              <strong>{formatPrice(order.total, order.currency)}</strong>
            </div>
            {current >= 0 && (
              <ol>
                {steps.map((step, index) => (
                  <li key={step} data-done={index <= current} aria-current={index === current ? 'step' : undefined}>
                    {c[step]}
                  </li>
                ))}
              </ol>
            )}
            {current === 0 && (
              <div className="demo-order-actions">
                <button type="button" className="primary-button" onClick={() => change(steps[1])}>
                  {pickup ? c.prepare : c.ship}
                </button>
                <button type="button" className="quiet-button" onClick={() => change('cancelled')}>{c.cancel}</button>
              </div>
            )}
            {current === 1 && (
              <button type="button" className="primary-button" onClick={() => change('received')}>{c.receive}</button>
            )}
          </article>
        );
      })}
    </section>
  );
}
