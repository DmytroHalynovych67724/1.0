const assert = require('node:assert/strict');

function deploymentUrl(value) {
  const url = new URL(value);
  assert.ok(['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash,
    'Use a deployment URL without credentials, query parameters or a fragment');
  url.pathname = url.pathname.replace(/\/+$/, '') + '/';
  return url;
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(60000) });
  assert.ok(response.ok, `${options.method || "GET"} ${url.pathname} returned HTTP ${response.status}`);
  return response;
}

function headerEntries(response, name) {
  return (response.headers.get(name) || '').toLowerCase().split(',').map(value => value.trim());
}

async function main() {
  const [siteAddress, apiAddress, expectedCommit] = process.argv.slice(2);
  assert.ok(siteAddress && apiAddress, 'Usage: npm run check:release -- <site-url> <backend-url> [backend-git-sha]');
  assert.ok(!expectedCommit || /^[a-f0-9]{7,40}$/i.test(expectedCommit), 'The expected backend commit must be a Git SHA');
  const site = deploymentUrl(siteAddress);
  const api = deploymentUrl(apiAddress);
  if (!api.pathname.endsWith('/api/')) api.pathname += 'api/';

  const [home, healthResponse] = await Promise.all([
    request(site),
    request(new URL('health?details=1', api)),
  ]);
  assert.match(home.headers.get('content-type') || '', /text\/html/i, 'The storefront did not serve HTML');
  const html = await home.text();
  const entryTag = html.match(/<script\b(?=[^>]*\btype=["']module["'])[^>]*>/i)?.[0];
  const entryPath = entryTag?.match(/\bsrc=["']([^"']+)["']/i)?.[1];
  assert.ok(entryPath, 'The storefront HTML has no JavaScript entry');
  const entry = new URL(entryPath, home.url);
  assert.equal(entry.origin, site.origin, 'The JavaScript entry belongs to a different origin');
  const health = await healthResponse.json();
  assert.equal(health.status, 'ok', 'The backend did not report a healthy status');

  const [bundle, catalogResponse] = await Promise.all([
    request(entry),
    request(new URL('products?view=cards&limit=1&region=pl', api), { headers: { Origin: site.origin } }),
  ]);
  assert.match(bundle.headers.get('content-type') || '', /javascript/i, 'The entry did not serve JavaScript');
  if (site.origin !== api.origin) {
    const apiAddressInBuild = api.href.slice(0, -'/api/'.length);
    assert.ok((await bundle.text()).includes(apiAddressInBuild), 'The storefront is configured for a different backend');
    const allowedOrigin = catalogResponse.headers.get('access-control-allow-origin');
    assert.ok(allowedOrigin === site.origin || allowedOrigin === '*', 'The backend does not allow browser requests from the storefront');
    const preflight = await request(new URL('auth/login', api), {
      method: 'OPTIONS',
      headers: {
        Origin: site.origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    });
    const origin = preflight.headers.get('access-control-allow-origin');
    assert.ok(origin === site.origin || origin === '*', 'The browser login preflight does not allow the site origin');
    assert.ok(headerEntries(preflight, 'access-control-allow-methods').includes('post'), 'Login preflight is missing POST');
    for (const header of ['authorization', 'content-type']) {
      assert.ok(headerEntries(preflight, 'access-control-allow-headers').includes(header), `Login preflight is missing the ${header} header`);
    }
  } else {
    await bundle.body?.cancel();
  }

  const catalog = await catalogResponse.json();
  assert.ok(Array.isArray(catalog.items) && Number.isInteger(catalog.total), 'The backend catalog did not return a paginated result');
  if (expectedCommit) {
    assert.ok(health.commit?.toLowerCase().startsWith(expectedCommit.toLowerCase()), 'The backend has not reported the expected commit');
  }

  console.log(`Storefront OK: ${entry.pathname}`);
  console.log(`API OK: ${catalog.total} listings in PL; database ${health.database || "unknown"}; backend commit ${health.commit || "not reported"}`);
}

main().catch((error) => {
  console.error(`Release check failed: ${error.message}`);
  process.exitCode = 1;
});
