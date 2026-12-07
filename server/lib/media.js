import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import multer from 'multer';
import pool from '../config/db.js';

// ── Média: profilovky a obálky výletů ───────────────────────
// Soubory leží na disku pod náhodným klíčem (16 B → 22 znaků base64url),
// v DB je jen klíč. Na VPS je servíruje Caddy z /media/* (immutable cache,
// klíč se při každé změně mění), lokálně Express (index.js).
//
// Každý obrázek projde sharp: otočení podle EXIF, ořez, zmenšení, WebP.
// sharp ve výchozím stavu zahodí všechna metadata (EXIF s GPS, ICC…),
// takže ven nikdy nejde originál ani poloha, kde fotka vznikla.
//
// Kopie výletu sdílí klíč obálky s originálem. Soubor se proto maže, až
// na klíč neodkazuje žádný řádek (releaseCover/releaseAvatar), a noční
// úklid (sweepOrphans) dorovná vše, co se smazalo kaskádou.

const serverDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const MEDIA_ROOT = process.env.MEDIA_ROOT || path.join(serverDir, 'media');
const AVATAR_DIR = path.join(MEDIA_ROOT, 'avatars');
const COVER_DIR = path.join(MEDIA_ROOT, 'covers');

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const AVATAR_SIZE = 512;
const COVER_WIDTHS = [2400, 1200];
const MIN_COVER_WIDTH = 640;
const MIN_AVATAR_SIDE = 96;
// Soubor zapsaný před méně než hodinou může patřit nahrávání, které ještě
// nestihlo zapsat klíč do DB — úklid na něj nesahá.
const ORPHAN_GRACE_MS = 60 * 60 * 1000;

const KEY_RE = /^[A-Za-z0-9_-]{22}$/;
export const isMediaKey = (key) => typeof key === 'string' && KEY_RE.test(key);

// Předpřipravené obálky (ilustrace v public/covers, generuje je
// scripts/gen-cover-presets.mjs). V trips.cover_image jako „preset:<id>“ —
// dvojtečka v náhodném klíči nikdy není, takže se nepletou s nahranými
// a úklid (release*, sweepOrphans) je přeskočí.
export const COVER_PRESETS = [
  'mountains', 'sea', 'city', 'forest', 'lake', 'desert',
  'snow', 'aurora', 'tropic', 'countryside', 'road', 'sunset',
];
export const presetCoverKey = (id) => (COVER_PRESETS.includes(id) ? `preset:${id}` : null);
const newKey = () => crypto.randomBytes(16).toString('base64url');

sharp.cache(false);

export class MediaError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// Česky pro API ({ error }), frontend skládá vlastní přeložené hlášky podle `code`.
const MESSAGES = {
  FILE_MISSING: 'Vyberte prosím fotku.',
  FILE_TOO_LARGE: 'Fotka je moc velká. Maximum je 10 MB.',
  HEIC_UNSUPPORTED: 'Formát HEIC zatím neumíme. Uložte fotku jako JPEG, nebo ji vyberte přes Fotky v telefonu.',
  UNSUPPORTED_FORMAT: 'Tenhle formát neumíme. Nahrajte JPEG, PNG, WebP nebo AVIF.',
  INVALID_IMAGE: 'Soubor není platný obrázek.',
  TOO_MANY_PIXELS: 'Fotka má příliš vysoké rozlišení. Zmenšete ji prosím pod 40 Mpx.',
  TOO_SMALL: 'Fotka je moc malá. Vyberte prosím větší.',
  GOOGLE_PICTURE_MISSING: 'K účtu není připojená fotka z Googlu.',
  GOOGLE_PICTURE_FAILED: 'Fotku z Googlu se nepodařilo stáhnout. Zkuste to prosím později.',
};

export const sendMediaError = (res, err, fallback) => {
  if (err instanceof MediaError) {
    return res.status(err.status).json({ error: MESSAGES[err.code] || fallback, code: err.code });
  }
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
};

// ── Příjem souboru ──────────────────────────────────────────
// Jeden soubor v poli `file`, v paměti (max 10 MB), ostatní pole jako text.
const multerSingle = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 8, fieldSize: 200 },
}).single('file');

export const receiveImage = (req, res, next) => {
  multerSingle(req, res, (err) => {
    if (!err) {
      if (!req.file?.buffer?.length) return sendMediaError(res, new MediaError('FILE_MISSING'));
      return next();
    }
    if (err instanceof multer.MulterError) {
      const code = err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'INVALID_IMAGE';
      return sendMediaError(res, new MediaError(code, code === 'FILE_TOO_LARGE' ? 413 : 400));
    }
    return sendMediaError(res, err, 'Fotku se nepodařilo přijmout.');
  });
};

// ── Ověření a zpracování ────────────────────────────────────
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'heif']);

