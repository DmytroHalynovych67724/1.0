const express = require('express');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../db');
const { requireAuth, requireModerator } = require('../middleware/auth');
const { listProducts, getProduct } = require('../models/products');
const { AppError, asyncHandler, sendError } = require('../utils/errors');
const { isPublicProduct } = require('../utils/catalog');
const { productFilters, savedSearchQuery } = require('../utils/productFilters');
const { assessListingPrice } = require('../services/listingPrice');
const { currencyForRegion, normalizeRegion } = require('../utils/regions');
const { marketEstimate, storageKey, splitModelStorage, comparableGrades } = require('../services/tradeInMarket');
const { searchCatalogWithAssistant } = require('../services/catalogAssistant');
const { enhanceAssistantResult, DEFAULT_MODEL } = require('../services/groqAssistant');

const router = express.Router();
const clean = (value, max = 120) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const parse = (value) => {
  try {
    return JSON.parse(value || '{}');
  } catch (_error) {
    return {};
  }
};

async function assistantHandler(req, res) {
  const source = req.method === 'POST' ? req.body : req.query;
  const query = clean(source?.q, 600);
  const language = ['pl', 'uk', 'en'].includes(source?.language) ? source.language : 'pl';
  const region = normalizeRegion(source?.region);
  if (query.length < 2)
    throw new AppError(400, 'VALIDATION_ERROR', 'Search request is too short');

  const catalogResult = await searchCatalogWithAssistant(query, { region, language });
  res.json(
    await enhanceAssistantResult(query, catalogResult, {
      region,
      language,
      history: req.method === 'POST' ? source?.history : [],
    })
  );
}

const assistantLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: process.env.NODE_ENV === 'test' ? 1000 : 30, standardHeaders: true, legacyHeaders: false, handler: (_req,res) => sendError(res,429,'ASSISTANT_RATE_LIMITED','Too many assistant requests; please try again later') });
router.get('/assistant/status', (_req,res) => res.json({ configured: Boolean(process.env.GROQ_API_KEY?.trim()), model: (process.env.GROQ_MODEL || DEFAULT_MODEL).trim() }));
router.get('/assistant', assistantLimiter, asyncHandler(assistantHandler));
router.post('/assistant', assistantLimiter, asyncHandler(assistantHandler));
router.post('/products/:id/price-check', assistantLimiter, asyncHandler(async (req, res) => {
  const product = await getProduct(req.params.id);
  if (!isPublicProduct(product) || product.status !== 'active' || product.isDemo || product.stock < 1) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Active listing not found');
  }
  const language = ['pl', 'uk', 'en'].includes(req.body?.language) ? req.body.language : 'pl';
  res.json(await assessListingPrice(product, language));
}));


router.post(
  '/newsletter',
  asyncHandler(async (req, res) => {
    const email = clean(req.body?.email, 160).toLowerCase();
    const language = ['pl', 'uk', 'en'].includes(req.body?.language) ? req.body.language : 'pl';
    const region = normalizeRegion(req.body?.region);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid email address');
    }
    const now = Date.now();
    await getDB()
      .prepare(
        `INSERT INTO newsletter_subscribers (email, language, region, active, createdAt, updatedAt)
    VALUES (?, ?, ?, 1, ?, ?)
    ON CONFLICT(email) DO UPDATE SET language = excluded.language, region = excluded.region,
      active = 1, updatedAt = excluded.updatedAt`
      )
      .run(email, language, region, now, now);
    res.status(201).json({ email, subscribed: true });
  })
);

router.get(
  '/searches',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rows = await getDB()
      .prepare('SELECT * FROM saved_searches WHERE userId = ? ORDER BY createdAt DESC')
      .all(req.user.id);
    const result = await Promise.all(
      rows.map(async (row) => {
        const query = parse(row.query);
        let filters;
        try {
          filters = productFilters({ ...savedSearchQuery(query), region: row.region });
        } catch (error) {
          if (error.code !== 'VALIDATION_ERROR') throw error;
          return { ...row, query, matches: null, preview: [] };
        }
        const result = await listProducts({ ...filters, projection: 'cards', limit: 3 });
        return { ...row, query, matches: result.total, preview: result.items };
      })
    );
    res.json(result);
  })
);

