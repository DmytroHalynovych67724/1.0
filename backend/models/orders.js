const { insertFulfillments, changeGlobalStatus, orderFulfillments } = require('./sales');
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../db');
const { AppError } = require('../utils/errors');
const { currencyForRegion, normalizeRegion } = require('../utils/regions');
const { paymentStatusFor, resolveDelivery, resolvePayment } = require('../utils/fulfillment');
const { allowDemoPurchase, demoCatalogEnabled } = require('../utils/catalog');

function parseItems(value) {
  try {
    const items = JSON.parse(value || '[]');
    return Array.isArray(items) ? items : [];
  } catch (_error) {
    return [];
  }
}

function parseCheckout(value) {
  try {
    const checkout = JSON.parse(value || '{}');
    return checkout && typeof checkout === 'object' && !Array.isArray(checkout) ? checkout : {};
  } catch (_error) {
    return {};
  }
}

function normalizeOrder(row) {
  if (!row) return null;
  const region = normalizeRegion(row.region);
  return {
    id: row.id,
    userId: row.userId,
    items: parseItems(row.items),
    subtotal: Number(row.subtotal ?? row.total) || 0,
    discount: Number(row.discount) || 0,
    shipping: Number(row.shipping) || 0,
    shippingDiscount: Number(row.shippingDiscount) || 0,
    total: Number(row.total) || 0,
    promoCode: row.promoCode || null,
    promoReleasedAt: row.promoReleasedAt || null,
    rewardType: row.rewardType || null,
    rewardGift: row.rewardGift || null,
    checkout: parseCheckout(row.checkoutData),
    region,
    currency: currencyForRegion(region),
    status: row.status || 'created',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt || null,
  };
}

