import { Router } from 'express';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import pool from '../config/db.js';
import { GUEST_GRACE_DAYS } from '../lib/guest.js';
import { sendDueReminders } from '../lib/tripReminders.js';
import { sweepOrphans } from '../lib/media.js';

const router = Router();

// Ověření Vercel Cronu (Authorization: Bearer CRON_SECRET). Fail closed:
// bez nastaveného tajemství nic nepustí. Porovnání v konstantním čase.
const isCronAuthorized = (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(String(req.headers.authorization || ''));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

// ── GET /api/cron/purge-trash ───────────────────────────────
// Hard-deletes every trip that has been sitting in the trash for more
// than 30 days (child rows cascade via foreign keys). Invoked daily by
// a Vercel Cron Job (see vercel.json), which authenticates with
// `Authorization: Bearer ${CRON_SECRET}`. Fails closed: without a
// configured CRON_SECRET the endpoint refuses to run.
router.get('/purge-trash', async (req, res) => {
  if (!isCronAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const [result] = await pool.query(
      'DELETE FROM trips WHERE deleted_at IS NOT NULL AND deleted_at < NOW() - INTERVAL 30 DAY'
    );

    // Při té příležitosti vyhodíme i prošlé odpovědi Nominatimu
    // (TTL 30 dní, viz lib/geocode.js) — jinak by tabulka jen rostla.
    const [geocache] = await pool.query(
      'DELETE FROM geocode_cache WHERE created_at < NOW() - INTERVAL 30 DAY'
    );

    // Zkušební účty (hosté): 3 dny zkouška + 1 den jen pro čtení, pak pryč.
    // Výlety, místa a nastavení padnou kaskádou, analytika se jen odpojí.
    const [guests] = await pool.query(
      `DELETE FROM users WHERE is_guest = 1 AND guest_expires_at < NOW() - INTERVAL ${GUEST_GRACE_DAYS} DAY LIMIT 1000`
    );

    // Analytika se drží 13 měsíců (meziroční srovnání), vyřešené chyby 90 dní.
    const [events] = await pool.query(
      'DELETE FROM analytics_events WHERE created_at < NOW() - INTERVAL 13 MONTH LIMIT 50000'
    );
    // Nevyřešené chyby, které se 90 dní neopakovaly, taky pryč — /api/collect
    // je veřejný, takže by jinak tabulka mohla růst podvrženými záznamy.
    const [errors] = await pool.query(
      `DELETE FROM app_errors
       WHERE (resolved_at IS NOT NULL AND resolved_at < NOW() - INTERVAL 90 DAY)
          OR last_seen < NOW() - INTERVAL 90 DAY`
    );

    // Fotky, na které už nic neodkazuje (smazané výlety, účty, hosté).
    const mediaPurged = await sweepOrphans().catch((err) => {
      console.warn('Media sweep failed:', err.message);
      return null;
    });

    res.json({
      purged: result.affectedRows,
      mediaPurged,
      geocachePurged: geocache.affectedRows,
      eventsPurged: events.affectedRows,
      errorsPurged: errors.affectedRows,
      guestsPurged: guests.affectedRows,
    });
  } catch (err) {
    console.error('Purge trash error:', err);
    res.status(500).json({ error: 'Purge failed' });
  }
});

// ── GET /api/cron/trip-reminders ────────────────────────────
// Denně ráno: připomínka 3 dny před odjezdem (lib/tripReminders.js).
// Stejné zabezpečení jako purge-trash (CRON_SECRET, fail closed).
router.get('/trip-reminders', async (req, res) => {
  if (!isCronAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    res.json(await sendDueReminders());
  } catch (err) {
    console.error('Trip reminders error:', err);
    res.status(500).json({ error: 'Reminders failed' });
  }
});

export default router;
