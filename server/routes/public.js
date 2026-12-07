import { Router } from 'express';
import pool from '../config/db.js';

const router = Router();

// ── GET /api/public/trips/:token ────────────────────────────
// Returns trip data for anyone with the share link — no auth required
router.get('/trips/:token', async (req, res) => {
  try {
    const { token } = req.params;
    if (!token || token.length !== 64) {
      return res.status(404).json({ error: 'Odkaz není platný.' });
    }

    const [[trip]] = await pool.query(
      `SELECT t.id, t.title,
         DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate,
         DATE_FORMAT(t.end_date, '%Y-%m-%d') AS endDate,
         t.user_id AS ownerId,
         t.cover_image AS coverImage, t.cover_focus_x AS coverFocusX, t.cover_focus_y AS coverFocusY
       FROM trips t
       WHERE t.share_token = ? AND t.deleted_at IS NULL`,
      [token]
    );

    if (!trip) return res.status(404).json({ error: 'Výlet nenalezen nebo odkaz byl zrušen.' });

    const [[owner]] = await pool.query(
      'SELECT first_name, last_name, avatar_url, avatar_image FROM users WHERE id = ?',
      [trip.ownerId]
    );

    const [activities] = await pool.query(
      "SELECT id, day_index AS dayIndex, DATE_FORMAT(date, '%Y-%m-%d') AS date, title, plan, location FROM trip_activities WHERE trip_id = ? ORDER BY day_index ASC",
      [trip.id]
    );

    const [packingList] = await pool.query(
      'SELECT id, text, checked FROM trip_packing_items WHERE trip_id = ? ORDER BY created_at ASC',
      [trip.id]
    );

    const [documents] = await pool.query(
      'SELECT id, title, content FROM trip_documents WHERE trip_id = ? ORDER BY created_at ASC',
      [trip.id]
    );

    const [[{ likes }]] = await pool.query(
      'SELECT COUNT(*) AS likes FROM votes WHERE trip_id = ? AND value = 1',
      [trip.id]
    );

    res.json({
      trip: {
        id: trip.id,
        title: trip.title,
        startDate: trip.startDate,
        endDate: trip.endDate,
        coverImage: trip.coverImage,
        coverFocusX: trip.coverFocusX,
        coverFocusY: trip.coverFocusY,
        activities,
        packingList,
        documents,
      },
      owner: owner || null,
      likes: parseInt(likes),
    });
  } catch (err) {
    console.error('Public trip error:', err);
    res.status(500).json({ error: 'Chyba serveru.' });
  }
});

// ── GET /api/public/invite/:token ───────────────────────────
// Preview of a trip invite for someone who may not have an account yet.
// The trip itself isn't public, so this shows only its shape — title, dates,
// who's going (first names) and how much is planned — never the contents.
router.get('/invite/:token', async (req, res) => {
  try {
    const { token } = req.params;
    if (!token || token.length !== 64) {
      return res.status(404).json({ error: 'Pozvánka není platná.' });
    }

    const [[trip]] = await pool.query(
      `SELECT t.id, t.title,
         DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate,
         DATE_FORMAT(t.end_date, '%Y-%m-%d') AS endDate,
         t.user_id AS ownerId,
         t.cover_image AS coverImage, t.cover_focus_x AS coverFocusX, t.cover_focus_y AS coverFocusY
       FROM trips t
       WHERE t.invite_token = ? AND t.deleted_at IS NULL`,
      [token]
    );

    if (!trip) return res.status(404).json({ error: 'Pozvánka není platná nebo ji vlastník zrušil.' });

    const [[[owner]], [members], [[counts]]] = await Promise.all([
      pool.query('SELECT first_name, last_name, avatar_url, avatar_image FROM users WHERE id = ?', [trip.ownerId]),
      pool.query(
        `SELECT u.first_name, u.avatar_url, u.avatar_image
         FROM trip_collaborators tc JOIN users u ON u.id = tc.user_id
         WHERE tc.trip_id = ? ORDER BY tc.created_at ASC`,
        [trip.id]
      ),
      pool.query(
        `SELECT
           (SELECT COUNT(*) FROM trip_places WHERE trip_id = ?) AS places,
           (SELECT COUNT(*) FROM trip_packing_items WHERE trip_id = ?) AS packing,
           (SELECT COUNT(*) FROM trip_activities WHERE trip_id = ? AND plan != '') AS plannedDays,
           (SELECT COUNT(*) FROM trip_expenses WHERE trip_id = ?) AS expenses`,
        [trip.id, trip.id, trip.id, trip.id]
      ),
    ]);

    res.json({
      trip: {
        title: trip.title,
        startDate: trip.startDate,
        endDate: trip.endDate,
        coverImage: trip.coverImage,
        coverFocusX: trip.coverFocusX,
        coverFocusY: trip.coverFocusY,
      },
      owner: owner || null,
      members,
      counts: {
        places: parseInt(counts.places),
        packing: parseInt(counts.packing),
        plannedDays: parseInt(counts.plannedDays),
        expenses: parseInt(counts.expenses),
      },
    });
  } catch (err) {
    console.error('Public invite error:', err);
    res.status(500).json({ error: 'Chyba serveru.' });
  }
});

// ── GET /api/public/profile/:token ──────────────────────────
// Minimal public profile data for share/OG previews — no auth required
router.get('/profile/:token', async (req, res) => {
  try {
    const { token } = req.params;
    // Invite tokens are 32 hex chars (randomBytes(16)); allow a range to be safe.
    if (!token || !/^[a-f0-9]{16,64}$/i.test(token)) {
      return res.status(404).json({ error: 'Odkaz není platný.' });
    }

    const [[user]] = await pool.query(
      'SELECT first_name, last_name, avatar_url, avatar_image, bio FROM users WHERE invite_token = ?',
      [token]
    );

    if (!user) return res.status(404).json({ error: 'Profil nenalezen nebo odkaz byl zrušen.' });

    res.json({
      firstName: user.first_name,
      lastName: user.last_name,
      avatarUrl: user.avatar_url,
      avatarImage: user.avatar_image,
      bio: user.bio || null,
    });
  } catch (err) {
    console.error('Public profile error:', err);
    res.status(500).json({ error: 'Chyba serveru.' });
  }
});

export default router;