router.post(
  '/searches',
  requireAuth,
  asyncHandler(async (req, res) => {
    const name = clean(req.body?.name, 80);
    const region = normalizeRegion(req.body?.region);
    const query = req.body?.query && typeof req.body.query === 'object' ? req.body.query : {};
    if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'Search name is required');
    const safeQuery = savedSearchQuery(query);
    productFilters({ ...safeQuery, region });
    const item = {
      id: uuidv4(),
      userId: req.user.id,
      name,
      region,
      query: JSON.stringify(safeQuery),
      createdAt: Date.now(),
    };
    await getDB()
      .prepare(
        'INSERT INTO saved_searches (id, userId, name, region, query, createdAt) VALUES (@id, @userId, @name, @region, @query, @createdAt)'
      )
      .run(item);
    res.status(201).json({ ...item, query: safeQuery });
  })
);

router.delete(
  '/searches/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await getDB()
      .prepare('DELETE FROM saved_searches WHERE id = ? AND userId = ?')
      .run(req.params.id, req.user.id);
    if (!result.changes) throw new AppError(404, 'SEARCH_NOT_FOUND', 'Saved search not found');
    res.status(204).end();
  })
);

function priceWatchState(product, targetCents) {
  const publicListing = isPublicProduct(product) && !product.id.startsWith('demo-');
  const available = publicListing && product.status === 'active' && product.stock > 0 &&
    (product.supplyDetails?.availability || 'in_stock') === 'in_stock';
  return { publicListing, available, targetReached: available && targetCents != null && product.priceCents <= targetCents };
}

router.get(
  '/alerts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rows = await getDB()
      .prepare(
        `SELECT a.*, p.title, p.priceCents, p.oldPriceCents, p.currency, p.images, p.status, p.category,
           p.condition, p.stock, p.moderationStatus, p.supplyDetails, u.accountStatus AS sellerAccountStatus,
           CASE WHEN u.role = 'admin' OR u.canSellNew = 1 THEN 1 ELSE 0 END AS sellerCanSellNew
    FROM product_alerts a JOIN products p ON p.id = a.productId LEFT JOIN users u ON u.id = p.createdBy
    WHERE a.userId = ? AND (p.createdBy IS NULL OR p.createdBy != a.userId) ORDER BY a.createdAt DESC`
      )
      .all(req.user.id);
    res.json(
      rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        productId: row.productId,
        targetPriceCents: row.targetPriceCents,
        createdAt: row.createdAt,
        title: row.title,
        priceCents: row.priceCents,
        oldPriceCents: row.oldPriceCents,
        currency: row.currency,
        category: row.category,
        status: row.status,
        price: row.priceCents / 100,
        oldPrice: row.oldPriceCents ? row.oldPriceCents / 100 : null,
        targetPrice: row.targetPriceCents ? row.targetPriceCents / 100 : null,
        images: parse(row.images),
        ...priceWatchState({ ...row, id: row.productId, supplyDetails: parse(row.supplyDetails) }, row.targetPriceCents),
      }))
    );
  })
);

router.post(
  '/alerts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const productId = clean(req.body?.productId, 100);
    const product = await getProduct(productId);
    if (!isPublicProduct(product) || product.isDemo) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Listing is unavailable');
    if (product.sellerId === req.user.id) {
      throw new AppError(403, 'OWN_PRODUCT_ALERT', 'You cannot watch the price of your own listing');
    }
    const raw = req.body?.targetPrice;
    const target = raw == null ? null : Number(raw);
    if (target !== null && (!['number', 'string'].includes(typeof raw) || !Number.isFinite(target) || target < 0.01 || target > 10_000_000)) {
      throw new AppError(400, 'INVALID_TARGET_PRICE', 'Enter a positive target price up to 10000000');
    }
    const targetCents = target === null ? null : Math.round(target * 100);
    await getDB()
      .prepare(
        `INSERT INTO product_alerts (id, userId, productId, targetPriceCents, createdAt) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(userId, productId) DO UPDATE SET targetPriceCents = excluded.targetPriceCents`
      )
      .run(
        uuidv4(),
        req.user.id,
        productId,
        targetCents,
        Date.now()
      );
    const priceCents = Math.round(product.price * 100);
    res.status(201).json({
      ok: true, price: product.price, targetPrice: targetCents == null ? null : targetCents / 100,
      ...priceWatchState({ ...product, priceCents }, targetCents),
    });
  })
);

router.delete(
  '/alerts/:productId',
  requireAuth,
  asyncHandler(async (req, res) => {
    await getDB()
      .prepare('DELETE FROM product_alerts WHERE userId = ? AND productId = ?')
      .run(req.user.id, req.params.productId);
    res.status(204).end();
  })
);

