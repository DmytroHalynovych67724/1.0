const fs = require('node:fs/promises');
const path = require('node:path');
const { verifyBackup } = require('./databaseBackup');

const DAY = 24 * 60 * 60 * 1000;
const MANIFEST_SUFFIX = '.manifest.json';

async function inventoryBackups(directory, { days, now = Date.now() }) {
  if (!Number.isInteger(days) || days < 1 || days > 3650 || !Number.isFinite(now)) {
    throw new Error('Provide a retention period in whole days from 1 to 3650');
  }
  const cutoff = now - days * DAY;
  const copies = [];
  const verified = [];
  const files = await fs.readdir(directory, { withFileTypes: true });
  const targets = new Set(files.filter(file => file.isFile()).map(file => file.name));
  const names = new Set();
  for (const { name } of files) {
    if (name.endsWith('.sqlite')) names.add(name);
    if (name.endsWith('.sqlite' + MANIFEST_SUFFIX)) names.add(name.slice(0, -MANIFEST_SUFFIX.length));
  }

  for (const file of [...names].sort()) {
    const manifest = file + MANIFEST_SUFFIX;
    const entry = { file, status: 'unverified' };
    copies.push(entry);
    if (!targets.has(file) || !targets.has(manifest)) {
      entry.issue = targets.has(file) ? 'MANIFEST_MISSING' : 'SNAPSHOT_MISSING';
      continue;
    }
    try {
      const result = await verifyBackup(path.join(directory, file), { requireManifest: true });
      const created = Date.parse(result.createdAt);
      if (!Number.isFinite(created) || created > now || !['sqlite', 'turso'].includes(result.provider)) {
        entry.issue = 'INVALID_MANIFEST_METADATA';
        continue;
      }
      entry.createdAt = new Date(created).toISOString();
      entry.provider = result.provider;
      entry.status = created < cutoff ? 'past_retention' : 'current';
      verified.push(entry);
    } catch (error) {
      entry.issue = error.code || error.name;
    }
  }

  verified.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latestVerified = {};
  for (const copy of verified) {
    if (!latestVerified[copy.provider]) latestVerified[copy.provider] = copy.file;
  }
  return { days, cutoff: new Date(cutoff).toISOString(), latestVerified, copies };
}

module.exports = { inventoryBackups };
