const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const { getDatabaseInfo } = require('../db');
const { AppError, asyncHandler } = require('../utils/errors');

const router = express.Router();
const original = /^\/[a-f0-9]{64}\.(?:jpeg|png|gif|webp)$/;
const thumbnail = /^\/thumbnails\/[a-f0-9]{64}\.webp$/;
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

router.get(/.*/, asyncHandler(async (req, res) => {
  const local = process.env.NODE_ENV === 'test' ? req.app.locals.localCatalogMedia : process.env.LOCAL_CATALOG_MEDIA_DIRECTORY;
  const missing = () => new AppError(404, 'MEDIA_NOT_FOUND', 'Photo not found');
  if (!local || !['development', 'test'].includes(process.env.NODE_ENV) ||
      !loopback.has(req.socket.remoteAddress) || getDatabaseInfo().provider !== 'sqlite' ||
      (!original.test(req.path) && !thumbnail.test(req.path))) throw missing();

  let file;
  try {
    const directory = await fs.realpath(local);
    const requested = path.join(directory, req.path.slice(1));
    file = await fs.realpath(requested);
    const expected = path.dirname(requested);
    if (path.dirname(file) !== expected || file !== requested || !(await fs.stat(file)).isFile()) throw missing();
  } catch {
    throw missing();
  }
  return res.sendFile(file, { maxAge: 3600000, cacheControl: true });
}));

module.exports = router;
