const test = require('node:test');
const assert = require('node:assert/strict');

test('catalog sections enforce condition while keeping the region and useful filters', async () => {
  const { sectionQuery, sectionPath, legacySectionRedirect } = await import('../frontend/src/catalogSections.mjs');
  const used = sectionQuery('condition=new&brand=Apple&q=phone&region=ua', 'used', 'pl');
  assert.equal(used.get('condition'), 'used');
  assert.equal(used.get('region'), 'pl');
  assert.equal(used.get('brand'), 'Apple');
  assert.equal(used.get('q'), 'phone');
  assert.equal(sectionQuery('condition=used', 'new', 'ua').get('condition'), 'new');
  assert.equal(sectionQuery('', null, 'eu').has('condition'), false);
  assert.equal(sectionPath('used'), '/marketplace');
  assert.equal(sectionPath('new'), '/catalog');
  assert.equal(legacySectionRedirect('condition=used&brand=Apple'), '/marketplace?brand=Apple');
  assert.equal(legacySectionRedirect('condition=new'), null);
});


test('facet requests are stable across option and sort changes', async () => {
  const { facetQuery } = await import('../frontend/src/catalogSections.mjs');
  const before = facetQuery('q=iPhone&category=Smartfony&brand=Apple&sort=price_asc&storage=256+GB', 'used', 'pl');
  const after = facetQuery('storage=128+GB&sort=newest&category=Smartfony&grade=A&q=iPhone', 'used', 'pl');
  assert.equal(after.toString(), before.toString());
  assert.equal(after.toString(), 'category=Smartfony&condition=used&q=iPhone&region=pl&view=facets');
  assert.notEqual(facetQuery('q=iPhone', 'used', 'ua').toString(), before.toString());
});

test('global search includes both conditions without carrying a stale condition', async()=>{
  const {sectionQuery,sectionPath}=await import('../frontend/src/catalogSections.mjs');
  assert.equal(sectionPath('all'),'/search');
  const search=sectionQuery('q=iPhone&condition=new&category=Smartfony','all','ua');
  assert.equal(search.has('condition'),false);assert.equal(search.get('q'),'iPhone');assert.equal(search.get('region'),'ua');
});

test('section switches keep category and search without incompatible filters', async () => {
  const { sectionLink } = await import('../frontend/src/catalogSections.mjs');
  const search = '?category=Smartfony&q=iphone+15&grade=A&condition=used&offset=12';
  assert.equal(sectionLink('new', search), '/catalog?category=Smartfony&q=iphone+15');
  assert.equal(sectionLink('used', 'category=Smartfony'), '/marketplace?category=Smartfony');
  assert.equal(sectionLink('all', 'category=Foto+%26+Video'), '/search?category=Foto+%26+Video');
  assert.equal(sectionLink('new', ''), '/catalog');
});