async function createOrder({ userId, items, checkout: checkoutData = {}, promoCode = '' }) {
  const db = getDB();

  const demoCount = items.filter(item => allowDemoPurchase(item.id, db.kind)).length;
  const demoPurchase = demoCount > 0;
  if (demoPurchase && demoCount !== items.length) {
    throw new AppError(409, 'DEMO_CART_MIXED', 'Test items need a separate order');
  }

  const processOrder = db.transaction(async () => {
    const snapshot = [];
    let totalCents = 0;
    let orderRegion;

    for (const item of items) {
      const product = await db
        .prepare(
          `
        SELECT id, title, price, priceCents, stock, brand, condition, images, region, currency,
               createdBy, seller, sellerType, delivery, status, moderationStatus, supplyDetails,
               (SELECT accountStatus FROM users WHERE users.id = products.createdBy) AS sellerAccountStatus
               , (SELECT CASE WHEN role = 'admin' OR canSellNew = 1 THEN 1 ELSE 0 END FROM users WHERE users.id = products.createdBy) AS sellerCanSellNew
        FROM products
        WHERE id = ?
      `
        )
        .get(item.id);

      if (!product || product.status !== 'active' || product.moderationStatus !== 'approved' ||
          product.sellerAccountStatus === 'suspended' || (product.condition === 'new' && !product.id.startsWith('demo-') && !product.sellerCanSellNew) || (!demoPurchase && (product.id.startsWith('demo-showcase-') || (!demoCatalogEnabled() && product.id.startsWith('demo-'))))) {
        throw new AppError(
          409,
          'PRODUCT_UNAVAILABLE',
          `Product ${item.id} is no longer available`,
          [{ field: 'items', productId: item.id, message: 'Product does not exist' }]
        );
      }
      const supply = parseCheckout(product.supplyDetails);
      if (supply.availability && supply.availability !== 'in_stock') {
        throw new AppError(409, 'PRODUCT_NOT_IN_STOCK', 'This product is not available for immediate checkout', [{ field: 'items', productId: product.id, message: 'Contact the seller about availability' }]);
      }
      if (!Number.isInteger(product.stock) || product.stock < item.qty) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', `Not enough stock for ${product.title}`, [
          {
            field: 'items',
            productId: product.id,
            requested: item.qty,
            available: Math.max(Number(product.stock) || 0, 0),
            message: 'Requested quantity is unavailable',
          },
        ]);
      }
      if (product.createdBy === userId) {
        throw new AppError(403, 'OWN_PRODUCT_PURCHASE', 'You cannot purchase your own listing');
      }

      const productRegion = normalizeRegion(product.region);
      if (orderRegion && productRegion !== orderRegion) {
        throw new AppError(
          400,
          'MIXED_REGIONS',
          'Products from different regions cannot be combined',
          [{ field: 'items', productId: product.id, message: 'Choose products from one region' }]
        );
      }
      orderRegion = productRegion;

      const acceptedOffer = await db
        .prepare(
          `
        SELECT o.id, o.amountCents
        FROM price_offers o
        JOIN conversations c ON c.id = o.conversationId
        WHERE o.productId = ? AND c.buyerId = ? AND o.status = 'accepted' AND o.expiresAt > ?
        ORDER BY o.updatedAt DESC, o.createdAt DESC LIMIT 1
      `
        )
        .get(product.id, userId, Date.now());
      const listPriceCents = Number.isInteger(product.priceCents)
        ? product.priceCents
        : Math.round(Number(product.price) * 100);
      const unitPriceCents = acceptedOffer?.amountCents || listPriceCents;
      if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents <= 0) {
        throw new AppError(
          409,
          'PRODUCT_UNAVAILABLE',
          `Product ${product.title} has an invalid price`
        );
      }

      const lineTotalCents = unitPriceCents * item.qty;
      totalCents += lineTotalCents;
      if (!Number.isSafeInteger(totalCents)) {
        throw new AppError(400, 'ORDER_TOTAL_TOO_LARGE', 'Order total is too large');
      }

      let image = null;
      const productImages = parseItems(product.images);
      if (productImages.length && typeof productImages[0] === 'string') image = productImages[0];
      const sellerId =
        product.createdBy ||
        (
          await db
            .prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY createdAt ASC LIMIT 1")
            .get()
        )?.id ||
        null;
      snapshot.push({
        id: product.id,
        productId: product.id,
        title: product.title,
        brand: product.brand || 'Inne',
        condition: product.condition === 'new' ? 'new' : 'used',
        supplyDetails: supply,
        sellerType: product.sellerType === 'private' ? 'private' : 'store',
        image,
        price: unitPriceCents / 100,
        listPrice: listPriceCents / 100,
        negotiated: Boolean(acceptedOffer),
        acceptedOfferId: acceptedOffer?.id || null,
        sellerId,
        seller: product.seller || 'NaShary Store',
        delivery: ['shipping', 'pickup', 'both'].includes(product.delivery) ? product.delivery : 'both',
        qty: item.qty,
        lineTotal: lineTotalCents / 100,
        region: productRegion,
        currency: currencyForRegion(productRegion),
      });
    }

    const subtotalCents = totalCents;
    const explicitDeliveryOption = Boolean(checkoutData.deliveryOption);
    const delivery = resolveDelivery(
      orderRegion,
      checkoutData.deliveryOption || checkoutData.deliveryMethod
    );
    const deliveryMethod = delivery.kind === 'pickup' ? 'pickup' : 'shipping';
    const packageCount = new Set(
      snapshot.map((item) => item.sellerId || `seller:${item.seller}`)
    ).size;
    if (deliveryMethod === 'shipping' && snapshot.some((item) => item.delivery === 'pickup')) {
      throw new AppError(
        400,
        'DELIVERY_OPTION_UNAVAILABLE',
        'At least one item is available only for personal collection'
      );
    }
    if (deliveryMethod === 'pickup' && snapshot.some((item) => item.delivery === 'shipping')) {
      throw new AppError(
        400,
        'DELIVERY_OPTION_UNAVAILABLE',
        'At least one item is available only with parcel delivery'
      );
    }
    if (deliveryMethod === 'pickup' && packageCount > 1) {
      throw new AppError(
        400,
        'PICKUP_REQUIRES_ONE_SELLER',
        'Personal collection is available only when all items come from one seller'
      );
    }
    if (explicitDeliveryOption && delivery.kind === 'point' && !checkoutData.deliveryPoint) {
      throw new AppError(400, 'DELIVERY_POINT_REQUIRED', 'Choose a parcel locker or pickup point');
    }
    if (explicitDeliveryOption && delivery.kind === 'courier') {
      const missingAddress = ['address', 'city', 'postalCode'].find(
        (field) => !String(checkoutData[field] || '').trim()
      );
      if (missingAddress) {
        throw new AppError(400, 'DELIVERY_ADDRESS_REQUIRED', 'A complete courier address is required', [
          { field: missingAddress, message: `${missingAddress} is required for courier delivery` },
        ]);
      }
    }
    const paymentMethod = resolvePayment(orderRegion, checkoutData.paymentMethod, delivery.kind);
    const paymentStatus = demoPurchase ? 'demo' : paymentStatusFor(paymentMethod);
    let shippingCents = delivery.priceCents * (deliveryMethod === 'shipping' ? packageCount : 1);
    let shippingDiscountCents = 0;
    let discountCents = 0;
    let appliedPromo = null;
    let appliedRewardType = null;
    let rewardGift = null;
    if (promoCode) {
      const now = Date.now();
      const promo = await db
        .prepare('SELECT * FROM promo_codes WHERE code = ? COLLATE NOCASE')
        .get(promoCode);
      const alreadyUsed = promo
        ? await db
            .prepare('SELECT 1 FROM promo_redemptions WHERE code = ? COLLATE NOCASE AND userId = ?')
            .get(promo.code, userId)
        : null;
      const unavailable =
        !promo ||
        promo.active !== 1 ||
        promo.region !== orderRegion ||
        (promo.startsAt && promo.startsAt > now) ||
        (promo.expiresAt && promo.expiresAt < now) ||
        (promo.usageLimit != null && promo.usedCount >= promo.usageLimit) ||
        promo.minTotalCents > subtotalCents ||
        (promo.ownerId && promo.ownerId !== userId) ||
        alreadyUsed;
      if (unavailable) {
        throw new AppError(
          400,
          'INVALID_PROMO_CODE',
          'Promo code is invalid or unavailable for this order',
          [
            {
              field: 'promoCode',
              message: 'Check the code, region, minimum total and validity period',
            },
          ]
        );
      }
      const eligibleSubtotalCents = snapshot.reduce((sum, item) => {
        const conditionMatches =
          promo.applicableCondition === 'any' || item.condition === promo.applicableCondition;
        const sellerMatches =
          promo.applicableSellerType === 'any' || item.sellerType === promo.applicableSellerType;
        return conditionMatches && sellerMatches ? sum + Math.round(item.lineTotal * 100) : sum;
      }, 0);
      const hasUsedItem = snapshot.some((item) => item.condition === 'used');
      const rewardType = promo.rewardType || 'discount';

      if (rewardType === 'shipping') {
        if (deliveryMethod !== 'shipping' || shippingCents <= 0) {
          throw new AppError(
            400,
            'PROMO_NOT_APPLICABLE',
            'This code is valid only for a delivery order'
          );
        }
        // Bounded shipping rewards are funded only for new store orders.
        // Previously issued unbounded shipping codes retain their original terms.
        if (promo.maxDiscountCents != null && snapshot.some((item) => item.condition !== 'new' || item.sellerType !== 'store')) {
          throw new AppError(400, 'PROMO_NOT_APPLICABLE', 'Delivery rewards apply only to orders containing new store items');
        }
        shippingDiscountCents = promo.maxDiscountCents == null ? shippingCents : Math.min(shippingCents, promo.maxDiscountCents);
      } else if (rewardType === 'gift') {
        if (!hasUsedItem) {
          throw new AppError(
            400,
            'PROMO_NOT_APPLICABLE',
            'This gift is available only with a pre-owned item'
          );
        }
        rewardGift = promo.giftKey || 'care_kit';
      } else if (rewardType === 'smart' && eligibleSubtotalCents === 0 && hasUsedItem) {
        rewardGift = promo.giftKey || 'care_kit';
      } else {
        if (eligibleSubtotalCents <= 0) {
          throw new AppError(
            400,
            'PROMO_NOT_APPLICABLE',
            'Product discounts apply only to new items sold by verified stores'
          );
        }
        discountCents =
          promo.type === 'percent'
            ? Math.round((eligibleSubtotalCents * promo.value) / 100)
            : promo.value;
        if (promo.maxDiscountCents != null) {
          discountCents = Math.min(discountCents, promo.maxDiscountCents);
        }
        discountCents = Math.max(0, Math.min(discountCents, eligibleSubtotalCents));
        if (rewardType === 'smart' && hasUsedItem) {
          rewardGift = promo.giftKey || 'care_kit';
        }
      }
      appliedPromo = promo.code.toUpperCase();
      appliedRewardType =
        rewardType === 'smart' && rewardGift && discountCents > 0
          ? 'smart'
          : rewardGift
            ? 'gift'
            : rewardType === 'smart'
              ? 'discount'
              : rewardType;
    }

    shippingCents = Math.max(0, shippingCents);
    totalCents = subtotalCents - discountCents + shippingCents - shippingDiscountCents;
    const id = uuidv4();

    for (const item of items) {
      const result = await db
        .prepare(
          `
        UPDATE products
        SET stock = stock - ?, stockOrderId = ?, updatedAt = ?
        WHERE id = ? AND stock >= ?
      `
        )
        .run(item.qty, id, Date.now(), item.id, item.qty);
      if (!result.changes) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Product stock changed during checkout');
      }
    }
    for (const item of snapshot.filter((entry) => entry.acceptedOfferId)) {
      await db
        .prepare(
          "UPDATE price_offers SET status = 'redeemed', updatedAt = ? WHERE id = ? AND status = 'accepted'"
        )
        .run(Date.now(), item.acceptedOfferId);
    }

    const createdAt = Date.now();
    await db
      .prepare(
        `
      INSERT INTO orders (
        id, userId, items, subtotal, subtotalCents, discount, discountCents,
        shipping, shippingCents, shippingDiscount, shippingDiscountCents,
        total, totalCents, promoCode, rewardType, rewardGift, checkoutData,
        region, currency, status, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        id,
        userId,
        JSON.stringify(snapshot),
        subtotalCents / 100,
        subtotalCents,
        discountCents / 100,
        discountCents,
        shippingCents / 100,
        shippingCents,
        shippingDiscountCents / 100,
        shippingDiscountCents,
        totalCents / 100,
        totalCents,
        appliedPromo,
        appliedRewardType,
        rewardGift,
        JSON.stringify({
          ...checkoutData,
          deliveryMethod,
          deliveryOption: delivery.id,
          deliveryCarrier: delivery.carrier,
          deliveryKind: delivery.kind,
          deliveryEta: { min: delivery.etaMin, max: delivery.etaMax },
          packageCount,
          paymentMethod,
          paymentStatus,
          ...(demoPurchase ? { demoPurchase: true } : {}),
          ...(rewardGift ? { reward: { type: 'gift', key: rewardGift } } : {}),
        }),
        orderRegion,
        currencyForRegion(orderRegion),
        'created',
        createdAt
      );

    await insertFulfillments(db,id,snapshot,createdAt);

    if (appliedPromo) {
      await db
        .prepare('UPDATE promo_codes SET usedCount = usedCount + 1 WHERE code = ? COLLATE NOCASE')
        .run(appliedPromo);
      await db
        .prepare(
          'INSERT INTO promo_redemptions (id, code, userId, orderId, createdAt) VALUES (?, ?, ?, ?, ?)'
        )
        .run(uuidv4(), appliedPromo, userId, id, createdAt);
    }
    await db
      .prepare(
        'INSERT INTO order_status_history (id, orderId, status, changedBy, createdAt) VALUES (?, ?, ?, ?, ?)'
      )
      .run(uuidv4(), id, 'created', userId, createdAt);

    return normalizeOrder(await db.prepare('SELECT * FROM orders WHERE id = ?').get(id));
  });

  return processOrder.immediate();
}

async function addPurchaseReviewState(orders) {
  const completed = orders.filter((order) =>
    order.status === 'completed' || order.fulfillments.some((item) => item.status === 'completed')
  );
  if (!completed.length) return orders;
  const ids = completed.map((order) => order.id);
  const states = await getDB().prepare(`
    SELECT DISTINCT o.id AS orderId, p.id AS productId, r.id AS reviewId
    FROM orders o
    JOIN json_each(CASE WHEN json_valid(o.items) THEN o.items ELSE '[]' END) item
    JOIN products p ON p.id = COALESCE(json_extract(item.value, '$.productId'), json_extract(item.value, '$.id'))
    LEFT JOIN order_fulfillments f ON f.orderId = o.id
      AND f.sellerId = COALESCE(json_extract(item.value, '$.sellerId'), p.createdBy)
    LEFT JOIN reviews r ON r.orderId = o.id AND r.productId = p.id AND r.buyerId = o.userId
    WHERE o.id IN (${ids.map(() => '?').join(',')})
      AND COALESCE(f.status, o.status) = 'completed'
      AND COALESCE(json_extract(item.value, '$.sellerId'), p.createdBy) <> o.userId
  `).all(...ids);
  const byOrder = new Map(completed.map(({ id }) => [id, { reviewableProductIds: [], reviewedProductIds: [] }]));
  for (const state of states) {
    const field = state.reviewId ? 'reviewedProductIds' : 'reviewableProductIds';
    byOrder.get(state.orderId)[field].push(state.productId);
  }
  return orders.map((order) => ({ ...order, ...byOrder.get(order.id) }));
}

async function getOrder(id) {
  const order = normalizeOrder(await getDB().prepare('SELECT * FROM orders WHERE id = ?').get(id));
  if (!order) return null;
  const [withReviewState] = await addPurchaseReviewState([{ ...order, fulfillments: await orderFulfillments(id) }]);
  return withReviewState;
}

async function listOrders({ userId, includeAll = false, limit = 50, offset = 0 }) {
  const db = getDB();
  const rows = includeAll
    ? await db
        .prepare('SELECT * FROM orders ORDER BY createdAt DESC LIMIT ? OFFSET ?')
        .all(limit, offset)
    : await db
        .prepare('SELECT * FROM orders WHERE userId = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?')
        .all(userId, limit, offset);
  const orders = await Promise.all(rows.map(async (row) => ({ ...normalizeOrder(row), fulfillments: await orderFulfillments(row.id) })));
  return includeAll ? orders : addPurchaseReviewState(orders);
}

async function updateOrderStatus(options) {
  await changeGlobalStatus(options);
  return getOrder(options.orderId);
}

module.exports = { createOrder, getOrder, listOrders, normalizeOrder, updateOrderStatus };