router.post(
  '/reports',
  requireAuth,
  asyncHandler(async (req, res) => {
    const productId = clean(req.body?.productId, 100);
    const reason = clean(req.body?.reason, 80);
    const details = clean(req.body?.details, 800);
    if (!productId || !reason || !(await getProduct(productId)))
      throw new AppError(400, 'VALIDATION_ERROR', 'Product and reason are required');
    const item = {
      id: uuidv4(),
      userId: req.user.id,
      productId,
      reason,
      details,
      status: 'new',
      createdAt: Date.now(),
    };
    await getDB()
      .prepare(
        'INSERT INTO listing_reports (id, userId, productId, reason, details, status, createdAt) VALUES (@id, @userId, @productId, @reason, @details, @status, @createdAt)'
      )
      .run(item);
    res.status(201).json(item);
  })
);

router.get(
  '/reports',
  requireAuth,
  requireModerator,
  asyncHandler(async (_req, res) => {
    res.json(
      await getDB()
        .prepare(
          `SELECT r.*, p.title, u.username FROM listing_reports r JOIN products p ON p.id = r.productId JOIN users u ON u.id = r.userId ORDER BY r.createdAt DESC`
        )
        .all()
    );
  })
);

router.patch(
  '/reports/:id',
  requireAuth,
  requireModerator,
  asyncHandler(async (req, res) => {
    const status = clean(req.body?.status, 20);
    if (!['new', 'reviewing', 'resolved', 'rejected'].includes(status))
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report status');
    const db = getDB();
    await db.transaction(async () => {
      const result = await db.prepare('UPDATE listing_reports SET status = ?, updatedAt = ? WHERE id = ?')
        .run(status, Date.now(), req.params.id);
      if (!result.changes) throw new AppError(404, 'REPORT_NOT_FOUND', 'Report not found');
      await db.prepare('INSERT INTO moderation_log (id, actorId, action, targetId, reason, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
        .run(uuidv4(), req.user.id, 'report.' + status, req.params.id, clean(req.body?.reason, 500), Date.now());
    })();
    res.json({ id: req.params.id, status });
  })
);

router.post(
  '/trade-in',
  requireAuth,
  asyncHandler(async (req, res) => {
    const category = clean(req.body?.category, 60);
    const brand = clean(req.body?.brand, 60);
    const model = clean(req.body?.model, 100);
    const condition = clean(req.body?.condition, 20);
    const region = normalizeRegion(req.body?.region);
    const answers =
      req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    if (
      !category ||
      !brand ||
      !model ||
      !Object.hasOwn(comparableGrades, condition)
    )
      throw new AppError(400, 'VALIDATION_ERROR', 'Complete device data is required');
    const modelInput = splitModelStorage(model);
    const explicitStorage = clean(req.body?.storage, 16);
    const storage = explicitStorage || modelInput.storage;
    if (storage && storageKey(storage) === null) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Use a storage value such as 256 GB', [
        { field: explicitStorage ? 'storage' : 'model', message: 'Use a positive capacity in GB or TB' },
      ]);
    }
    const currency = currencyForRegion(region);
    const result = await marketEstimate({ category, brand, model: modelInput.model, storage, region, currency, condition });
    if (result.estimate === null) return res.json({ ...result, region, currency });
    const estimatedCents = Math.round(result.estimate * 100);
    const item = {
      id: uuidv4(),
      userId: req.user.id,
      category,
      brand,
      model,
      condition,
      answers: JSON.stringify({ ...answers, ...(storage ? { storage } : {}) }),
      estimatedCents,
      region,
      currency,
      status: result.status,
      createdAt: Date.now(),
    };
    await getDB()
      .prepare(
        `INSERT INTO trade_in_requests (id, userId, category, brand, model, condition, answers, estimatedCents, region, currency, status, createdAt)
    VALUES (@id, @userId, @category, @brand, @model, @condition, @answers, @estimatedCents, @region, @currency, @status, @createdAt)`
      )
      .run(item);
    res.status(201).json({ ...item, ...result, answers });
  })
);

router.get(
  '/trade-in',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rows = await getDB()
      .prepare('SELECT * FROM trade_in_requests WHERE userId = ? ORDER BY createdAt DESC')
      .all(req.user.id);
    res.json(
      rows.map((row) => ({
        ...row,
        answers: parse(row.answers),
        estimate: row.estimatedCents / 100,
      }))
    );
  })
);

