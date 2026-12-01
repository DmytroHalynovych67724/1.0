const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { exportListingPhotos } = require('../scripts/export-listing-photos');

test('exports inline photo files once and keeps image positions without rewriting the snapshot', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nashary-photo-export-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const dbPath = path.join(folder, 'snapshot.sqlite');
  const db = new Database(dbPath);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=';
  const picture = 'data:image/png;base64,' + png;
  db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, images TEXT NOT NULL)');
  const insert = db.prepare('INSERT INTO products VALUES (?, ?)');
  insert.run('one', JSON.stringify(['https://example.test/other.jpg', picture, 'data:image/png;base64,SGVsbG8=']));
  insert.run('two', JSON.stringify([picture]));
  db.close();

  const before = fs.readFileSync(dbPath);
  const output = path.join(folder, 'export');
  const stats = exportListingPhotos(dbPath, output);
  assert.deepEqual(stats, { files: 1, references: 2, skipped: 1 });

  const manifest = JSON.parse(fs.readFileSync(path.join(output, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.photos.map(row => [row.productId, row.position]), [['one', 1], ['two', 0]]);
  assert.equal(manifest.photos[0].file, manifest.photos[1].file);
  assert.deepEqual(fs.readFileSync(path.join(output, manifest.photos[0].file)), Buffer.from(png, 'base64'));
  assert.deepEqual(fs.readFileSync(dbPath), before);
  assert.throws(() => exportListingPhotos(dbPath, output), /exist/i);
});
