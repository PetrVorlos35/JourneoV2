import './lib/quietLogs.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import 'dotenv/config';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

console.log('--- START SERVERU ---');
console.log('Port:', process.env.PORT || 3001);

import { testConnection } from './config/db.js';
import auth from './middleware/auth.js';
import { blockGuests } from './lib/guest.js';
import authRoutes from './routes/auth.js';
import tripRoutes from './routes/trips.js';
import placeRoutes from './routes/places.js';
import geoRoutes from './routes/geo.js';
import settingsRoutes from './routes/settings.js';
import friendRoutes from './routes/friends.js';
import profileRoutes from './routes/profile.js';
import voteRoutes from './routes/votes.js';
import notificationRoutes from './routes/notifications.js';
import statsRoutes from './routes/stats.js';
import adminRoutes from './routes/admin.js';
import adminAuth from './middleware/adminAuth.js';
import publicRoutes from './routes/public.js';
import cronRoutes from './routes/cron.js';
import collectRoutes from './routes/collect.js';
import { avatarRoutes, coverRoutes } from './routes/media.js';
import { MEDIA_ROOT, ensureMediaDirs } from './lib/media.js';
import { requestContext } from './lib/requestContext.js';
import { installServerErrorTracking } from './lib/errorTracking.js';

installServerErrorTracking();
import { globalLimiter, authLimiter, geoLimiter, uploadLimiter } from './middleware/rateLimit.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Za reverzní proxy (Vercel / lokální dev proxy) je potřeba věřit
// prvnímu hopu, jinak rate-limiter vidí všechny klienty pod jednou IP.
app.set('trust proxy', 1);

// Security headers. Tohle je čistě JSON API (frontend se servíruje staticky
// přes Vercel — jeho hlavičky řeší vercel.json), takže CSP může být maximálně
// přísná: nic se odsud nesmí spouštět ani embedovat.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'same-site' },
  frameguard: { action: 'deny' },
}));

// Explicit origin allowlist. Never fall back to '*' — a wildcard combined with
// `credentials: true` is invalid and unsafe. Unknown origins are rejected.
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'https://journeo.vorlos.eu',
  'http://localhost:5173',
].filter(Boolean);

app.use(cors({
  origin(origin, cb) {
    // Allow same-origin / server-to-server requests (no Origin header) and any
    // allowlisted browser origin.
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));
// 1 MB stačí i na dlouhé poznámky; větší tělo by jen zatížilo DB (každá
// položka výletu je INSERT) a nic legitimního tolik neposílá.
app.use(express.json({ limit: '1mb' }));

// Nahrané fotky (profilovky, obálky). Na VPS je servíruje Caddy přímo
// z MEDIA_ROOT a sem se nedostanou; tohle je pro lokální vývoj.
// Klíč souboru se při každé změně mění, takže cache může být napořád.
app.use('/media', express.static(MEDIA_ROOT, {
  index: false,
  dotfiles: 'ignore',
  immutable: true,
  maxAge: '365d',
  setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
}));
app.use('/media', (req, res) => res.status(404).end());

// Globální rate limit na všechny API cally.
app.use('/api', globalLimiter);
app.use(requestContext);

app.use('/api/public', publicRoutes);
// Vercel Cron jobs (secured by CRON_SECRET, not user JWTs).
app.use('/api/cron', cronRoutes);
app.use('/api/collect', collectRoutes);
// Přísnější limit na citlivé auth endpointy (login, register, reset…).
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/trips/:id/cover', auth, blockGuests, uploadLimiter, coverRoutes);
app.use('/api/trips', auth, tripRoutes);
app.use('/api/places', auth, placeRoutes);
// Geokódování jde přes nás (cache + dodržení Nominatim policy), proto
// vlastní limiter navázaný na uživatele — auth musí běžet před ním.
app.use('/api/geo', auth, geoLimiter, geoRoutes);
app.use('/api/settings', auth, settingsRoutes);
// Přátelé potřebují identitu — host je odemkne registrací.
app.use('/api/friends', auth, blockGuests, friendRoutes);
app.use('/api/profile/avatar', auth, blockGuests, uploadLimiter, avatarRoutes);
app.use('/api/profile', auth, profileRoutes);
app.use('/api/votes', auth, voteRoutes);
app.use('/api/notifications', auth, notificationRoutes);
app.use('/api/stats', auth, statsRoutes);
app.use('/api/admin', adminAuth, adminRoutes);


app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Poslední záchranná síť. Každá routa má vlastní try/catch a posílá
// { error } sama, takže sem se běžně nechodí — jen když něco proklouzne
// mimo (např. chyba v middlewaru). Bez tohohle by Express poslal svoji
// vlastní HTML odpověď místo JSON ve tvaru, který čeká zbytek API.
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Něco se pokazilo. Zkuste to prosím znovu.' });
});

async function start() {
  console.log('Volám testConnection()...');
  await testConnection();
  await ensureMediaDirs();
  console.log('testConnection() dokončeno.');
  app.listen(PORT, () => {
    console.log(`🚀 Journeo API server běží na http://localhost:${PORT}`);
  });
}

if (process.env.NODE_ENV !== 'production') {
  start();
}

export default app;