router.get(
  '/products/:id/reviews',
  asyncHandler(async (req, res) => {
    const rows = await getDB()
      .prepare(
        `SELECT r.*, u.username, u.avatar FROM model_reviews r JOIN users u ON u.id = r.userId WHERE r.productId = ? ORDER BY r.createdAt DESC`
      )
      .all(req.params.id);
    res.json(rows);
  })
);

router.post(
  '/products/:id/reviews',
  requireAuth,
  asyncHandler(async (req, res) => {
    const product = await getProduct(req.params.id);
    const rating = Number(req.body?.rating);
    const comment = clean(req.body?.comment, 800);
    if (!product || !Number.isInteger(rating) || rating < 1 || rating > 5)
      throw new AppError(400, 'VALIDATION_ERROR', 'Rating from 1 to 5 is required');
    const item = {
      id: uuidv4(),
      userId: req.user.id,
      productId: product.id,
      category: product.category,
      brand: product.brand,
      model: product.model,
      rating,
      comment,
      createdAt: Date.now(),
    };
    await getDB()
      .prepare(
        `INSERT INTO model_reviews (id, userId, productId, category, brand, model, rating, comment, createdAt)
    VALUES (@id, @userId, @productId, @category, @brand, @model, @rating, @comment, @createdAt)
    ON CONFLICT(userId, productId) DO UPDATE SET rating = excluded.rating, comment = excluded.comment, createdAt = excluded.createdAt`
      )
      .run(item);
    res.status(201).json(item);
  })
);

router.get(
  '/questions',
  asyncHandler(async (req, res) => {
    const brand = clean(req.query?.brand, 60);
    const model = clean(req.query?.model, 100);
    const region = normalizeRegion(req.query?.region);
    if (!brand || !model)
      throw new AppError(400, 'VALIDATION_ERROR', 'brand and model are required');
    const rows = await getDB()
      .prepare(
        `SELECT q.*, u.username, a.username AS answeredByName
    FROM product_questions q JOIN products p ON p.id = q.productId
    JOIN users u ON u.id = q.userId LEFT JOIN users a ON a.id = q.answeredBy
    WHERE p.region = ? AND p.brand = ? COLLATE NOCASE AND p.model = ? COLLATE NOCASE
    ORDER BY q.createdAt DESC`
      )
      .all(region, brand, model);
    res.json(rows);
  })
);

router.post(
  '/questions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const productId = clean(req.body?.productId, 100);
    const question = clean(req.body?.question, 600);
    if (!productId || question.length < 5 || !(await getProduct(productId)))
      throw new AppError(400, 'VALIDATION_ERROR', 'Product and question are required');
    const item = { id: uuidv4(), productId, userId: req.user.id, question, createdAt: Date.now() };
    await getDB()
      .prepare(
        'INSERT INTO product_questions (id, productId, userId, question, createdAt) VALUES (@id, @productId, @userId, @question, @createdAt)'
      )
      .run(item);
    res.status(201).json({ ...item, username: req.user.username, answer: null });
  })
);

router.patch(
  '/questions/:id/answer',
  requireAuth,
  asyncHandler(async (req, res) => {
    const answer = clean(req.body?.answer, 800);
    const row = await getDB()
      .prepare(
        `SELECT q.*, p.createdBy, p.brand, p.model, p.region FROM product_questions q JOIN products p ON p.id = q.productId WHERE q.id = ?`
      )
      .get(req.params.id);
    if (!row) throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found');
    if (req.user.role !== 'admin') {
      const ownsOffer = await getDB()
        .prepare(
          'SELECT 1 FROM products WHERE createdBy = ? AND brand = ? COLLATE NOCASE AND model = ? COLLATE NOCASE AND region = ? LIMIT 1'
        )
        .get(req.user.id, row.brand, row.model, row.region);
      if (!ownsOffer)
        throw new AppError(403, 'QUESTION_ACCESS_DENIED', 'Only a seller can answer this question');
    }
    if (answer.length < 2) throw new AppError(400, 'VALIDATION_ERROR', 'Answer is required');
    await getDB()
      .prepare(
        'UPDATE product_questions SET answer = ?, answeredBy = ?, answeredAt = ? WHERE id = ?'
      )
      .run(answer, req.user.id, Date.now(), req.params.id);
    res.json({ id: req.params.id, answer, answeredByName: req.user.username });
  })
);

module.exports = router;
