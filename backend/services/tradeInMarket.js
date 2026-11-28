const { getDB } = require('../db');

const comparableGrades = {
  excellent: ['A+', 'A'],
  good: ['B'],
  fair: ['C'],
  damaged: ['D'],
};

function parse(raw) {
  try { return JSON.parse(raw) || {}; }
  catch { return {}; }
}

function key(value) {
  return String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function modelKey(model, brand) {
  const value = key(model);
  const prefix = key(brand);
  return prefix && value.startsWith(prefix) && value.length > prefix.length ? value.slice(prefix.length) : value;
}

function storageKey(value) {
  const match = String(value || '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(GB|TB|ГБ|ТБ)$/iu);
  if (!match) return null;
  const magnitude = Number(match[1].replace(',', '.'));
  return magnitude > 0 ? magnitude * (/^(TB|ТБ)$/iu.test(match[2]) ? 1024 : 1) : null;
}

function splitModelStorage(value) {
  const match = value.match(/^(.+?)\s+(\d+(?:[.,]\d+)?\s*(?:GB|TB|ГБ|ТБ))$/iu);
  return match ? { model: match[1].trim(), storage: match[2] } : { model: value, storage: '' };
}

async function marketEstimate({
  category, brand, model, storage, region, currency, condition,
  listingCondition = 'used', excludeId = '', configuration = {}, marketVersion,
}) {
  const rows = await getDB().prepare(`
    SELECT p.id,p.title,p.brand,p.model,p.priceCents,p.specs,p.deviceDetails,p.supplyDetails
    FROM products p LEFT JOIN users u ON u.id = p.createdBy
    WHERE p.region = @region AND p.currency = @currency AND p.category = @category COLLATE NOCASE
      AND p.brand = @brand COLLATE NOCASE AND p.condition = @listingCondition AND p.status = 'active'
      AND p.id != @excludeId
      AND p.moderationStatus = 'approved' AND p.stock > 0 AND p.priceCents > 0
      AND p.id NOT LIKE 'demo-%' AND (u.accountStatus IS NULL OR u.accountStatus = 'active')
    ORDER BY p.createdAt DESC LIMIT 500
  `).all({ category, brand, region, currency, listingCondition, excludeId });
  const requestedModel = modelKey(model, brand);
  const requestedStorage = storageKey(storage);
  const grades = comparableGrades[condition] || [];
  const offers = rows.flatMap((row) => {
    const device = parse(row.deviceDetails);
    const supply = parse(row.supplyDetails);
    if (!requestedModel || ![modelKey(row.model, row.brand), key(device.productCode), key(supply.sku)].includes(requestedModel)) return [];
    if (supply.availability && supply.availability !== 'in_stock') return [];
    if (marketVersion && key(supply.marketVersion) !== key(marketVersion)) return [];
    const specs = parse(row.specs);
    if (Object.entries(configuration).some(([field, value]) => value && key(specs[field]) !== key(value))) return [];
    if (requestedStorage && storageKey(specs.storage) !== requestedStorage) return [];
    return [{ id: row.id, title: row.title, price: row.priceCents / 100, grade: device.grade || null, sameCondition: listingCondition === 'new' || grades.includes(device.grade) }];
  });
  const matched = offers.filter((offer) => offer.sameCondition).sort((a, b) => a.price - b.price);
  const comparables = [...matched, ...offers.filter((offer) => !offer.sameCondition)].slice(0, 4);
  const count = matched.length;
  if (count < 2) return { status: 'insufficient_data', estimate: null, range: null, count, comparables };
  const middle = Math.floor(count / 2);
  const estimate = count % 2 ? matched[middle].price : (matched[middle - 1].price + matched[middle].price) / 2;
  return {
    status: 'market_estimate',
    estimate: Math.round(estimate * 100) / 100,
    range: { min: matched[0].price, max: matched[count - 1].price },
    count,
    comparables,
  };
}

module.exports = { marketEstimate, storageKey, splitModelStorage, comparableGrades };
