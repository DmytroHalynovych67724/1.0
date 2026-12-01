const { createHash, randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const { getDB } = require('../db');
const { AppError } = require('../utils/errors');
const { validateCredentials } = require('../utils/validation');

const REQUEST_INTERVAL = 60 * 1000;
const TOKEN_LIFETIME = { verify: 60 * 60 * 1000, reset: 15 * 60 * 1000 };
const digest = token => createHash('sha256').update(token).digest('hex');

async function issueAccountEmail({ purpose, identity, send }) {
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  const accountFilter = purpose === 'reset'
    ? 'email = ? COLLATE NOCASE AND emailVerifiedAt IS NOT NULL'
    : 'id = ? AND emailVerifiedAt IS NULL';
  const action = await getDB().prepare(`
    INSERT INTO account_email_actions (userId, purpose, tokenHash, email, sessionVersion, expiresAt, issuedAt)
    SELECT id, ?, ?, email, sessionVersion, ?, ?
    FROM users
    WHERE ${accountFilter} AND accountStatus = 'active' AND email IS NOT NULL
    ON CONFLICT (userId, purpose) DO UPDATE SET
      tokenHash = excluded.tokenHash, email = excluded.email, sessionVersion = excluded.sessionVersion,
      expiresAt = excluded.expiresAt, issuedAt = excluded.issuedAt
    WHERE account_email_actions.issuedAt <= ? OR account_email_actions.email <> excluded.email
    RETURNING email
  `).get(purpose, digest(token), now + TOKEN_LIFETIME[purpose], now, identity, now - REQUEST_INTERVAL);
  if (action) await send({ email: action.email, purpose, token });
}

const tokenAccount = `EXISTS (
  SELECT 1 FROM account_email_actions AS action
  WHERE action.userId = users.id AND action.purpose = ? AND action.tokenHash = ?
    AND action.expiresAt > ? AND action.email = users.email AND action.sessionVersion = users.sessionVersion
)`;

async function completeAccountEmail({ purpose, token, password }) {
  const invalid = () => new AppError(400, 'EMAIL_LINK_INVALID', 'This link is invalid or expired');
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalid();
  const now = Date.now();
  const match = [purpose, digest(token), now];
  const db = getDB();

  if (purpose === 'verify') {
    const result = await db.prepare(`
      UPDATE users SET emailVerifiedAt = ?, updatedAt = ?
      WHERE accountStatus = 'active' AND emailVerifiedAt IS NULL AND ${tokenAccount}
    `).run(now, now, ...match);
    if (!result.changes) throw invalid();
    return;
  }

  validateCredentials({ username: 'account-recovery', password }, { registration: true });
  const eligible = await db.prepare(`
    SELECT id FROM users WHERE accountStatus = 'active' AND emailVerifiedAt IS NOT NULL AND ${tokenAccount}
  `).get(...match);
  if (!eligible) throw invalid();
  const hash = await bcrypt.hash(password, 12);
  const completedAt = Date.now();
  const result = await db.prepare(`
    UPDATE users SET password = ?, sessionVersion = sessionVersion + 1, updatedAt = ?
    WHERE id = ? AND accountStatus = 'active' AND emailVerifiedAt IS NOT NULL AND ${tokenAccount}
  `).run(hash, completedAt, eligible.id, purpose, match[1], completedAt);
  if (!result.changes) throw invalid();
}

module.exports = { issueAccountEmail, completeAccountEmail };
