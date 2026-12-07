import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import { execSync } from 'child_process';
import { sequelize, setDbReady } from './utils/sequelize.js';
import { syncModels } from './models/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import authRoutes from './routes/authRoutes.js';
import screenerRoutes from './routes/screenerRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import seoRoutes from './routes/seoRoutes.js';
import cmsRoutes from './routes/cmsRoutes.js';
import orderFlowRoutes from './routes/orderFlowRoutes.js';
import paymentRoutes, { handlePaymentWebhook } from './routes/paymentRoutes.js';
import { marketDataService } from './services/market/marketDataService.js';
import { orderFlowService } from './services/orderFlow/orderFlowService.js';
import { byokMarketRuntime } from './services/byok/byokMarketRuntime.js';
import { classifyUserFeedMode, loadUserWithByokSecrets } from './services/byok/byokSessionService.js';
import { seedDefaultAdmin } from './utils/seedDefaultAdmin.js';
import { JWT_SECRET, memoryUsers } from './middleware/authMiddleware.js';
import { isSubscriptionActive } from './utils/security.js';
import { User } from './models/User.js';
import {
  loadByokSettingsFromDb,
  loadPaymentMethodsSettingsFromDb,
  loadUtrPayDetailsFromDb,
  loadPlansFromDb
} from './services/membership/membershipPlans.js';
import { loadPlatformBrokerFromDb } from './services/platform/platformBrokerService.js';
import { loadSmtpSettingsFromDb, loadEmailTemplatesFromDb } from './services/platform/platformEmailService.js';
import { loadSocialMediaFromDb } from './services/platform/socialMediaService.js';
import jwt from 'jsonwebtoken';

dotenv.config();

const app = express();
const server = http.createServer(app);

const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
  'http://localhost:3003',
  'http://127.0.0.1:3003',
  'http://localhost:3004',
  'http://127.0.0.1:3004',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://violet-lark-104376.hostingersite.com',
  'https://darkslateblue-dotterel-519318.hostingersite.com',
  'https://airtelblack.net',
  'https://www.airtelblack.net',
  ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean) : [])
];

const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser / same-origin tools (no Origin header)
      if (!origin || ALLOWED_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true
  })
);

app.post(
  '/api/payment/webhook',
  express.raw({ type: 'application/json' }),
  handlePaymentWebhook
);

app.use(express.json({ limit: '6mb' }));

const uploadsDir = path.resolve(__dirname, 'uploads');
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', fallthrough: true }));

app.use((req, res, next) => {
  if (!req.url.startsWith('/api/screener/live')) {
    console.log(`[HTTP] ${req.method} ${req.url}`);
  }
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/screener', screenerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/seo', seoRoutes);
app.use('/api/cms', cmsRoutes);
app.use('/api/order-flow', orderFlowRoutes);
app.use('/api/payment', paymentRoutes);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    version: '1.0.0',
    mode: 'Smart Money Concepts & Order Block Analytics Terminal',
    timestamp: new Date().toISOString()
  });
});

async function resolveSocketUser(token) {
  if (!token || token === 'null' || token === 'undefined') return null;
  if (token === 'demo-admin-token' || token === 'demo-user-token' || token === 'demo-subadmin-token') {
    return null;
  }
  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
  try {
    const user = await User.findById(decoded.id).select(
      '+byok.secretsCipher +byok.sessionCipher -password'
    );
    if (user) return user;
  } catch {
    /* DB offline */
  }
  const mem = memoryUsers.get(String(decoded.id));
  if (!mem) return null;
  const { password: _pw, ...safe } = mem;
  return safe;
}

io.use(async (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      (socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '') ||
      socket.handshake.query?.token;
    const user = await resolveSocketUser(token);
    if (!user) {
      return next(new Error('Authentication required'));
    }
    if (!isSubscriptionActive(user)) {
      return next(new Error('Active membership required'));
    }
    socket.data.user = user;
    return next();
  } catch (err) {
    return next(new Error('Authentication required'));
  }
});

