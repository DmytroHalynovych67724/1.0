async function listInPostSandboxLockers(city, fetchImpl = global.fetch) {
  const name = typeof city === 'string' ? city.trim() : '';
  if (!name || name.length > 100) throw new Error('Provide a city name of up to 100 characters');

  const url = new URL('https://sandbox-api-shipx-pl.easypack24.net/v1/points');
  url.search = new URLSearchParams({
    city: name, type: 'parcel_locker', functions: 'parcel_collect', per_page: '10',
  });
  const response = await fetchImpl(url, {
    headers: { accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('InPost sandbox returned HTTP ' + response.status);
  const data = await response.json();
  if (!Array.isArray(data?.items)) throw new Error('InPost sandbox returned an unexpected response');

  return data.items
    .filter(point => typeof point?.name === 'string' && point.name &&
      point.status === 'Operating' &&
      Array.isArray(point.type) && point.type.includes('parcel_locker') &&
      Array.isArray(point.functions) && point.functions.includes('parcel_collect'))
    .map(point => ({
      code: point.name,
      address: [point.address?.line1, point.address?.line2].filter(Boolean).join(', '),
    }));
}

if (require.main === module) {
  listInPostSandboxLockers(process.argv.slice(2).join(' '))
    .then(points => console.log(JSON.stringify({ points }, null, 2)))
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
}

module.exports = { listInPostSandboxLockers };
