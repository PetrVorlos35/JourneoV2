import rateLimit from 'express-rate-limit';
import DbRateStore from '../lib/dbRateStore.js';
import pool from '../config/db.js';

// ============================================================
// Rate limiting
//
// Globální limiter běží in-memory: na Vercel serverless má každá
// warm lambda vlastní počítadlo, ale jako hrubá ochrana proti
// zaplavení to stačí a nestojí to DB query na každý request.
//
// Auth limiter (hádání hesel, enumerace e-mailů) je naopak
// bezpečnostní kontrola — ten počítá přes DB (`lib/dbRateStore.js`),
// takže limit platí globálně napříč instancemi, stejně jako
// DB cooldown na OTP kódy v `lib/otpThrottle.js`.
// ============================================================

const isProd = process.env.NODE_ENV === 'production';

// Společné chování: vracíme JSON ve stejném tvaru jako zbytek API
// ({ error }) a posíláme standardní hlavičky RateLimit-* + Retry-After.
const common = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
};

// Kolik sekund zbývá do konce okna. Posíláme ho i v těle (retryAfter),
// protože hlavičku Retry-After prohlížeč z jiné domény bez expose-headers
// nepřečte.
const secondsLeft = (req, windowMs) => {
  const reset = req.rateLimit?.resetTime;
  const seconds = reset instanceof Date
    ? Math.ceil((reset.getTime() - Date.now()) / 1000)
    : Math.ceil(windowMs / 1000);
  return Math.max(1, seconds);
};

// Česká množná čísla minut: 1 minutu, 2–4 minuty, 5+ minut.
const czMinutes = (n) => (n === 1 ? '1 minutu' : n >= 2 && n <= 4 ? `${n} minuty` : `${n} minut`);
export const retryMinutes = (seconds) => Math.max(1, Math.ceil(seconds / 60));

// Hláška s důvodem a časem: „Moc pokusů. Z bezpečnostních důvodů zkuste
// přihlášení znovu za 15 minut.“ Frontend podle `code` a `retryAfter`
// skládá vlastní přeloženou hlášku.
const tooManyAttempts = (action) => (req, res, next, options) => {
  const retryAfter = secondsLeft(req, options.windowMs);
  res.status(options.statusCode).json({
    error: `Moc pokusů. Z bezpečnostních důvodů ${action} znovu za ${czMinutes(retryMinutes(retryAfter))}.`,
    code: 'RATE_LIMITED',
    retryAfter,
  });
};

// ── Globální limit pro všechny /api cally ───────────────────
// Velkorysý strop, aby normální používání appky (dashboard
// načítá víc endpointů najednou) nikdy nenarazilo, ale jeden
// klient nemohl appku zaplavit tisíci requesty.
export const globalLimiter = rateLimit({
  ...common,
  windowMs: 60 * 1000, // 1 minuta
  max: 300, // max 300 requestů / minutu / IP
  message: { error: 'Příliš mnoho požadavků. Zkuste to prosím za chvíli.' },
});

// ── Limit na geokódování ────────────────────────────────────
// /api/geo posílá dotazy dál na Nominatim, jehož usage policy je
// férová jen dokud ji dodržujeme. Limit počítáme per uživatel (ne IP)
// přes DB, ať ho jeden účet nevyčerpá napříč instancemi. Většina
// dotazů stejně padne do `geocode_cache` a k Nominatimu se nedostane.
export const geoLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000, // 1 hodina
  max: 200, // max 200 dotazů / hodinu / uživatel
  store: new DbRateStore('geo'),
  keyGenerator: (req) => `u${req.userId}`,
  message: { error: 'Příliš mnoho dotazů na mapu. Zkuste to prosím za chvíli.' },
});

// ── Přísnější limit pro citlivé auth endpointy ──────────────
// Login / register / verify / resend / reset hesla. Chrání
// před hádáním hesel, enumerací e-mailů a spamem.
export const authLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000, // 15 minut
  max: 40, // max 40 pokusů / 15 min / IP
  store: new DbRateStore('auth'),
  handler: tooManyAttempts('zkuste přihlášení'),
  // Úspěšné GETy (např. /auth/me) nezapočítáváme, ať legitimní
  // používání nenarazí na strop.
  skip: (req) => req.method === 'GET',
});

// ── Zakládání zkušebních účtů (hosté) ───────────────────────
// Host vzniká bez e-mailu, takže jediná brzda proti skriptu, který by
// zakládal tisíce účtů, je strop na IP (přes DB, platí napříč instancemi).
// Celkový hodinový strop hlídá přímo routa (GUEST_HOURLY_CAP).
export const guestLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000, // 1 hodina
  max: 5, // max 5 zkušebních účtů / hodinu / IP
  store: new DbRateStore('guest'),
  message: {
    error: 'Zkušební režim jste teď spustili už několikrát. Zaregistrujte se, je to zdarma.',
    code: 'GUEST_RATE_LIMIT',
  },
});

// ── Pokusy o OTP kód (ověření e-mailu, reset hesla) ─────────
// Kód má 6 číslic, takže limit na IP nestačí — útočník s víc IP by ho
// mohl uhádnout. Počítáme proto špatné pokusy na e-mail a typ kódu
// (přes DB, napříč instancemi). Po vyčerpání se kód zneplatní a je
// potřeba si nechat poslat nový.
export const OTP_MAX_ATTEMPTS = 5;

const otpEmail = (req) => String(req.body?.email || '').trim().toLowerCase();

