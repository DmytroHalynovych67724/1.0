const { comparableGrades, marketEstimate, splitModelStorage, storageKey } = require('./tradeInMarket');
const { requestGroqReply } = require('./groqAssistant');

const checks = ['condition', 'configuration', 'warranty', 'completeness', 'photos'];

async function assessListingPrice(product, language) {
  const model = splitModelStorage(product.model || '');
  const condition = Object.keys(comparableGrades).find((grade) =>
    comparableGrades[grade].includes(product.deviceDetails?.grade)
  );
  const storage = storageKey(product.specs?.storage) ? product.specs.storage : model.storage;
  const fields = ['ram', 'processor', 'gpu', 'graphics'];
  if (!storageKey(storage)) fields.push('storage');
  const configuration = Object.fromEntries(fields.map((field) => [field, product.specs?.[field]]));
  const market = await marketEstimate({
    category: product.category, brand: product.brand, model: model.model, storage,
    region: product.region, currency: product.currency, condition,
    listingCondition: product.condition, excludeId: product.id, configuration,
    marketVersion: product.supplyDetails?.marketVersion,
  });
  const { range, count } = market;
  let verdict = 'insufficient';
  if (range) {
    if (product.price < range.min) verdict = 'below';
    else if (product.price > range.max) verdict = 'above';
    else verdict = 'within';
  }
  const query = [
    'Choose one pre-purchase check for a consumer electronics listing.',
    'Do not decide its price; use the supplied server comparison only as context.',
    'Set intent to advice and reply to exactly one of these keys: ' + checks.join(', ') + '.',
    'Category: ' + product.category + '. Listing type: ' + product.condition + '. Comparison: ' + verdict + '.',
  ].join(' ');
  const advice = await requestGroqReply({ query, language, region: product.region, timeoutMs: 4000 });
  const aiChoice = advice?.inScope && advice.intent === 'advice' && checks.includes(advice.reply) ? advice.reply : null;
  return {
    verdict, count, range, currency: product.currency,
    comparables: market.comparables.filter((offer) => offer.sameCondition),
    check: aiChoice || (product.condition === 'used' ? 'condition' : 'warranty'),
    assistant: aiChoice ? 'groq' : 'local',
  };
}

module.exports = { assessListingPrice };
