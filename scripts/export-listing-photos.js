const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const signatures = {
  png: data => data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
  jpeg: data => data.subarray(0, 3).toString('hex') === 'ffd8ff',
  gif: data => /^GIF8[79]a$/.test(data.subarray(0, 6).toString('ascii')),
  webp: data => data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP',
};

function decodePhoto(value) {
  const match = /^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(value);
  if (!match || match[2].length > 12000000) return null;
  const type = match[1].toLowerCase().replace(/^jpg$/, 'jpeg');
  const encoded = match[2].replace(/\s/g, '');
  const data = Buffer.from(encoded, 'base64');
  if (data.toString('base64') !== encoded || !signatures[type](data)) return null;
  return { data, type };
}

function privateOutput(outputPath) {
  const absolute = path.resolve(outputPath);
  const target = path.join(fs.realpathSync(path.dirname(absolute)), path.basename(absolute));
  const relative = path.relative(fs.realpathSync(path.resolve(__dirname, '..')), target);
  const outside = path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep);
  if (!outside && !relative.toLowerCase().startsWith('backups' + path.sep)) {
    throw new Error('Use a private folder outside the repository or inside backups');
  }
  return target;
}

function exportListingPhotos(source, outputPath) {
  const output = privateOutput(outputPath);
  const db = new Database(source, { readonly: true, fileMustExist: true });
  const photos = [];
  const written = new Set();
  let skipped = 0;
  try {
    fs.mkdirSync(output, { mode: 0o700 });
    for (const { id, images } of db.prepare('SELECT id, images FROM products ORDER BY id').iterate()) {
      let list;
      try {
        list = JSON.parse(images);
      } catch {
        skipped += 1;
        continue;
      }
      if (!Array.isArray(list)) {
        skipped += 1;
        continue;
      }
      for (const [position, value] of list.entries()) {
        if (typeof value !== 'string' || !/^data:image\//i.test(value)) continue;
        const photo = decodePhoto(value);
        if (!photo) {
          skipped += 1;
          continue;
        }
        const sha256 = crypto.createHash('sha256').update(photo.data).digest('hex');
        const file = sha256 + '.' + photo.type;
        if (!written.has(file)) {
          fs.writeFileSync(path.join(output, file), photo.data, { flag: 'wx', mode: 0o600 });
          written.add(file);
        }
        photos.push({ productId: id, position, file, sha256, bytes: photo.data.length });
      }
    }
    fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({ version: 1, photos }, null, 2), { flag: 'wx', mode: 0o600 });
  } finally {
    db.close();
  }
  return { files: written.size, references: photos.length, skipped };
}

if (require.main === module) {
  const [source, output, ...extra] = process.argv.slice(2);
  try {
    if (!source || !output || extra.length) throw new Error('Usage: node scripts/export-listing-photos.js <SQLite snapshot> <new private directory>');
    console.log(JSON.stringify(exportListingPhotos(source, output)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { decodePhoto, exportListingPhotos, privateOutput };
