const { AppError } = require('./errors');
const { CONDITIONS, REGIONS } = require('./validation');

const specKeys = [
  'screen',
  'processor',
  'ram',
  'storage',
  'gpu',
  'os',
  'platform',
  'resolution',
  'refreshRate',
  'connectivity',
  'accessoryType',
  'audioType',
  'color',
  'displayType',
  'battery',
  'charging',
  'mainCamera',
  'frontCamera',
  'cameraFeatures',
  'features',
  'sim',
  'wifi',
  'bluetooth',
  'displayFeatures',
  'ramType',
  'weight',
];

const savedFilterKeys = new Set([
  'q', 'search', 'category', 'condition', 'grade', 'brand', 'model', 'location',
  'sellerType', 'delivery', 'warranty', 'negotiable', 'urgent', 'verified',
  'minPrice', 'maxPrice', 'inStock', ...specKeys,
]);

function savedSearchQuery(query) {
  return Object.fromEntries(Object.entries(query || {})
    .filter(([key, value]) => savedFilterKeys.has(key) && ['string', 'number', 'boolean'].includes(typeof value))
    .map(([key, value]) => [key, String(value)]));
}

function optionalQueryString(query, field, maxLength) {
  if (query[field] === undefined || query[field] === '') return undefined;
  if (typeof query[field] !== 'string' || query[field].trim().length > maxLength) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field, message: `${field} must be a string no longer than ${maxLength} characters` },
    ]);
  }
  return query[field].trim();
}

function optionalPrice(query, field) {
  if (query[field] === undefined || query[field] === '') return undefined;
  const value = Number(query[field]);
  if (!Number.isFinite(value) || value < 0 || value > 10_000_000) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field, message: `${field} must be a valid non-negative price` },
    ]);
  }
  return value;
}

function productFilters(query) {
  const view = optionalQueryString(query, 'view', 12);
  if (view && !['cards', 'facets'].includes(view)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid catalog view');
  const integer = (field, fallback, max) => {
    if (query[field] === undefined) return fallback;
    if (typeof query[field] !== 'string' || !/^\d+$/.test(query[field]) || Number(query[field]) > max) throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${field}`);
    return Number(query[field]);
  };
  const limit = view === 'cards' ? integer('limit', 12, 48) : undefined;
  const offset = view === 'cards' ? integer('offset', 0, 1_000_000) : undefined;
  if (limit === 0 || (view !== 'cards' && (query.limit !== undefined || query.offset !== undefined))) throw new AppError(400, 'VALIDATION_ERROR', 'Pagination requires the cards view and a positive limit');
  let ids;
  if (query.ids !== undefined) {
    const raw = optionalQueryString(query, 'ids', 8200) || '';
    ids = raw ? [...new Set(raw.split(','))] : [];
    if (ids.length > 100 || ids.some((id) => !/^[a-z0-9_-]{1,80}$/i.test(id))) throw new AppError(400, 'VALIDATION_ERROR', 'Use up to 100 valid product IDs');
  }
  const condition = optionalQueryString(query, 'condition', 10);
  const sort = optionalQueryString(query, 'sort', 20) || 'newest';
  const minPrice = optionalPrice(query, 'minPrice');
  const maxPrice = optionalPrice(query, 'maxPrice');
  const region = optionalQueryString(query, 'region', 2)?.toLowerCase();
  const grade = optionalQueryString(query, 'grade', 2)?.toUpperCase();

  if (condition && !CONDITIONS.has(condition)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'condition', message: 'condition must be new or used' },
    ]);
  }
  if (region && !REGIONS.has(region)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'region', message: 'region must be pl, ua or eu' },
    ]);
  }
  if (grade && !['N', 'A', 'B', 'C', 'D'].includes(grade)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'grade', message: 'grade must be N, A, B, C or D' },
    ]);
  }
  if (
    ![
      'newest',
      'oldest',
      'price_asc',
      'price_desc',
      'rating_desc',
      'stock_desc',
      'title_asc',
    ].includes(sort)
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'sort', message: 'Unsupported sort value' },
    ]);
  }
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'minPrice', message: 'minPrice must not exceed maxPrice' },
    ]);
  }
  if (query.inStock !== undefined && !['true', 'false', '1', '0'].includes(query.inStock)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'inStock', message: 'inStock must be true, false, 1 or 0' },
    ]);
  }

  const specs = {};
  for (const key of specKeys) {
    const value = optionalQueryString(query, key, 80);
    if (value) specs[key] = value;
  }

  return {
    projection: view,
    limit,
    offset,
    ids,
    q: optionalQueryString(query, 'q', 100) || optionalQueryString(query, 'search', 100),
    category: optionalQueryString(query, 'category', 60),
    condition,
    grade,
    brand: optionalQueryString(query, 'brand', 60),
    model: optionalQueryString(query, 'model', 100),
    location: optionalQueryString(query, 'location', 80),
    sellerType: optionalQueryString(query, 'sellerType', 12),
    delivery: optionalQueryString(query, 'delivery', 12),
    warranty: optionalQueryString(query, 'warranty', 20),
    negotiable: query.negotiable === 'true' || query.negotiable === '1',
    urgent: query.urgent === 'true' || query.urgent === '1',
    verified: query.verified === 'true' || query.verified === '1',
    region,
    minPrice,
    maxPrice,
    inStock: query.inStock === 'true' || query.inStock === '1',
    sort,
    specs,
  };
}

module.exports = { optionalQueryString, productFilters, savedSearchQuery };
