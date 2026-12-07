import { API_BASE } from '../services/api';

// ── Nahrané fotky (profilovky, obálky výletů) ───────────────
// API vrací jen klíč souboru; cestu skládáme tady. V produkci je API na
// stejné doméně (/api), lokálně na jiném portu — fotky servíruje stejný
// původ jako API (server/index.js, na VPS Caddy).
const API_ORIGIN = /^https?:\/\//.test(API_BASE) ? new URL(API_BASE).origin : '';
const KEY_RE = /^[A-Za-z0-9_-]{22}$/;

const mediaUrl = (path) => `${API_ORIGIN}${path}`;

export const getAvatarImage = (user) => {
  const key = user?.avatar_image ?? user?.avatarImage ?? null;
  return KEY_RE.test(key || '') ? key : null;
};

export const avatarSrc = (key) => (KEY_RE.test(key || '') ? mediaUrl(`/media/avatars/${key}.webp`) : null);

// Předpřipravené obálky: v cover_image jako „preset:<id>“, soubory ve
// statických public/covers (generuje server/scripts/gen-cover-presets.mjs;
// seznam musí sedět s COVER_PRESETS v server/lib/media.js).
export const COVER_PRESETS = [
  'mountains', 'sea', 'city', 'forest', 'lake', 'desert',
  'snow', 'aurora', 'tropic', 'countryside', 'road', 'sunset',
];
const PRESET_RE = /^preset:([a-z]+)$/;
export const coverPresetId = (trip) => {
  const id = PRESET_RE.exec(trip?.coverImage || '')?.[1];
  return id && COVER_PRESETS.includes(id) ? id : null;
};
export const presetThumbSrc = (id) => `/covers/${id}-480.webp`;

export const hasCover = (trip) => KEY_RE.test(trip?.coverImage || '') || Boolean(coverPresetId(trip));
export const hasPhotoCover = (trip) => KEY_RE.test(trip?.coverImage || '');

// small = 1200 px (karty, miniatury), large = 2400 px (banner, OG)
export const coverSrc = (trip, size = 'small') => {
  const width = size === 'large' ? 2400 : 1200;
  const preset = coverPresetId(trip);
  if (preset) return `/covers/${preset}-${width}.webp`;
  return hasPhotoCover(trip) ? mediaUrl(`/media/covers/${trip.coverImage}-${width}.webp`) : null;
};

export const coverSrcSet = (trip) =>
  hasCover(trip) ? `${coverSrc(trip, 'small')} 1200w, ${coverSrc(trip, 'large')} 2400w` : undefined;

// object-position podle bodu zaostření — stejný výřez na banneru i kartách.
export const coverPosition = (trip) =>
  `${Number.isFinite(trip?.coverFocusX) ? trip.coverFocusX : 50}% ${Number.isFinite(trip?.coverFocusY) ? trip.coverFocusY : 50}%`;

// ── Příprava souboru před nahráním ──────────────────────────
export const ACCEPT_IMAGES = 'image/jpeg,image/png,image/webp,image/avif';
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_SIDE = 2560;

export class ImagePrepError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const isHeic = (file) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || '');

// Zkontroluje typ a velikost a velkou fotku zmenší na max. 2560 px (méně
// dat z mobilu, rychlejší nahrání). Server ji stejně zpracuje znovu.
export const prepareImage = async (file) => {
  if (!file) throw new ImagePrepError('FILE_MISSING');
  if (isHeic(file)) throw new ImagePrepError('HEIC_UNSUPPORTED');
  if (file.type && !ACCEPT_IMAGES.split(',').includes(file.type)) throw new ImagePrepError('UNSUPPORTED_FORMAT');

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Prohlížeč obrázek neumí dekódovat (např. AVIF ve starém Safari) —
    // necháme rozhodnout server, pokud se vejde do limitu.
    if (file.size > MAX_BYTES) throw new ImagePrepError('FILE_TOO_LARGE');
    return { file, width: null, height: null };
  }

  const { width, height } = bitmap;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  if (scale === 1 && file.size <= 3 * 1024 * 1024) {
    bitmap.close?.();
    return { file, width, height };
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) {
    if (file.size > MAX_BYTES) throw new ImagePrepError('FILE_TOO_LARGE');
    return { file, width, height };
  }
  const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
  return { file: new File([blob], name, { type: 'image/jpeg' }), width: canvas.width, height: canvas.height };
};

// Kód chyby (z prepareImage nebo z API) → klíč překladu media.errors.*
const KNOWN = new Set([
  'FILE_MISSING', 'FILE_TOO_LARGE', 'HEIC_UNSUPPORTED', 'UNSUPPORTED_FORMAT', 'INVALID_IMAGE',
  'TOO_MANY_PIXELS', 'TOO_SMALL', 'RATE_LIMITED', 'NETWORK', 'INVALID_PRESET', 'GOOGLE_PICTURE_MISSING', 'GOOGLE_PICTURE_FAILED',
]);
export const mediaErrorKey = (err) => `media.errors.${KNOWN.has(err?.code) ? err.code : 'generic'}`;
