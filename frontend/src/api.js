import { requestWithTimeout } from './requestTimeout.mjs';
import { clearStoredSession, safeStorage } from './browserStorage.mjs';

const apiErrorCopy = {
  REQUEST_TIMEOUT: { pl: "Serwer nie odpowiedział na czas. Spróbuj ponownie.", uk: "Сервер не відповів вчасно. Спробуй ще раз.", en: "The server took too long to respond. Try again." },
  NETWORK_ERROR: { pl: "Nie udało się połączyć z serwerem. Spróbuj ponownie.", uk: "Не вдалося з’єднатися із сервером. Спробуй ще раз.", en: "Could not connect to the server. Try again." },
  INVALID_RESPONSE: { pl: "Serwer zwrócił nieprawidłową odpowiedź.", uk: "Сервер повернув некоректну відповідь.", en: "The server returned an invalid response." },
  SERVER_UNAVAILABLE: { pl: "Serwer jest chwilowo niedostępny. Spróbuj później.", uk: "Сервер тимчасово недоступний. Спробуй пізніше.", en: "The server is temporarily unavailable. Try again later." },
  REQUEST_FAILED: { pl: "Nie udało się wykonać operacji.", uk: "Не вдалося виконати дію.", en: "The request could not be completed." },
  STATIC_DEMO_ONLY: { pl: "Ta funkcja wymaga uruchomionego serwera NaShary.", uk: "Для цієї дії потрібне з’єднання із сервером NaShary.", en: "This action requires a connection to the NaShary server." },
  DEMO_CATALOG_UNAVAILABLE: { pl: "Nie udało się wczytać katalogu demonstracyjnego.", uk: "Не вдалося завантажити демонстраційний каталог.", en: "Could not load the demo catalog." },
  MODEL_NOT_FOUND: { pl: "Nie znaleziono modelu.", uk: "Модель не знайдено.", en: "Model not found." },
  PRODUCT_NOT_FOUND: { pl: "Nie znaleziono produktu.", uk: "Товар не знайдено.", en: "Product not found." },
};

function apiErrorMessage(code) {
  const language = safeStorage.getItem('nashary-language');
  const copy = apiErrorCopy[code];
  return copy?.[language] || copy?.pl;
}