// Rozměry po otočení podle EXIF (orientace 5–8 prohazuje šířku a výšku).
const inspect = async (buffer) => {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: false }).metadata();
  } catch {
    throw new MediaError('INVALID_IMAGE');
  }
  if (!meta.width || !meta.height) throw new MediaError('INVALID_IMAGE');
  if (meta.format === 'heif' && meta.compression !== 'av1') throw new MediaError('HEIC_UNSUPPORTED');
  if (!ACCEPTED.has(meta.format)) throw new MediaError('UNSUPPORTED_FORMAT');
  if (meta.width * meta.height > MAX_INPUT_PIXELS) throw new MediaError('TOO_MANY_PIXELS');
  const swap = (meta.orientation || 1) >= 5;
  return { width: swap ? meta.height : meta.width, height: swap ? meta.width : meta.height };
};

const pipeline = (buffer) =>
  sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
    // Animované GIF/WebP: bere se první snímek.
    .rotate();

const pct = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : fallback;
};

// Ořez profilovky z procent (react-easy-crop vrací croppedArea v %):
// x, y = levý horní roh, size = šířka čtverce v % šířky obrázku.
export const avatarCrop = (body, { width, height }) => {
  const short = Math.min(width, height);
  let side = Math.round((pct(body.cropWidth, (short / width) * 100) / 100) * width);
  side = Math.max(1, Math.min(side, short));
  const centerLeft = Math.round((width - side) / 2);
  const centerTop = Math.round((height - side) / 2);
  const left = body.cropX == null ? centerLeft : Math.round((pct(body.cropX, 0) / 100) * width);
  const top = body.cropY == null ? centerTop : Math.round((pct(body.cropY, 0) / 100) * height);
  return {
    left: Math.max(0, Math.min(left, width - side)),
    top: Math.max(0, Math.min(top, height - side)),
    width: side,
    height: side,
  };
};

const writeAtomic = async (target, data) => {
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, data, { mode: 0o644 });
  await fs.rename(tmp, target);
};

export const ensureMediaDirs = async () => {
  await fs.mkdir(AVATAR_DIR, { recursive: true });
  await fs.mkdir(COVER_DIR, { recursive: true });
};

export const saveAvatar = async (buffer, crop = {}) => {
  const dims = await inspect(buffer);
  if (Math.min(dims.width, dims.height) < MIN_AVATAR_SIDE) throw new MediaError('TOO_SMALL');
  const region = avatarCrop(crop, dims);
  const square = await pipeline(buffer)
    .extract(region)
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
    .toBuffer();
  const [webp, jpeg] = await Promise.all([
    sharp(square).webp({ quality: 82, effort: 5 }).toBuffer(),
    // JPEG jen pro náhledové obrázky sdílení (api/og.js), Satori WebP neumí.
    sharp(square).resize(256, 256).jpeg({ quality: 82, mozjpeg: true }).toBuffer(),
  ]);
  await ensureMediaDirs();
  const key = newKey();
  await Promise.all([
    writeAtomic(path.join(AVATAR_DIR, `${key}.webp`), webp),
    writeAtomic(path.join(AVATAR_DIR, `${key}.jpg`), jpeg),
  ]);
  return key;
};

export const saveCover = async (buffer) => {
  const dims = await inspect(buffer);
  if (dims.width < MIN_COVER_WIDTH || dims.height < 240) throw new MediaError('TOO_SMALL');
  await ensureMediaDirs();
  const key = newKey();
  const outputs = await Promise.all(COVER_WIDTHS.map((w) =>
    pipeline(buffer)
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: w > 1600 ? 78 : 80, effort: 5 })
      .toBuffer()
  ));
  await Promise.all(outputs.map((data, i) => writeAtomic(path.join(COVER_DIR, `${key}-${COVER_WIDTHS[i]}.webp`), data)));
  await renderCoverOg(key, 50, 50);
  return key;
};

// Náhled pro sdílení odkazu (1200×630 JPEG, api/og.js): výřez podle bodu
// zaostření, proto se přegeneruje i při posunutí obálky.
const OG_W = 1200;
const OG_H = 630;
export const renderCoverOg = async (key, focusX = 50, focusY = 50) => {
  if (!isMediaKey(key)) return;
  const source = path.join(COVER_DIR, `${key}-${COVER_WIDTHS[0]}.webp`);
  const { width, height } = await sharp(source).metadata();
  const scale = Math.max(OG_W / width, OG_H / height);
  const w = Math.max(OG_W, Math.round(width * scale));
  const h = Math.max(OG_H, Math.round(height * scale));
  const out = await sharp(source)
    .resize(w, h)
    .extract({
      left: Math.round(((w - OG_W) * focusX) / 100),
      top: Math.round(((h - OG_H) * focusY) / 100),
      width: OG_W,
      height: OG_H,
    })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
  await writeAtomic(path.join(COVER_DIR, `${key}-og.jpg`), out);
};

