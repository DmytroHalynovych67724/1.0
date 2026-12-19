import { availabilityFor } from './supplyDetails.mjs';

export function ownsListing(user, product) {
  return Boolean(user?.id && product?.sellerId && user.id === product.sellerId);
}

export function canSimulatePurchase(product) {
  return product?.isDemo === true && !product.demoPurchase && typeof product.id === 'string' && product.id.startsWith('demo-');
}

const testCartLabels = {
  pl: 'Dodaj do koszyka testowego',
  uk: 'Додати до тестового кошика',
  en: 'Add to test cart',
};

export function cartLabel(product, language, fallback) {
  return canSimulatePurchase(product) || product?.demoPurchase
    ? testCartLabels[language] || testCartLabels.pl
    : fallback;
}

export const testListingNote = {
  uk: 'Демо-товар · доступне тестове оформлення.',
  pl: 'Produkt demo · dostępne zamówienie testowe.',
  en: 'Demo listing · try a test checkout.',
};

export function canBuyListing(user, product) {
  const testPurchase = product?.demoPurchase || canSimulatePurchase(product);
  return Boolean(product && !ownsListing(user, product) && (!product.isDemo || testPurchase) &&
    !(product.condition === 'new' && !testPurchase && product.sellerCanSellNew === false) &&
    availabilityFor(product) === 'in_stock' && (!product.status || product.status === 'active') &&
    (!product.moderationStatus || product.moderationStatus === 'approved') && product.sellerAccountStatus !== 'suspended');
}

export const ownerCopy = {
  uk: { own: 'Ваше оголошення', text: 'Це ваш товар. Повідомлення, торг, відстеження ціни й покупка доступні іншим користувачам.', edit: 'Редагувати оголошення', manage: 'Мої оголошення', messages: 'Повідомлення покупців', unavailable: 'Товар недоступний для покупки', cart: 'У кошику є ваше оголошення. Видаліть його перед оформленням.', remove: 'Прибрати власні товари' },
  pl: { own: 'Twoje ogłoszenie', text: 'To Twój produkt. Wiadomości, negocjacje, obserwowanie ceny i zakup są dostępne dla innych użytkowników.', edit: 'Edytuj ogłoszenie', manage: 'Moje ogłoszenia', messages: 'Wiadomości od kupujących', unavailable: 'Produkt niedostępny do zakupu', cart: 'Koszyk zawiera Twoją ofertę. Usuń ją przed zakupem.', remove: 'Usuń własne produkty' },
  en: { own: 'Your listing', text: 'This is your product. Messaging, negotiation, price watches and purchasing are available to other users.', edit: 'Edit listing', manage: 'My listings', messages: 'Buyer messages', unavailable: 'Product unavailable for purchase', cart: 'Your cart contains your own listing. Remove it before checkout.', remove: 'Remove own listings' },
};
