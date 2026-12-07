const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { backupDatabase, verifyBackup } = require('../backend/utils/databaseBackup');
const { decodePhoto, privateOutput } = require('./export-listing-photos');

const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const photoKey = (id, position) => JSON.stringify([id, position]);

function checkedReferences(archive) {
  const manifest = JSON.parse(fs.readFileSync(path.join(archive, 'manifest.json'), 'utf8'));
  if (manifest.version !== 1 || !Array.isArray(manifest.photos)) throw new Error('Unsupported photo manifest');

  const entries = new Map();
  const checked = new Set();
  for (const photo of manifest.photos) {
    if (typeof photo?.productId !== 'string' || !Number.isSafeInteger(photo.position) || photo.position < 0 ||
        typeof photo.file !== 'string' || !/^[a-f0-9]{64}\.(jpeg|png|gif|webp)$/.test(photo.file) ||
        photo.sha256 !== photo.file.split('.')[0] || !Number.isSafeInteger(photo.bytes) ||
        photo.bytes < 1 || photo.bytes > 9000000) throw new Error('Invalid photo manifest entry');

    const key = photoKey(photo.productId, photo.position);
    if (entries.has(key)) throw new Error('Duplicate photo manifest position');
    if (!checked.has(photo.file)) {
      const file = path.join(archive, photo.file);
      const info = fs.lstatSync(file);
      if (!info.isFile() || info.size !== photo.bytes || sha256(fs.readFileSync(file)) !== photo.sha256) {
        throw new Error('Photo checksum mismatch: ' + photo.file);
      }
      checked.add(photo.file);
    }
    entries.set(key, photo);
  }
  return entries;
}

function* productPhotoRows(db) {
  const first = db.prepare('SELECT id, images FROM products ORDER BY id LIMIT 16');
  const next = db.prepare('SELECT id, images FROM products WHERE id > ? ORDER BY id LIMIT 16');
  let rows = first.all();
  while (rows.length) {
    yield* rows;
    rows = next.all(rows[rows.length - 1].id);
  }
}

function replacePhotoLinks(db, entries, base) {
  const update = db.prepare('UPDATE products SET images = ? WHERE id = ?');
  let listings = 0;
  let replaced = 0;
  for (const { id, images } of productPhotoRows(db)) {
    let list;
    try {
      list = JSON.parse(images);
    } catch {
      continue;
    }
    if (!Array.isArray(list)) continue;
    let changed = false;
    const updated = list.map((value, position) => {
      if (typeof value !== 'string' || !/^data:image\//i.test(value)) return value;
      const decoded = decodePhoto(value);
      if (!decoded) return value;
      const key = photoKey(id, position);
      const photo = entries.get(key);
      if (!photo || photo.file !== sha256(decoded.data) + '.' + decoded.type || photo.bytes !== decoded.data.length) {
        throw new Error('Photo manifest does not match the snapshot');
      }
      entries.delete(key);
      changed = true;
      replaced += 1;
      return new URL(photo.file, base).href;
    });
    if (changed) {
      update.run(JSON.stringify(updated), id);
      listings += 1;
    }
  }
  if (entries.size) throw new Error('Photo manifest contains positions absent from the snapshot');
  return { listings, replaced };
}

async function migrateListingPhotos({ input, archive, output, baseUrl }) {
  const base = new URL(baseUrl);
  const localHttp = base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if ((base.protocol !== 'https:' && !localHttp) || base.username || base.password || base.search || base.hash) {
    throw new Error('Provide an HTTPS or loopback HTTP asset directory without credentials, query or fragment');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const destination = privateOutput(output);
  if (fs.existsSync(destination) || fs.existsSync(destination + '.manifest.json')) {
    throw new Error('BACKUP_ALREADY_EXISTS');
  }

  const original = await verifyBackup(input, { requireManifest: true });
  const entries = checkedReferences(archive);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nashary-migrate-photos-'));
  const staging = path.join(folder, 'staging.sqlite');
  try {
    fs.copyFileSync(original.filename, staging, fs.constants.COPYFILE_EXCL);
    if ((await verifyBackup(staging)).sha256 !== original.sha256) throw new Error('Snapshot changed during copy');
    const db = new Database(staging, { fileMustExist: true });
    try {
      const result = db.transaction(() => replacePhotoLinks(db, entries, base)).immediate();
      await backupDatabase({ kind: 'sqlite', backup: filename => db.backup(filename) }, destination);
      return result;
    } finally {
      db.close();
    }
  } finally {
    for (const suffix of ['', '-wal', '-shm', '-journal']) fs.rmSync(staging + suffix, { force: true });
    fs.rmdirSync(folder);
  }
}

if (require.main === module) {
  const [input, archive, output, baseUrl, ...extra] = process.argv.slice(2);
  if (!baseUrl || extra.length) {
    console.error('Usage: node scripts/migrate-listing-photos.js <snapshot> <archive> <new snapshot> <HTTPS asset directory>');
    process.exitCode = 1;
  } else {
    migrateListingPhotos({ input, archive, output, baseUrl })
      .then(result => console.log(JSON.stringify(result)))
      .catch(error => {
        console.error(error.message);
        process.exitCode = 1;
      });
  }
}

module.exports = { migrateListingPhotos };