export class ApiError extends Error {
  constructor(message, status, code, details = []) {
    super(apiErrorMessage(code) || message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const configuredApi = String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const apiBase = configuredApi
  ? `${configuredApi}${configuredApi.endsWith('/api') ? '' : '/api'}`
  : '/api';
const backendOrigin = configuredApi.replace(/\/api$/, '');
const appBase = import.meta.env.BASE_URL || '/';
const productArtwork = import.meta.glob('../assets/products/*.svg', { eager: true, query: '?url', import: 'default' });

export const isStaticDemo = import.meta.env.VITE_STATIC_DEMO === 'true' && !configuredApi;

function appUrl(value) {
  return `${appBase}${String(value || '').replace(/^\/+/, '')}`;
}

let demoCatalogPromise;

async function loadDemoCatalog() {
  if (!demoCatalogPromise) {
    demoCatalogPromise = fetch(appUrl('demo-products.json')).then(async (response) => {
      if (!response.ok) throw new ApiError(undefined, 503, 'DEMO_CATALOG_UNAVAILABLE');
      return response.json();
    }).catch((error) => {
      demoCatalogPromise = undefined;
      throw error;
    });
  }
  return demoCatalogPromise;
}

export async function catalogPreview(path) {
  const [, search = ''] = String(path || '').split('?');
  return filterDemoProducts(await loadDemoCatalog(), new URLSearchParams(search));
}

function textValue(value) {
  if (Array.isArray(value)) return value.join(' ');
  if (value && typeof value === 'object') return Object.values(value).join(' ');
  return String(value ?? '');
}

function filterDemoProducts(items, params) {
  const reserved = new Set([
    'q',
    'region',
    'category',
    'brand',
    'model',
    'condition',
    'grade',
    'city',
    'sellerType',
    'delivery',
    'warranty',
    'verified',
    'negotiable',
    'urgent',
    'inStock',
    'minPrice',
    'maxPrice',
    'sort',
    'view', 'limit', 'offset', 'ids', 'location',
  ]);
  const query = (params.get('q') || '').trim().toLocaleLowerCase();
  const region = params.get('region');
  let products = items.filter((product) => {
    if (params.has('ids') && !params.get('ids').split(',').includes(product.id)) return false;
    if (region && product.region !== region) return false;
    if (params.get('category') && product.category !== params.get('category')) return false;
    if (params.get('brand') && product.brand !== params.get('brand')) return false;
    if (params.get('model') && product.model !== params.get('model')) return false;
    if (params.get('condition') && product.condition !== params.get('condition')) return false;
    if (params.get('grade') && product.deviceDetails?.grade !== params.get('grade')) return false;
    if (params.get('city') && product.location !== params.get('city')) return false;
    if (params.get('location') && product.location !== params.get('location')) return false;
    if (params.get('sellerType') && product.sellerType !== params.get('sellerType')) return false;
    if (params.get('delivery') && product.delivery !== params.get('delivery') && product.delivery !== 'both') return false;
    if (params.get('warranty') && product.warranty !== params.get('warranty')) return false;
    if (params.get('verified') === 'true' && !product.sellerVerified) return false;
    if (params.get('negotiable') === 'true' && !product.negotiable) return false;
    if (params.get('urgent') === 'true' && !product.urgent) return false;
    if (['true', '1'].includes(params.get('inStock')) &&
        (Number(product.stock) < 1 || (product.supplyDetails?.availability || 'in_stock') !== 'in_stock')) return false;
    if (params.get('minPrice') && Number(product.price) < Number(params.get('minPrice'))) return false;
    if (params.get('maxPrice') && Number(product.price) > Number(params.get('maxPrice'))) return false;
    if (query) {
      const haystack = [
        product.deviceDetails?.productCode, product.supplyDetails?.sku, product.title,
        product.description,
        product.brand,
        product.model,
        product.category,
        product.location,
        ...Object.values(product.specs || {}),
      ]
        .map(textValue)
        .join(' ')
        .toLocaleLowerCase();
      if (!query.split(/\s+/).every((token) => haystack.includes(token))) return false;
    }
    for (const [key, expected] of params.entries()) {
      if (reserved.has(key) || !expected) continue;
      if (!textValue(product.specs?.[key]).toLocaleLowerCase().includes(expected.toLocaleLowerCase()))
        return false;
    }
    return true;
  });

  const sort = params.get('sort') || 'newest';
  const compare = {
    price_asc: (a, b) => Number(a.price) - Number(b.price),
    price_desc: (a, b) => Number(b.price) - Number(a.price),
    title_asc: (a, b) => a.title.localeCompare(b.title),
    stock_desc: (a, b) => Number(b.stock) - Number(a.stock),
    oldest: (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
    newest: (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
  }[sort];
  if (compare) products = [...products].sort(compare);
  return products;
}

function modelSummary(offers) {
  const first = offers[0];
  const prices = offers.map((offer) => Number(offer.price));
  return {
    brand: first.brand,
    model: first.model,
    category: first.category,
    image: first.images?.[0],
    description: first.description,
    price: {
      min: Math.min(...prices),
      max: Math.max(...prices),
      currency: first.currency,
    },
    offers,
    specs: first.specs || {},
    variants: {
      colors: [...new Set(offers.map((item) => item.specs?.color).filter(Boolean))],
      storage: [...new Set(offers.map((item) => item.specs?.storage).filter(Boolean))],
    },
    reviews: [],
    accessories: [],
  };
}

async function staticDemoApi(path, options) {
  const method = String(options.method || 'GET').toUpperCase();
  const [pathname, search = ''] = path.split('?');
  const params = new URLSearchParams(search);

  if (pathname === '/marketplace/assistant' && ['GET', 'POST'].includes(method)) {
    let body = {};
    if (method === 'POST' && options.body) {
      try {
        body = JSON.parse(options.body);
      } catch {
        body = {};
      }
    }
    const query = method === 'POST' ? body.q || '' : params.get('q') || '';
    const region = method === 'POST' ? body.region || '' : params.get('region') || '';
    const products = filterDemoProducts(
      await loadDemoCatalog(),
      new URLSearchParams({ q: query, region })
    ).slice(0, 4);
    return {
      reply: products.length
        ? `Znalazłem ${products.length} pasujące oferty w katalogu demonstracyjnym.`
        : 'Nie znalazłem dokładnego dopasowania. Spróbuj podać markę lub kategorię.',
      results: products,
      total: products.length,
      assistantMode: 'local',
      catalogQuery: new URLSearchParams({ q: query }).toString(),
    };
  }

  if (method === 'POST' && pathname === '/marketplace/newsletter') {
    return { ok: true, demo: true };
  }
  if (method !== 'GET') {
    throw new ApiError(
      undefined,
      503,
      'STATIC_DEMO_ONLY'
    );
  }

  const catalog = await loadDemoCatalog();
  if (pathname === '/products') {
    const items = filterDemoProducts(catalog, params);
    if (params.get('view') === 'cards') {
      const limit = Number(params.get('limit')) || 12;
      const offset = Number(params.get('offset')) || 0;
      return { items: items.slice(offset, offset + limit).map((item) => ({ ...item, images: (item.images || []).slice(0, 1), description: '' })), total: items.length, limit, offset };
    }
    return items;
  }
  if (pathname === '/products/model') {
    const offers = filterDemoProducts(catalog, params).filter(
      (item) => item.brand === params.get('brand') && item.model === params.get('model')
    );
    if (!offers.length) throw new ApiError(undefined, 404, 'MODEL_NOT_FOUND');
    return modelSummary(offers);
  }
  if (/^\/products\/[^/]+\/related$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2]);
    const current = catalog.find((item) => item.id === id);
    if (!current) return [];
    return catalog
      .filter((item) => item.id !== id && (item.category === current.category || item.brand === current.brand))
      .slice(0, 8);
  }
  if (/^\/products\/[^/]+$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[2]);
    const product = catalog.find((item) => item.id === id);
    if (!product) throw new ApiError(undefined, 404, 'PRODUCT_NOT_FOUND');
    return product;
  }
  if (pathname === '/marketplace/questions') return [];
  if (pathname === '/health') return { status: 'demo', service: 'nashary-pages' };
  throw new ApiError(
    undefined,
    503,
    'STATIC_DEMO_ONLY'
  );
}

export async function api(path, options = {}) {
  if (isStaticDemo) return staticDemoApi(path, options);

  const credentialsRequest = path === '/auth/login' || path === '/auth/register';
  const token = credentialsRequest ? null : safeStorage.getItem('nashary-token');
  const headers = new Headers(options.headers || {});
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const { timeoutMs, ...fetchOptions } = options;
  const limit = timeoutMs || (path.startsWith('/auth/') ? 45000 : /device-specs|assistant|products\/import/.test(path) ? 90000 : 30000);
  let response, payload;
  try {
    ({ response, payload } = await requestWithTimeout(`${apiBase}${path}`, { ...fetchOptions, headers }, limit));
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(undefined, 0, error.code === 'REQUEST_TIMEOUT' ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR');
  }
  if (response.ok && response.status !== 204 && payload === null) throw new ApiError(undefined, response.status, 'INVALID_RESPONSE');
  if (!response.ok) {
    if (response.status === 401 && clearStoredSession(token)) {
      window.dispatchEvent(new CustomEvent('nashary:auth-expired'));
    }
    throw new ApiError(
      (typeof payload?.error === 'string' ? payload.error : payload?.error?.message) ||
        payload?.message ||
        apiErrorMessage('REQUEST_FAILED'),
      response.status,
      payload?.code || payload?.error?.code || (response.status >= 500 ? 'SERVER_UNAVAILABLE' : undefined),
      payload?.details || payload?.error?.details
    );
  }
  return payload;
}

export function imageUrl(value) {
  if (!value) return appUrl('assets/product-placeholder.svg');
  if (/^(?:https?:|data:|blob:)/i.test(value)) return value;
  const clean = String(value).replace(/^\.\//, '');
  const artMatch = clean.match(/^\/?assets\/products\/([^/?#]+\.svg)$/);
  if (artMatch && productArtwork[`../assets/products/${artMatch[1]}`]) {
    return productArtwork[`../assets/products/${artMatch[1]}`];
  }
  if (clean.startsWith('/assets/') || clean.startsWith('assets/')) {
    return appUrl(clean.replace(/^\//, ''));
  }
  if (clean.startsWith('/') && backendOrigin) return `${backendOrigin}${clean}`;
  if (clean.startsWith('/')) return clean;
  return appUrl(clean);
}
