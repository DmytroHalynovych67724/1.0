const path = require('path');
const express = require('express');
const morgan = require('morgan');
const dotenv = require('dotenv');

dotenv.config();

const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const cors = require('cors');
const { getCorsOptions, getJwtSecret } = require('./config');
const { getDatabaseInfo, initDB } = require('./db');
const { bootstrapAdminFromEnv } = require('./services/admin');
const { AppError, asyncHandler, sendError } = require('./utils/errors');

const productsRouter = require('./routes/products');
const authRouter = require('./routes/auth');
const ordersRouter = require('./routes/orders');
const { webhook: stripeSandboxWebhook } = require('./routes/stripeSandbox');
const chatsRouter = require('./routes/chats');
const trustRouter = require('./routes/trust');
const rewardsRouter = require('./routes/rewards');
const marketplaceRouter = require('./routes/marketplace');
const deviceSpecsRouter = require('./routes/deviceSpecs');

const { createResendAccountSender } = require('./services/resendAccountEmail');

const app = express();
if (process.env.NODE_ENV !== 'test') {
  app.locals.sendAccountEmail = createResendAccountSender();
}

const isolatedDemo = ['development', 'test'].includes(process.env.NODE_ENV) &&
  process.env.LOCAL_DEMO_PURCHASES === 'true' && getDatabaseInfo().provider === 'sqlite';
app.use(
  helmet({
    // Let the local showcase use public manufacturer imagery without sending cookies.
    crossOriginEmbedderPolicy: { policy: isolatedDemo ? 'credentialless' : 'require-corp' },
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'data:', 'https:'],
      },
    },
  })
);
app.use(cors(getCorsOptions()));
app.use(morgan('dev'));
app.use('/media', require('./routes/localCatalogMedia'));
const frontendRoot = path.join(__dirname, '..', 'frontend');
const frontendDist = path.join(frontendRoot, 'dist');
app.use('/assets', express.static(path.join(frontendRoot, 'assets')));
app.use(express.static(frontendDist));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 5000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    sendError(res, 429, 'RATE_LIMITED', 'Too many requests; please try again later');
  },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    sendError(
      res,
      429,
      'AUTH_RATE_LIMITED',
      'Too many authentication attempts; please try again later'
    );
  },
});
app.use('/api/', apiLimiter);
app.post('/api/orders/stripe-sandbox/webhook', express.raw({ type: 'application/json', limit: '256kb', inflate: false }),
  asyncHandler(stripeSandboxWebhook));
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

app.get('/api/health', (req, res) => {
  const health = { status: 'ok', service: 'na-shary-api' };
  if (req.query.details === '1') {
    health.database = getDatabaseInfo().provider;
    const commit = process.env.RENDER_GIT_COMMIT;
    if (/^[a-f0-9]{40}$/i.test(commit || '')) health.commit = commit;
  }
  res.json(health);
});

app.use('/api/auth', authLimiter, authRouter);
app.use('/api/products', productsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/chats', chatsRouter);
app.use('/api/trust', trustRouter);
app.use('/api/rewards', rewardsRouter);
app.use('/api/marketplace', marketplaceRouter);
app.use('/api/device-specs', deviceSpecsRouter);
app.use('/api/staff', require('./routes/staff'));

app.get('/api', (_req, res) => {
  res.json({
    message: 'API ready',
    routes: [
      '/api/health',
      '/api/products',
      '/api/auth',
      '/api/orders',
      '/api/chats',
      '/api/trust',
      '/api/rewards',
      '/api/marketplace',
      '/api/device-specs',
    ],
  });
});

app.get(/^\/(?!api(?:\/|$)).*/, (_req, res, next) => {
  res.sendFile(path.join(frontendDist, 'index.html'), (error) => {
    if (error) next(error);
  });
});

app.use((_req, res) => {
  sendError(res, 404, 'ROUTE_NOT_FOUND', 'Route not found');
});

app.use((error, _req, res, _next) => {
  void _next;
  if (error instanceof AppError) {
    return sendError(res, error.status, error.code, error.message, error.details);
  }
  if (error && error.type === 'entity.too.large') {
    return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request payload is too large');
  }
  if (error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, 'body')) {
    return sendError(res, 400, 'INVALID_JSON', 'Request body contains invalid JSON');
  }
  if (error && error.message === 'Origin is not allowed by CORS') {
    return sendError(res, 403, 'CORS_ORIGIN_DENIED', 'Request origin is not allowed');
  }

  console.error('Unhandled request error', error);
  return sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred');
});

async function setup() {
  getJwtSecret();
  const db = await initDB();
  await bootstrapAdminFromEnv(db);
  return db;
}

module.exports = { app, setup };
