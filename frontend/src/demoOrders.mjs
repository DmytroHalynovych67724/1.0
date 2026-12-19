import { readJson, safeStorage } from './browserStorage.mjs';
import { canBuyListing, canSimulatePurchase } from './listingPolicy.mjs';

export const historyKey = user => 'nashary-demo-orders:' + (user?.id ? 'user:' + user.id : 'guest');

export function demoOrders(user) {
  const orders = readJson(historyKey(user), []);
  return Array.isArray(orders) ? orders.filter(order =>
    typeof order?.id === 'string' && Number.isFinite(new Date(order.createdAt).getTime()) &&
    typeof order.delivery === 'string' && order.currency === 'PLN' && Number.isFinite(order.shipping) &&
    Array.isArray(order.items) && order.items.every(item =>
      typeof item?.title === 'string' && Number.isInteger(item.qty) && Number.isFinite(item.price)) &&
    Number.isFinite(order.total) && ['placed', 'shipped', 'ready', 'received', 'cancelled'].includes(order.status)
  ) : [];
}

function save(user, orders) {
  safeStorage.setItem(historyKey(user), JSON.stringify(orders));
  return orders;
}

export function placeDemoOrder(user, cart, delivery, shipping, currency) {
  if (currency !== 'PLN' || !Number.isFinite(shipping) || shipping < 0 || !cart.length || !cart.every(({ product, qty }) =>
    canSimulatePurchase(product) && canBuyListing(user, product) &&
    Number.isFinite(product.price) && Number.isInteger(qty) && qty > 0 && qty <= product.stock
  )) return null;

  const items = cart.map(({ product, qty }) => ({
    title: product.title, qty, price: product.price,
  }));
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const order = {
    id: crypto.randomUUID(), createdAt: Date.now(), status: 'placed', items,
    delivery, shipping, currency, total: Math.round((subtotal + shipping) * 100) / 100,
  };
  return save(user, [order, ...demoOrders(user)].slice(0, 100));
}

export function updateDemoOrder(user, id, status) {
  const orders = demoOrders(user);
  const order = orders.find(item => item.id === id);
  if (!order) return orders;
  const next = order.delivery === 'pickup_seller' ? 'ready' : 'shipped';
  const allowed = order.status === 'placed' ? [next, 'cancelled'] :
    order.status === next ? ['received'] : [];
  if (!allowed.includes(status)) return orders;
  order.status = status;
  return save(user, orders);
}