// ── Fotka z Google účtu ─────────────────────────────────────
// Jen https z googleusercontent.com (ochrana proti SSRF), max 5 MB, 6 s.
const GOOGLE_HOST_RE = /(^|\.)googleusercontent\.com$/i;
export const isGooglePictureUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && GOOGLE_HOST_RE.test(url.hostname);
  } catch {
    return false;
  }
};

export const fetchGooglePicture = async (pictureUrl) => {
  if (!isGooglePictureUrl(pictureUrl)) throw new MediaError('GOOGLE_PICTURE_MISSING');
  // Google vrací miniaturu (=s96-c); o velikost 512 si řekneme v URL.
  const url = pictureUrl.replace(/=s\d+(-c)?$/, '=s512-c');
  let response;
  try {
    response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(6000) });
  } catch {
    throw new MediaError('GOOGLE_PICTURE_FAILED', 502);
  }
  if (!response.ok) throw new MediaError('GOOGLE_PICTURE_FAILED', 502);
  const length = Number(response.headers.get('content-length') || 0);
  if (length > 5 * 1024 * 1024) throw new MediaError('GOOGLE_PICTURE_FAILED', 502);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 5 * 1024 * 1024) throw new MediaError('GOOGLE_PICTURE_FAILED', 502);
  return buffer;
};

// ── Mazání ──────────────────────────────────────────────────
const unlinkQuiet = async (file) => {
  try {
    await fs.unlink(file);
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('Media unlink failed:', file, err.message);
  }
};

const avatarFiles = (key) => [path.join(AVATAR_DIR, `${key}.webp`), path.join(AVATAR_DIR, `${key}.jpg`)];
const coverFiles = (key) => [
  ...COVER_WIDTHS.map((w) => path.join(COVER_DIR, `${key}-${w}.webp`)),
  path.join(COVER_DIR, `${key}-og.jpg`),
];

// Smaže soubory, pokud na klíč už nic neodkazuje. Volá se po commitu.
export const releaseAvatar = async (key, db = pool) => {
  if (!isMediaKey(key)) return;
  const [[row]] = await db.query('SELECT COUNT(*) AS n FROM users WHERE avatar_image = ?', [key]);
  if (Number(row.n) === 0) await Promise.all(avatarFiles(key).map(unlinkQuiet));
};

export const releaseCover = async (key, db = pool) => {
  if (!isMediaKey(key)) return;
  const [[row]] = await db.query('SELECT COUNT(*) AS n FROM trips WHERE cover_image = ?', [key]);
  if (Number(row.n) === 0) await Promise.all(coverFiles(key).map(unlinkQuiet));
};

export const releaseCovers = async (keys, db = pool) => {
  for (const key of new Set(keys.filter(isMediaKey))) await releaseCover(key, db);
};

// Klíče obálek výletů, které se chystáme natvrdo smazat (volat PŘED DELETE).
export const coverKeysWhere = async (where, params, db = pool) => {
  const [rows] = await db.query(`SELECT cover_image FROM trips WHERE cover_image IS NOT NULL AND ${where}`, params);
  return rows.map((r) => r.cover_image);
};

// ── Noční úklid ─────────────────────────────────────────────
// Soubory, na které nic neodkazuje (smazané kaskádou s uživatelem,
// hostem, výletem z admina…), starší než hodina.
export const sweepOrphans = async () => {
  const [[avatarRows], [coverRows]] = await Promise.all([
    pool.query('SELECT DISTINCT avatar_image AS k FROM users WHERE avatar_image IS NOT NULL'),
    pool.query('SELECT DISTINCT cover_image AS k FROM trips WHERE cover_image IS NOT NULL'),
  ]);
  const used = { avatars: new Set(avatarRows.map((r) => r.k)), covers: new Set(coverRows.map((r) => r.k)) };
  let removed = 0;
  for (const [dir, kind] of [[AVATAR_DIR, 'avatars'], [COVER_DIR, 'covers']]) {
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    for (const name of names) {
      const file = path.join(dir, name);
      const key = name.slice(0, 22);
      const stale = name.endsWith('.tmp') || !used[kind].has(key);
      if (!stale) continue;
      const stat = await fs.stat(file).catch(() => null);
      if (!stat || Date.now() - stat.mtimeMs < ORPHAN_GRACE_MS) continue;
      await unlinkQuiet(file);
      removed += 1;
    }
  }
  return removed;
};

// ── Tvar pro API ────────────────────────────────────────────
// Cesty jsou relativní (/media/…); web je servíruje ze stejné domény jako API.
export const avatarPath = (key) => (isMediaKey(key) ? `/media/avatars/${key}.webp` : null);
export const coverPaths = (key) =>
  isMediaKey(key) ? { large: `/media/covers/${key}-2400.webp`, small: `/media/covers/${key}-1200.webp` } : null;