export const otpAttemptLimiter = (type) => rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000, // stejně dlouho jako platnost kódu
  max: OTP_MAX_ATTEMPTS,
  store: new DbRateStore(`otp-${type}`),
  keyGenerator: otpEmail,
  // Úspěšné ověření se nepočítá, jen špatné kódy.
  skipSuccessfulRequests: true,
  handler: async (req, res, next, options) => {
    try {
      await pool.query('DELETE FROM verification_tokens WHERE email = ? AND type = ?', [otpEmail(req), type]);
    } catch (err) {
      console.error('OTP invalidate failed:', err.message);
    }
    const retryAfter = secondsLeft(req, options.windowMs);
    res.status(options.statusCode).json({
      error: `Moc špatných pokusů. Kód jsme z bezpečnostních důvodů zneplatnili, nový si nechte poslat za ${czMinutes(retryMinutes(retryAfter))}.`,
      code: 'OTP_LOCKED',
      retryAfter,
    });
  },
});

// ── Změna e-mailu v Nastavení ───────────────────────────────
// Žádost (ověří heslo a pošle kód na novou adresu) i opětovné poslání
// kódu. Strop na uživatele brání hádání hesla přes ukradenou session
// i rozesílání e-mailů na cizí adresy.
export const emailChangeRequestLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000, // 1 hodina
  max: 6, // max 6 žádostí / hodinu / uživatel
  store: new DbRateStore('email-change'),
  keyGenerator: (req) => `u${req.userId}`,
  handler: tooManyAttempts('zkuste změnu e-mailu'),
});

// Špatné kódy při potvrzení nové adresy — jako otpAttemptLimiter,
// jen klíčem je účet (nová adresa se v těle neposílá).
export const emailChangeAttemptLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000, // stejně dlouho jako platnost kódu
  max: OTP_MAX_ATTEMPTS,
  store: new DbRateStore('otp-EMAIL_CHANGE'),
  keyGenerator: (req) => `u${req.userId}`,
  skipSuccessfulRequests: true,
  handler: async (req, res, next, options) => {
    try {
      await pool.query('DELETE FROM verification_tokens WHERE user_id = ? AND type = "EMAIL_CHANGE"', [req.userId]);
    } catch (err) {
      console.error('Email change OTP invalidate failed:', err.message);
    }
    const retryAfter = secondsLeft(req, options.windowMs);
    res.status(options.statusCode).json({
      error: `Moc špatných pokusů. Kód jsme z bezpečnostních důvodů zneplatnili, nový si nechte poslat za ${czMinutes(retryMinutes(retryAfter))}.`,
      code: 'OTP_LOCKED',
      retryAfter,
    });
  },
});

// ── Zjišťování, jestli e-mail má účet ───────────────────────
// /auth/check-email řídí přihlašovací flow (heslo vs. registrace), takže
// ze své podstaty prozrazuje existenci účtu. Běžný člověk ho zavolá
// párkrát; přísný strop na IP brání hromadnému procházení e-mailů.
export const checkEmailLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000, // 1 hodina
  max: 15, // max 15 dotazů / hodinu / IP
  store: new DbRateStore('check-email'),
  handler: tooManyAttempts('zkuste přihlášení'),
});

// ── Žádosti o přátelství ────────────────────────────────────
// Každá žádost posílá adresátovi e-mail se jménem odesílatele (které si
// odesílatel nastavuje sám), takže bez stropu by šlo přes náš SMTP
// rozesílat spam. Počítáme na uživatele, přes DB.
export const friendRequestLimiter = rateLimit({
  ...common,
  windowMs: 24 * 60 * 60 * 1000, // 1 den
  max: 30, // max 30 žádostí / den / uživatel
  store: new DbRateStore('friend-request'),
  keyGenerator: (req) => `u${req.userId}`,
  message: { error: 'Dnes jste poslali hodně žádostí o přátelství. Zkuste to prosím zítra.' },
});

// ── Veřejný sběr analytiky a chyb (/api/collect) ────────────
// Endpoint je bez přihlášení, takže potřebuje strop platný napříč
// instancemi (in-memory limiter má každá lambda vlastní).
export const collectLimiter = rateLimit({
  ...common,
  windowMs: 60 * 1000, // 1 minuta
  max: 60, // max 60 dávek / minutu / IP
  store: new DbRateStore('collect'),
  message: { error: 'Příliš mnoho požadavků.' },
});

// ── Import míst z itineráře ─────────────────────────────────
// Jeden import geokóduje až 30 lokací přes Nominatim, proto má vlastní
// strop na uživatele (běžný /api/geo limiter by počítal jen 1 zásah).
export const importLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000, // 1 hodina
  max: 20, // max 20 importů / hodinu / uživatel
  store: new DbRateStore('import'),
  keyGenerator: (req) => `u${req.userId}`,
  message: { error: 'Příliš mnoho importů. Zkuste to prosím za chvíli.' },
});

// ── Nahrávání fotek (profilovka, obálka) ────────────────────
// Každé nahrání zpracovává sharp a zapisuje na disk, proto vlastní strop
// na uživatele, přes DB.
export const uploadLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000, // 1 hodina
  max: 30, // max 30 nahrání / hodinu / uživatel
  store: new DbRateStore('upload'),
  keyGenerator: (req) => `u${req.userId}`,
  skip: (req) => req.method !== 'POST',
  handler: tooManyAttempts('nahrajte fotku'),
});
