import { Router } from 'express';
import pool from '../config/db.js';
import { getTripRole } from '../lib/tripAccess.js';
import { track } from '../lib/analytics.js';
import { blockGuests } from '../lib/guest.js';
import {
  receiveImage, saveAvatar, saveCover, releaseAvatar, releaseCover, renderCoverOg,
  fetchGooglePicture, sendMediaError, MediaError, presetCoverKey,
} from '../lib/media.js';

// Montuje se v index.js za auth a uploadLimiter (jen POST). Profilovku
// hosté nemění vůbec, u obálky nesmí jen nahrávat — ilustraci si vyberou.

const focusValue = (value, fallback = 50) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : fallback;
};

// ── Profilovka: /api/profile/avatar ─────────────────────────
export const avatarRoutes = Router();

const setAvatar = async (userId, key) => {
  const [[current]] = await pool.query('SELECT avatar_image FROM users WHERE id = ?', [userId]);
  await pool.query('UPDATE users SET avatar_image = ? WHERE id = ?', [key, userId]);
  if (current?.avatar_image && current.avatar_image !== key) await releaseAvatar(current.avatar_image);
};

// POST (multipart: file + cropX, cropY, cropWidth v % obrázku)
avatarRoutes.post('/', receiveImage, async (req, res) => {
  try {
    const key = await saveAvatar(req.file.buffer, req.body);
    await setAvatar(req.userId, key);
    track(req, 'avatar_uploaded', { props: { source: 'upload' } });
    res.json({ avatar_image: key });
  } catch (err) {
    sendMediaError(res, err, 'Profilovku se nepodařilo uložit.');
  }
});

// POST /google — jednorázový import fotky z Google účtu k nám.
avatarRoutes.post('/google', async (req, res) => {
  try {
    const [[user]] = await pool.query('SELECT google_picture FROM users WHERE id = ?', [req.userId]);
    if (!user?.google_picture) throw new MediaError('GOOGLE_PICTURE_MISSING', 404);
    const buffer = await fetchGooglePicture(user.google_picture);
    const key = await saveAvatar(buffer);
    await setAvatar(req.userId, key);
    track(req, 'avatar_uploaded', { props: { source: 'google' } });
    res.json({ avatar_image: key });
  } catch (err) {
    sendMediaError(res, err, 'Fotku z Googlu se nepodařilo použít.');
  }
});

avatarRoutes.delete('/', async (req, res) => {
  try {
    await setAvatar(req.userId, null);
    track(req, 'avatar_removed');
    res.json({ avatar_image: null });
  } catch (err) {
    sendMediaError(res, err, 'Profilovku se nepodařilo odebrat.');
  }
});

// ── Obálka výletu: /api/trips/:id/cover ─────────────────────
export const coverRoutes = Router({ mergeParams: true });

// Obálku mění vlastník a editor; divák jen čte.
const requireEditor = async (req, res) => {
  const tripId = parseInt(req.params.id);
  if (!Number.isInteger(tripId)) {
    res.status(404).json({ error: 'Výlet nenalezen.' });
    return null;
  }
  const role = await getTripRole(tripId, req.userId);
  if (!role) {
    res.status(404).json({ error: 'Výlet nenalezen.' });
    return null;
  }
  if (role === 'viewer') {
    res.status(403).json({ error: 'Nemáte oprávnění upravovat tento výlet.' });
    return null;
  }
  return tripId;
};

const coverResponse = (row) => ({
  coverImage: row?.cover_image ?? null,
  coverFocusX: row?.cover_focus_x ?? 50,
  coverFocusY: row?.cover_focus_y ?? 50,
});

// POST (multipart: file + focusX, focusY)
coverRoutes.post('/', blockGuests, receiveImage, async (req, res) => {
  try {
    const tripId = await requireEditor(req, res);
    if (tripId == null) return;
    const [[current]] = await pool.query('SELECT cover_image FROM trips WHERE id = ?', [tripId]);
    const key = await saveCover(req.file.buffer);
    const focusX = focusValue(req.body.focusX);
    const focusY = focusValue(req.body.focusY);
    if (focusX !== 50 || focusY !== 50) await renderCoverOg(key, focusX, focusY);
    await pool.query(
      'UPDATE trips SET cover_image = ?, cover_focus_x = ?, cover_focus_y = ? WHERE id = ?',
      [key, focusX, focusY, tripId]
    );
    if (current?.cover_image) await releaseCover(current.cover_image);
    track(req, current?.cover_image ? 'cover_changed' : 'cover_added');
    res.json(coverResponse({ cover_image: key, cover_focus_x: focusX, cover_focus_y: focusY }));
  } catch (err) {
    sendMediaError(res, err, 'Obálku se nepodařilo uložit.');
  }
});

// PUT /preset { preset } — předpřipravená ilustrace místo fotky.
coverRoutes.put('/preset', async (req, res) => {
  try {
    const tripId = await requireEditor(req, res);
    if (tripId == null) return;
    const key = presetCoverKey(req.body?.preset);
    if (!key) return res.status(400).json({ error: 'Neznámá obálka.', code: 'INVALID_PRESET' });
    const [[current]] = await pool.query('SELECT cover_image FROM trips WHERE id = ?', [tripId]);
    await pool.query(
      'UPDATE trips SET cover_image = ?, cover_focus_x = 50, cover_focus_y = 50 WHERE id = ?',
      [key, tripId]
    );
    if (current?.cover_image && current.cover_image !== key) await releaseCover(current.cover_image);
    track(req, 'cover_preset_chosen', { props: { preset: req.body.preset, replaced: Boolean(current?.cover_image) } });
    res.json(coverResponse({ cover_image: key, cover_focus_x: 50, cover_focus_y: 50 }));
  } catch (err) {
    sendMediaError(res, err, 'Obálku se nepodařilo uložit.');
  }
});

// PATCH { focusX, focusY } — posunutí výřezu bez nového nahrání.
coverRoutes.patch('/', async (req, res) => {
  try {
    const tripId = await requireEditor(req, res);
    if (tripId == null) return;
    const focusX = focusValue(req.body?.focusX);
    const focusY = focusValue(req.body?.focusY);
    const [result] = await pool.query(
      'UPDATE trips SET cover_focus_x = ?, cover_focus_y = ? WHERE id = ? AND cover_image IS NOT NULL',
      [focusX, focusY, tripId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Výlet nemá obálku.' });
    const [[row]] = await pool.query('SELECT cover_image, cover_focus_x, cover_focus_y FROM trips WHERE id = ?', [tripId]);
    // Náhled pro sdílení odkazu sleduje výřez; chyba ho jen nechá postaru.
    await renderCoverOg(row.cover_image, focusX, focusY).catch((err) => console.warn('Cover OG render failed:', err.message));
    track(req, 'cover_repositioned');
    res.json(coverResponse(row));
  } catch (err) {
    sendMediaError(res, err, 'Výřez obálky se nepodařilo uložit.');
  }
});

coverRoutes.delete('/', async (req, res) => {
  try {
    const tripId = await requireEditor(req, res);
    if (tripId == null) return;
    const [[current]] = await pool.query('SELECT cover_image FROM trips WHERE id = ?', [tripId]);
    await pool.query('UPDATE trips SET cover_image = NULL, cover_focus_x = 50, cover_focus_y = 50 WHERE id = ?', [tripId]);
    if (current?.cover_image) await releaseCover(current.cover_image);
    track(req, 'cover_removed');
    res.json(coverResponse(null));
  } catch (err) {
    sendMediaError(res, err, 'Obálku se nepodařilo odebrat.');
  }
});
