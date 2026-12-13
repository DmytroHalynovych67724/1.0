export const marketRegion = 'pl';

export function isMarketListing(product) {
  return Boolean(product && (product.region ? product.region === marketRegion : !product.currency || product.currency === 'PLN'));
}
