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

test('migration verifies the exported photos and creates a separate restorable snapshot', async t => {
  const { migrateListingPhotos } = require('../scripts/migrate-listing-photos');
  const { backupDatabase, verifyBackup } = require('../backend/utils/databaseBackup');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nashary-photo-migration-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const db = new Database(':memory:');
  const input = path.join(folder, 'source.sqlite');
  const archive = path.join(folder, 'archive');
  const output = path.join(folder, 'preview.sqlite');
  const cover = 'https://example.test/cover.jpg';
  const picture = 'data:image/png;base64,iVBORw0KGgo=';
  db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, images TEXT NOT NULL)');
  const rows = [cover, picture, picture];
  db.prepare('INSERT INTO products VALUES (?, ?)').run('phone', JSON.stringify(rows));
  await backupDatabase({ kind: 'sqlite', backup: filename => db.backup(filename) }, input);
  db.close();
  const before = fs.readFileSync(input);
  exportListingPhotos(input, archive);
  const manifestPath = path.join(archive, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath));
  const options = { input, archive, output, baseUrl: 'https://media.example.test/catalog' };

  const photoFile = path.join(archive, manifest.photos[0].file);
  const originalPhoto = fs.readFileSync(photoFile);
  fs.writeFileSync(photoFile, 'mismatched content');
  await assert.rejects(migrateListingPhotos(options), /checksum/i);
  assert.equal(fs.existsSync(output), false);
  fs.writeFileSync(photoFile, originalPhoto);
  fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, photos: manifest.photos.slice(1) }));
  await assert.rejects(migrateListingPhotos(options), /manifest does not match/i);
  assert.equal(fs.existsSync(output), false);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));

  assert.deepEqual(await migrateListingPhotos(options), { listings: 1, replaced: 2 });
  const result = await verifyBackup(output, { requireManifest: true });
  assert.equal(result.integrity, 'ok');
  const preview = new Database(output, { readonly: true });
  const expected = 'https://media.example.test/catalog/' + manifest.photos[0].file;
  assert.deepEqual(JSON.parse(preview.prepare('SELECT images FROM products').get().images), [cover, expected, expected]);
  preview.close();
  assert.deepEqual(fs.readFileSync(input), before);
  await assert.rejects(migrateListingPhotos(options), /already_exists/i);
});
