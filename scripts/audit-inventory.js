const path = require('node:path');
const { createLocalDatabase } = require('../backend/database-client');
const { codeKey, inventoryParameters } = require('../backend/utils/inventoryCodes');

function summarizeInventory(products) {
  const report = {
    total: products.length,
    missingModel: [],
    missingImages: [],
    embeddedPhotos: 0,
    embeddedPhotoTextBytes: 0,
    missingNewSku: [],
    missingLaptopProductCode: [],
    invalidJson: [],
    inventoryConflicts: [],
    conflictingModelNames: [],
  };
  const stockKeys = new Map();
  const modelCodes = new Map();

  for (const product of products) {
    const { id, brand, model, category, condition, status, region } = product;
    const invalid = new Set();
    const readJson = (field, empty) => {
      try {
        const value = JSON.parse(product[field]);
        const valid = Array.isArray(empty)
          ? Array.isArray(value)
          : value && typeof value === 'object' && !Array.isArray(value);
        if (!valid) throw new TypeError('Unexpected JSON shape');
        return value;
      } catch {
        invalid.add(field);
        return empty;
      }
    };

    const supplyDetails = readJson('supplyDetails', {});
    const device = readJson('deviceDetails', {});
    const images = readJson('images', []);
    const manufacturerCode = codeKey(device.productCode);
    const modelName = codeKey(model);
    const brandName = codeKey(brand);

    if (invalid.size) report.invalidJson.push(id);
    if (!brandName || !modelName) report.missingModel.push(id);
    if (!images.some(image => typeof image === 'string' && image.trim())) report.missingImages.push(id);
    for (const image of images) if (typeof image === 'string' && /^data:image\/[^;]+;base64,/i.test(image)) {
      report.embeddedPhotos += 1;
      report.embeddedPhotoTextBytes += Buffer.byteLength(image);
    }
    if (condition === 'new' && status !== 'sold' && !codeKey(supplyDetails.sku)) report.missingNewSku.push(id);
    if (category === 'Laptopy' && !manufacturerCode) report.missingLaptopProductCode.push(id);

    const inventory = inventoryParameters({ ...product, supplyDetails });
    if (inventory.inventoryCheck) {
      const key = JSON.stringify([inventory.inventoryOwner, region, inventory.inventorySku, inventory.inventoryBatch]);
      if (!stockKeys.has(key)) stockKeys.set(key, []);
      stockKeys.get(key).push(id);
    }
    if (brandName && modelName && manufacturerCode) {
      const key = JSON.stringify([brandName, manufacturerCode]);
      if (!modelCodes.has(key)) modelCodes.set(key, []);
      modelCodes.get(key).push({ id, modelName });
    }
  }

  report.inventoryConflicts = [...stockKeys.values()].filter(ids => ids.length > 1);
  report.conflictingModelNames = [...modelCodes.values()]
    .filter(group => new Set(group.map(row => row.modelName)).size > 1)
    .map(group => group.map(row => row.id));
  return report;
}

async function main() {
  const [flag, file, ...extra] = process.argv.slice(2);
  if (flag !== '--file' || !file || extra.length) {
    throw new Error('Usage: node scripts/audit-inventory.js --file <local SQLite file>');
  }
  const database = createLocalDatabase(path.resolve(file), { readonly: true, fileMustExist: true });
  try {
    const products = await database.prepare(
      'SELECT id, createdBy, region, category, brand, model, condition, status, supplyDetails, deviceDetails, images FROM products ORDER BY id'
    ).all();
    console.log(JSON.stringify(summarizeInventory(products), null, 2));
  } finally {
    await database.close();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { summarizeInventory };