io.on('connection', async (socket) => {
  console.log(`[Socket.io] Client connected: ${socket.id} (${socket.data.user?.email || 'user'})`);

  const user = socket.data.user;
  const feedMode = classifyUserFeedMode(user);

  if (feedMode === 'byok') {
    const userId = String(user._id || user.id);
    socket.join(`byok:${userId}`);
    try {
      const full = user.byok?.sessionCipher
        ? user
        : await loadUserWithByokSecrets(user);
      const { session, feed, error } = await byokMarketRuntime.getSessionForUser(full || user);
      if (error || !session) {
        socket.emit('INITIAL_STATE', {
          screener: { allStocks: [], bullishSetups: [], bearishSetups: [], totalBullish: 0, totalBearish: 0, timestamp: Date.now() },
          marketXRay: null,
          openingMomentum: null,
          feed: feed || { mode: 'byok', provider: null, label: 'BYOK · connect broker' },
          error: error || 'Connect your broker to load live data.',
          needsReconnect: true
        });
      } else {
        socket.emit('INITIAL_STATE', session.getInitialState());
      }
    } catch (err) {
      socket.emit('INITIAL_STATE', {
        screener: { allStocks: [], bullishSetups: [], bearishSetups: [], totalBullish: 0, totalBearish: 0, timestamp: Date.now() },
        marketXRay: null,
        openingMomentum: null,
        feed: { mode: 'byok', provider: null, label: 'BYOK' },
        error: err.message,
        needsReconnect: true
      });
    }
  } else {
    socket.emit('INITIAL_STATE', {
      screener: marketDataService.getScreenerData(),
      marketXRay: marketDataService.getMarketXRay(),
      openingMomentum: marketDataService.getOpeningMomentumData(),
      feed: marketDataService.getActiveFeedMeta()
    });
  }

  socket.on('SUBSCRIBE_STOCK', (symbol) => {
    if (!socket.data.user || !isSubscriptionActive(socket.data.user)) return;
    if (symbol) marketDataService.addPriorityStock(symbol);
  });

  socket.on('UNSUBSCRIBE_STOCK', (symbol) => {
    if (symbol) marketDataService.removePriorityStock(symbol);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.io] Client disconnected: ${socket.id}`);
  });
});

const MYSQL_HOST = process.env.MYSQL_HOST || '127.0.0.1';
const isLiveHost =
  process.env.NODE_ENV === 'production' ||
  process.env.REQUIRE_MYSQL === '1' ||
  (!!MYSQL_HOST && !/127\.0\.0\.1|localhost/.test(MYSQL_HOST));

async function connectMysql(attempt = 1) {
  const maxAttempts = isLiveHost ? 8 : 3;
  try {
    await sequelize.authenticate();
    await syncModels({ alter: true });
    setDbReady(true);
    console.log(`[MySQL] Connected successfully to ${MYSQL_HOST}/${process.env.MYSQL_DATABASE || ''}.`);
    try {
      await seedDefaultAdmin();
    } catch (seedErr) {
      console.error('[Seed] Failed to seed default admin:', seedErr.message || seedErr);
    }
    try {
      await Promise.all([
        loadPlansFromDb(),
        loadByokSettingsFromDb(),
        loadPaymentMethodsSettingsFromDb(),
        loadUtrPayDetailsFromDb(),
        loadSmtpSettingsFromDb(),
        loadEmailTemplatesFromDb(),
        loadSocialMediaFromDb(),
        loadPlatformBrokerFromDb()
      ]);
      console.log('[Membership] Plans + BYOK + payment-methods + UTR + SMTP + email templates + social loaded from DB.');
    } catch (planErr) {
      console.warn('[Membership] Using default in-memory plans:', planErr.message || planErr);
    }
  } catch (err) {
    setDbReady(false);
    console.error(
      `[MySQL] Connection failed (attempt ${attempt}/${maxAttempts}):`,
      err.message || err
    );
    if (attempt < maxAttempts) {
      const delay = Math.min(1000 * 2 ** (attempt - 1), 15000);
      setTimeout(() => connectMysql(attempt + 1), delay);
      return;
    }
    if (isLiveHost) {
      console.error(
        '[MySQL] FATAL: Set MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE. ' +
          'Without a persistent DB, user accounts will not survive deploys.'
      );
      process.exit(1);
    }
    console.warn(
      '[MySQL] Offline. Auth requires DB unless ALLOW_MEMORY_AUTH=1 (dev only — data lost on restart).'
    );
  }
}

connectMysql();

marketDataService.initialize(io);
byokMarketRuntime.attachIo(io);

orderFlowService.initialize().catch((err) => {
  console.error('[OrderFlow] Failed to initialize:', err.message || err);
});

process.on('uncaughtException', (err) => {
  console.error('🛡️ [SERVER PROTECTED - UNCAUGHT EXCEPTION]:', err.message || err);
});

process.on('unhandledRejection', (reason) => {
  console.error('🛡️ [SERVER PROTECTED - UNHANDLED REJECTION]:', reason);
});

const PORT = process.env.PORT || 5001;

function freePort(port) {
  try {
    const out = execSync(`lsof -tiTCP:${port} -sTCP:LISTEN`, { encoding: 'utf8' }).trim();
    if (!out) return;
    for (const pid of out.split(/\s+/).filter(Boolean)) {
      if (String(pid) === String(process.pid)) continue;
      console.warn(`⚠️ [SERVER] Port ${port} busy — killing pid ${pid}`);
      try {
        process.kill(Number(pid), 'SIGKILL');
      } catch {
        /* already gone */
      }
    }
  } catch {
    /* nothing listening */
  }
}

function listenWithRetry(attempt = 0) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempt < 3) {
      freePort(PORT);
      setTimeout(() => listenWithRetry(attempt + 1), 400);
      return;
    }
    console.error('[Server Error]', err);
    process.exit(1);
  });
  server.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`🚀 Tradrift Analytics Server running on port ${PORT}`);
    console.log(`📊 Real-Time SMC Engine Active with 30+ F&O Stocks`);
    console.log(`⚡ WebSocket / Socket.io server ready for connections`);
    console.log(`=======================================================`);
  });
}

listenWithRetry();
