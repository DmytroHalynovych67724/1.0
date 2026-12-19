import { batteryState, conditionCopy, defectsState } from './deviceCondition.mjs';
import { specLabels } from './specLabels.mjs';

export function previewFacts(product, language) {
  const rows = [];
  if (product.condition === 'used') {
    const details = product.deviceDetails || {};
    const c = conditionCopy[language] || conditionCopy.pl;
    const health = details.batteryHealth;
    if (batteryState(details) === 'reported' && Number.isInteger(health) && health >= 0 && health <= 100) {
      rows.push([c.battery, health + '%']);
    } else if (details.batteryRuntime?.trim()) {
      rows.push([c.batteryRuntime, details.batteryRuntime]);
    }
    if (details.completeness?.trim()) rows.push([c.completeness, details.completeness]);
    const defects = defectsState(details);
    if (defects === 'none') rows.push([c.defects, c.none]);
    if (defects === 'reported' && details.defects?.trim()) rows.push([c.defects, details.defects]);
    if (details.body?.trim()) rows.push([c.body, details.body]);
    else if (details.display?.trim()) rows.push([c.display, details.display]);
  }
  if (product.condition === 'used' && rows.length < 3 && product.description?.trim()) {
    const text = product.description.trim().replace(/\s+/g, ' ');
    const labels = { uk: 'Опис продавця', pl: 'Opis sprzedawcy', en: 'Seller description' };
    rows.push([labels[language] || labels.pl, text.length > 155 ? text.slice(0, 152).trimEnd() + '…' : text, 'description']);
  }
  const specs = product.specs || {};
  const priority = ['screen', 'storage', 'processor', 'ram', 'gpu', 'battery', 'connectivity'];
  for (const key of new Set([...priority, ...Object.keys(specs)])) {
    if (rows.length >= 4) break;
    const label = specLabels[key]?.[language];
    const value = specs[key];
    if (label && !/sku|article|partNumber/i.test(key) && ['string', 'number'].includes(typeof value) && String(value).trim()) {
      rows.push([label, value]);
    }
  }
  return rows;
}
