const fs = require('node:fs');
const path = require('node:path');
const { exportDemoProducts } = require('../backend/seed');
const { showcaseProducts } = require('../backend/services/showcase');
const { SHOWCASE_IDS } = require('../backend/utils/catalog');

const output = path.resolve(process.argv[2] || 'frontend/dist/demo-products.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
const products = [...exportDemoProducts().filter((product) => SHOWCASE_IDS.includes(product.id)), ...showcaseProducts()]
  .map((product) => ({ ...product, images:product.images.map(image=>image.replace('photo-1695048133142-1a20484d2569','photo-1511707171634-5f897ff02aa9')), isDemo:true, sellerVerified:false }));
fs.writeFileSync(output, `${JSON.stringify(products, null, 2)}\n`, 'utf8');
console.log(`Exported ${products.length} demo products to ${output}`);
