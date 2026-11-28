const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../db');
const { AppError } = require('../utils/errors');
const { normalizeRegion, currencyForRegion } = require('../utils/regions');
const rewardPolicy = require('../../shared/rewardPolicy.json');
const { orderQuizOptions } = require('../utils/quizOptions');
const QUIZ_QUESTIONS = require('./quizQuestions.json');

const DAY = 24 * 60 * 60 * 1000;
const QUIZ_DAILY_TOTAL = 8;

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());
}

function uniqueCode(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function localizedQuestion(question, locale, context) {
  return {
    id: question.id,
    prompt: question.prompt[locale],
    options: orderQuizOptions(question.options, { ...context, questionId: question.id }).map(([value, label]) => ({
      value,
      label: typeof label === 'string' ? label : label[locale],
    })),
  };
}

function dailyQuestions(userId) {
  const seed = crypto.createHash('sha256').update(`${today()}:${userId}`).digest();
  return [...QUIZ_QUESTIONS]
    .map((question, index) => ({ question, rank: seed[index % seed.length] ^ index }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, QUIZ_DAILY_TOTAL)
    .map(({ question }) => question);
}

function maxDiscount(region, percent) {
  return rewardPolicy.capsCents[normalizeRegion(region)][String(percent)];
}

function rewardFor(game, { perfect = false } = {}) {
  return {
    rewardType: game === 'spin' ? 'shipping' : 'discount',
    value: game === 'quiz' && perfect ? rewardPolicy.perfectQuizPercent : rewardPolicy.standardPercent,
    giftKey: null,
  };
}

async function play({ userId, region, game, won, reward, result = {}, commitResult }) {
  const db = getDB();
  const attemptDate = today();
  if (
    await db
      .prepare('SELECT 1 FROM game_attempts WHERE userId = ? AND game = ? AND attemptDate = ?')
      .get(userId, game, attemptDate)
  ) {
    throw new AppError(409, 'DAILY_ATTEMPT_USED', "Today's attempt has already been used");
  }
  const id = uuidv4();
  const createdAt = Date.now();
  let rewardCode = null;
  let output;
  await db.transaction(async () => {
    if (await db.prepare('SELECT 1 FROM game_attempts WHERE userId = ? AND game = ? AND attemptDate = ?').get(userId, game, attemptDate)) {
      throw new AppError(409, 'DAILY_ATTEMPT_USED', "Today's attempt has already been used");
    }
    if (won) {
      const prefix = game === 'spin' ? 'SPIN' : game === 'quiz' ? 'QUIZ' : 'TTT';
      rewardCode = uniqueCode(prefix);
      await db
        .prepare(
          `
        INSERT INTO promo_codes (
          code, type, value, region, minTotalCents, maxDiscountCents, active,
          expiresAt, usageLimit, usedCount, ownerId, rewardType,
          applicableCondition, applicableSellerType, giftKey, createdAt
        ) VALUES (?, 'percent', ?, ?, 0, ?, 1, ?, 1, 0, ?, ?, 'new', 'store', ?, ?)
      `
        )
        .run(
          rewardCode,
          reward.value,
          normalizeRegion(region),
          reward.rewardType === 'shipping' ? rewardPolicy.shippingCapsCents[normalizeRegion(region)] : maxDiscount(region, reward.value),
          createdAt + rewardPolicy.expiresInDays * DAY,
          userId,
          reward.rewardType,
          reward.giftKey,
          createdAt
        );
    }
    await db
      .prepare(
        `
      INSERT INTO game_attempts (id, userId, game, attemptDate, won, rewardCode, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(id, userId, game, attemptDate, won ? 1 : 0, rewardCode, createdAt);
    output = {
    game,
    won,
    rewardCode,
    rewardType: won ? reward.rewardType : null,
    rewardKey: won
      ? reward.rewardType === 'shipping'
        ? 'shipping_discount'
        : `discount_${reward.value}`
      : null,
    percent: won && reward.rewardType !== 'shipping' ? reward.value : 0,
    region: normalizeRegion(region),
    currency: currencyForRegion(region),
    maxDiscountCents: won ? reward.rewardType === 'shipping' ? rewardPolicy.shippingCapsCents[normalizeRegion(region)] : maxDiscount(region, reward.value) : null,
    expiresAt: won ? createdAt + rewardPolicy.expiresInDays * DAY : null,
    giftKey: won ? reward.giftKey : null,
    expiresInDays: won ? rewardPolicy.expiresInDays : 0,
    ...result,
    };
    if (commitResult) await commitResult(output);
  })();
  return output;
}

module.exports = { play, rewardFor, dailyQuestions, localizedQuestion, today };
