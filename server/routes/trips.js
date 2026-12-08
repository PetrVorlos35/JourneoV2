import { Router } from 'express';
import { randomBytes } from 'crypto';
import { waitUntil } from '@vercel/functions';
import pool from '../config/db.js';
import { getTripRole } from '../lib/tripAccess.js';
import { calculateBalances } from '../lib/balances.js';
import { sendSettlementEmail } from '../lib/mailer.js';
import { wantsEmail } from '../lib/emailPrefs.js';
import { getRate, getUserCurrency, isSupportedCurrency, makeConverter } from '../lib/rates.js';
import { track } from '../lib/analytics.js';
import { coverKeysWhere, releaseCovers } from '../lib/media.js';
import { blockGuests, guestTripLimitReached, guestTripLimitResponse } from '../lib/guest.js';

const router = Router();

const CURRENCY_SYMBOLS = { CZK: 'Kč', EUR: '€', USD: '$', GBP: '£', PLN: 'zł', HUF: 'Ft' };
const formatAmountLabel = (amount, currency = 'CZK', locale = 'cs') => {
  const symbol = CURRENCY_SYMBOLS[currency] || currency;
  return `${Number(amount).toLocaleString(locale)} ${symbol}`;
};

// Sloupce výdaje včetně původní měny (výdaj zadaný v cizí měně).
const EXPENSE_COLUMNS = `id, description, amount, category, DATE_FORMAT(date, '%Y-%m-%d') AS date, paid_by AS paidBy,
  original_amount AS originalAmount, original_currency AS originalCurrency, exchange_rate AS exchangeRate,
  DATE_FORMAT(rate_date, '%Y-%m-%d') AS rateDate, rate_source AS rateSource`;

// Výdaj ve tvaru API; cizí měna jen tam, kde výdaj nebyl zadaný v měně výletu.
const shapeExpense = (e, splits) => ({
  id: e.id.toString(),
  description: e.description,
  amount: parseFloat(e.amount),
  category: e.category,
  date: e.date,
  paidBy: e.paidBy != null ? e.paidBy : null,
  splits,
  ...(e.originalCurrency ? {
    originalAmount: parseFloat(e.originalAmount),
    originalCurrency: e.originalCurrency,
    exchangeRate: parseFloat(e.exchangeRate),
    rateDate: e.rateDate,
    rateSource: e.rateSource,
  } : {}),
});

// Loads a trip's expenses together with their splits, shaped for the API.
// `db` may be the pool or an active transaction connection.
const fetchExpensesWithSplits = async (tripId, db = pool) => {
  const [expenses] = await db.query(
    `SELECT ${EXPENSE_COLUMNS} FROM trip_expenses WHERE trip_id = ? ORDER BY created_at DESC`,
    [tripId]
  );

  const [splits] = await db.query(
    `SELECT es.expense_id AS expenseId, es.user_id AS userId, es.amount
     FROM expense_splits es
     JOIN trip_expenses te ON te.id = es.expense_id
     WHERE te.trip_id = ?`,
    [tripId]
  );

  const splitsByExpense = new Map();
  for (const s of splits) {
    if (!splitsByExpense.has(s.expenseId)) splitsByExpense.set(s.expenseId, []);
    splitsByExpense.get(s.expenseId).push({ userId: s.userId, amount: parseFloat(s.amount) });
  }

  return expenses.map((e) => shapeExpense(e, splitsByExpense.get(e.id) || []));
};

// Loads recorded settle-up payments for a trip (compensating transactions).
const fetchSettlements = async (tripId, db = pool) => {
  const [rows] = await db.query(
    'SELECT from_user_id AS fromUserId, to_user_id AS toUserId, amount FROM trip_settlements WHERE trip_id = ?',
    [tripId]
  );
  return rows.map((r) => ({
    fromUserId: r.fromUserId,
    toUserId: r.toUserId,
    amount: parseFloat(r.amount),
  }));
};

const formatDateForDb = (date) => {
  if (!date) return null;
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  if (typeof date === 'string') return date.split('T')[0].split(' ')[0];
  if (date instanceof Date) return date.toISOString().split('T')[0];
  return date;
};

// Nejvíc položek v jednom PUT /api/trips/:id (dny jsou omezené délkou výletu).
const TRIP_LIST_LIMITS = { activities: 101, expenses: 2000, packingList: 1000, documents: 500 };

const MIN_TRIP_DATE = new Date('2024-01-01');
const MAX_TRIP_DAYS = 100;

const validateTripDates = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return { status: 400, error: 'Neplatné datum.' };
  }
  if (start < MIN_TRIP_DATE) {
    return { status: 400, error: 'Datum začátku musí být nejdříve 1. 1. 2024.' };
  }
  const diffDays = (end - start) / (1000 * 60 * 60 * 24);
  if (diffDays > MAX_TRIP_DAYS) {
    return { status: 400, error: 'Výlet nemůže být delší než 100 dní.' };
  }
  return null;
};

// ── GET /api/trips ──────────────────────────────────────────
// Returns owned trips + trips shared with the user, each with their role
router.get('/', async (req, res) => {
  try {
    const userId = req.userId;

    const [trips] = await pool.query(
      `SELECT t.id, t.title,
         DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate,
         DATE_FORMAT(t.end_date, '%Y-%m-%d') AS endDate,
         t.created_at AS createdAt,
         'owner' AS role,
         (SELECT COUNT(*) FROM votes v WHERE v.trip_id = t.id AND v.value = 1) AS likes,
         t.share_token AS shareToken,
         t.budget_target AS budgetTarget,
         t.currency,
         t.version,
         t.is_sample AS isSample,
         t.cover_image AS coverImage,
         t.cover_focus_x AS coverFocusX,
         t.cover_focus_y AS coverFocusY
       FROM trips t
       WHERE t.user_id = ? AND t.deleted_at IS NULL
       UNION
       SELECT t.id, t.title,
         DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate,
         DATE_FORMAT(t.end_date, '%Y-%m-%d') AS endDate,
         t.created_at AS createdAt,
         tc.role,
         NULL AS likes,
         NULL AS shareToken,
         t.budget_target AS budgetTarget,
         t.currency,
         t.version,
         t.is_sample AS isSample,
         t.cover_image AS coverImage,
         t.cover_focus_x AS coverFocusX,
         t.cover_focus_y AS coverFocusY
       FROM trips t
       JOIN trip_collaborators tc ON tc.trip_id = t.id AND tc.user_id = ?
       WHERE t.user_id != ? AND t.deleted_at IS NULL
       ORDER BY startDate DESC`,
      [userId, userId, userId]
    );

    if (trips.length === 0) {
      return res.json({ trips: [] });
    }

    const tripIds = trips.map((t) => t.id);

    // Batch-load every trip's sub-resources in one query each. This replaces the
    // previous per-trip fan-out (~7 queries × N trips), which saturated the small
    // connection pool as soon as a few users loaded their dashboards at once.
    const [
      [activities],
      [expenses],
      [splits],
      [packingItems],
      [documents],
      [voteCounts],
      [userVotes],
    ] = await Promise.all([
      pool.query(
        "SELECT id, trip_id AS tripId, day_index AS dayIndex, DATE_FORMAT(date, '%Y-%m-%d') AS date, title, plan, location FROM trip_activities WHERE trip_id IN (?) ORDER BY day_index ASC",
        [tripIds]
      ),
      pool.query(
        `SELECT trip_id AS tripId, ${EXPENSE_COLUMNS} FROM trip_expenses WHERE trip_id IN (?) ORDER BY created_at DESC`,
        [tripIds]
      ),
      pool.query(
        `SELECT te.trip_id AS tripId, es.expense_id AS expenseId, es.user_id AS userId, es.amount
         FROM expense_splits es
         JOIN trip_expenses te ON te.id = es.expense_id
         WHERE te.trip_id IN (?)`,
        [tripIds]
      ),
      pool.query(
        'SELECT id, trip_id AS tripId, text, checked, created_by AS createdBy FROM trip_packing_items WHERE trip_id IN (?) ORDER BY created_at ASC',
        [tripIds]
      ),
      pool.query(
        'SELECT id, trip_id AS tripId, title, content, created_by AS createdBy FROM trip_documents WHERE trip_id IN (?) ORDER BY created_at ASC',
        [tripIds]
      ),
      pool.query(
        'SELECT trip_id AS tripId, COUNT(*) AS likes FROM votes WHERE trip_id IN (?) AND value = 1 GROUP BY trip_id',
        [tripIds]
      ),
      pool.query(
        'SELECT trip_id AS tripId, value FROM votes WHERE user_id = ? AND trip_id IN (?)',
        [userId, tripIds]
      ),
    ]);

    const groupBy = (rows) => {
      const m = new Map();
      for (const r of rows) {
        if (!m.has(r.tripId)) m.set(r.tripId, []);
        m.get(r.tripId).push(r);
      }
      return m;
    };

    const activitiesByTrip = groupBy(activities);
    const packingByTrip = groupBy(packingItems);
    const documentsByTrip = groupBy(documents);

    // Splits are grouped by expense, then expenses shaped and grouped by trip —
    // mirroring the single-trip fetchExpensesWithSplits() output exactly.
    const splitsByExpense = new Map();
    for (const s of splits) {
      if (!splitsByExpense.has(s.expenseId)) splitsByExpense.set(s.expenseId, []);
      splitsByExpense.get(s.expenseId).push({ userId: s.userId, amount: parseFloat(s.amount) });
    }
    const expensesByTrip = new Map();
    for (const e of expenses) {
      if (!expensesByTrip.has(e.tripId)) expensesByTrip.set(e.tripId, []);
      expensesByTrip.get(e.tripId).push(shapeExpense(e, splitsByExpense.get(e.id) || []));
    }

    const membersByTrip = await fetchMembers(tripIds);
    const likesByTrip = new Map(voteCounts.map((v) => [v.tripId, parseInt(v.likes)]));
    const likedTrips = new Set(userVotes.filter((v) => v.value === 1).map((v) => v.tripId));

    const fullTrips = trips.map((trip) => ({
      ...trip,
      id: trip.id.toString(),
      budgetTarget: trip.budgetTarget != null ? parseFloat(trip.budgetTarget) : null,
      isSample: !!trip.isSample,
      activities: (activitiesByTrip.get(trip.id) || []).map((a) => ({
        id: a.id.toString(),
        dayIndex: a.dayIndex,
        date: a.date,
        title: a.title,
        plan: a.plan,
        location: a.location,
      })),
      expenses: expensesByTrip.get(trip.id) || [],
      packingList: (packingByTrip.get(trip.id) || []).map(shapePacking),
      documents: (documentsByTrip.get(trip.id) || []).map(shapeDocument),
      members: membersByTrip.get(trip.id) || [],
      likes: likesByTrip.get(trip.id) || 0,
      isLiked: likedTrips.has(trip.id),
    }));

    res.json({ trips: fullTrips });
  } catch (err) {
    console.error('Get trips error:', err);
    res.status(500).json({ error: 'Chyba při načítání výletů.' });
  }
});

// ── POST /api/trips ─────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const userId = req.userId;
    const { title, startDate, endDate, currency: requestedCurrency } = req.body;

    if (!title || !startDate || !endDate) {
      return res.status(400).json({ error: 'Název, datum od a datum do jsou povinné.' });
    }

    const dateValidationError = validateTripDates(startDate, endDate);
    if (dateValidationError) {
      return res.status(dateValidationError.status).json({ error: dateValidationError.error });
    }

    if (await guestTripLimitReached(req)) return guestTripLimitResponse(res);

    // Nový výlet je v hlavní měně uživatele, pokud klient neřekne jinak.
    const currency = isSupportedCurrency(requestedCurrency) ? requestedCurrency : await getUserCurrency(pool, userId);

    const [result] = await pool.query(
      'INSERT INTO trips (user_id, title, start_date, end_date, currency) VALUES (?, ?, ?, ?, ?)',
      [userId, title, formatDateForDb(startDate), formatDateForDb(endDate), currency]
    );

    const tripId = result.insertId;
    track(req, 'trip_created', { props: { source: 'new' } });

    res.status(201).json({
      trip: {
        id: tripId.toString(),
        title,
        startDate,
        endDate,
        currency,
        role: 'owner',
        version: 0,
        activities: [],
        expenses: [],
        packingList: [],
        documents: [],
        members: [],
      }
    });
  } catch (err) {
    console.error('Create trip error:', err);
    res.status(500).json({ error: 'Chyba při vytváření výletu.' });
  }
});

// Členové výletů (vlastník + spolupracovníci) pro hlavičku a autory položek.
// Bez e-mailů: ty jsou jen ve sdílecím dialogu (GET /:id/collaborators).
const fetchMembers = async (tripIds) => {
  const byTrip = new Map();
  if (tripIds.length === 0) return byTrip;
  // Vlastník v trip_collaborators není (aplikace ho tam nikdy neukládá,
  // jen dev seed), proto ho bereme z trips.user_id a dáváme na začátek.
  const [[owners], [rows]] = await Promise.all([
    pool.query(
      `SELECT t.id AS tripId, u.id, u.first_name, u.last_name, u.avatar_url, u.avatar_image, 'owner' AS role
       FROM trips t
       JOIN users u ON u.id = t.user_id
       WHERE t.id IN (?)`,
      [tripIds]
    ),
    pool.query(
      `SELECT tc.trip_id AS tripId, u.id, u.first_name, u.last_name, u.avatar_url, u.avatar_image, tc.role
       FROM trip_collaborators tc
       JOIN trips t ON t.id = tc.trip_id
       JOIN users u ON u.id = tc.user_id
       WHERE tc.trip_id IN (?) AND tc.user_id <> t.user_id
       ORDER BY FIELD(tc.role, 'editor', 'viewer'), tc.created_at ASC`,
      [tripIds]
    ),
  ]);
  for (const { tripId, ...m } of [...owners, ...rows]) {
    if (!byTrip.has(tripId)) byTrip.set(tripId, []);
    byTrip.get(tripId).push(m);
  }
  return byTrip;
};

const shapePacking = (p) => ({ id: p.id.toString(), text: p.text, checked: !!p.checked, createdBy: p.createdBy ?? null });
const shapeDocument = (d) => ({ id: d.id.toString(), title: d.title, content: d.content, createdBy: d.createdBy ?? null });

// Autor položky z těla PUT. Seznam se ukládá přepsáním, takže klient posílá
// createdBy zpět. Přijmeme jen autora, který už ve výletu nějakou položku
// měl (nikdo si tak nepřipíše cizí jméno); null u staré položky zůstane
// null; nová položka (bez createdBy) patří tomu, kdo ukládá.
const resolveAuthor = (item, knownAuthors, userId) => {
  if (!Object.prototype.hasOwnProperty.call(item, 'createdBy')) return userId;
  const id = item.createdBy == null ? null : Number(item.createdBy);
  if (id == null) return null;
  return id === userId || knownAuthors.has(id) ? id : userId;
};

// Původní měna výdaje z těla PUT. Kurz počítá klient (ECB nebo ručně) a
// server ho jen uloží; nesmyslné hodnoty se zahodí a výdaj zůstane
// v měně výletu.
const foreignExpenseFields = (e) => {
  const none = { originalAmount: null, originalCurrency: null, exchangeRate: null, rateDate: null, rateSource: null };
  const originalAmount = Number(e.originalAmount);
  const exchangeRate = Number(e.exchangeRate);
  if (!isSupportedCurrency(e.originalCurrency) || !(originalAmount > 0) || !(exchangeRate > 0)) return none;
  return {
    originalAmount,
    originalCurrency: e.originalCurrency,
    exchangeRate,
    rateDate: formatDateForDb(e.rateDate) || null,
    rateSource: e.rateSource === 'manual' ? 'manual' : 'ecb',
  };
};

// Celý výlet ve tvaru, jaký vrací GET /api/trips (pro odpověď PUT i 409).
const fetchFullTrip = async (tripId, userId, role) => {
  const [updatedTrips] = await pool.query(
    "SELECT id, title, DATE_FORMAT(start_date, '%Y-%m-%d') AS startDate, DATE_FORMAT(end_date, '%Y-%m-%d') AS endDate, budget_target AS budgetTarget, currency, version, is_sample AS isSample, cover_image AS coverImage, cover_focus_x AS coverFocusX, cover_focus_y AS coverFocusY FROM trips WHERE id = ?",
    [tripId]
  );
  const [updatedActivities] = await pool.query(
    "SELECT id, day_index AS dayIndex, DATE_FORMAT(date, '%Y-%m-%d') AS date, title, plan, location FROM trip_activities WHERE trip_id = ? ORDER BY day_index ASC",
    [tripId]
  );
  const updatedExpenses = await fetchExpensesWithSplits(tripId);
  const [updatedPacking] = await pool.query(
    'SELECT id, text, checked, created_by AS createdBy FROM trip_packing_items WHERE trip_id = ? ORDER BY created_at ASC',
    [tripId]
  );
  const [updatedDocs] = await pool.query(
    'SELECT id, title, content, created_by AS createdBy FROM trip_documents WHERE trip_id = ? ORDER BY created_at ASC',
    [tripId]
  );
  const [voteScore] = await pool.query(
    'SELECT COUNT(*) AS likes FROM votes WHERE trip_id = ? AND value = 1',
    [tripId]
  );
  const [userVote] = await pool.query(
    'SELECT value FROM votes WHERE user_id = ? AND trip_id = ?',
    [userId, tripId]
  );

  return {
    ...updatedTrips[0],
    id: updatedTrips[0].id.toString(),
    budgetTarget: updatedTrips[0].budgetTarget != null ? parseFloat(updatedTrips[0].budgetTarget) : null,
    isSample: !!updatedTrips[0].isSample,
    role,
    activities: updatedActivities.map(a => ({ ...a, id: a.id.toString() })),
    expenses: updatedExpenses,
    packingList: updatedPacking.map(shapePacking),
    documents: updatedDocs.map(shapeDocument),
    members: (await fetchMembers([tripId])).get(tripId) || [],
    likes: parseInt(voteScore[0].likes),
    isLiked: userVote.length > 0 && userVote[0].value === 1,
  };
};

// ── PUT /api/trips/:id ──────────────────────────────────────
// Owners and editors can update; viewers are blocked with 403.
// Ochrana proti přepsání: klient posílá `version`, ze které vycházel. Pokud
// se výlet mezitím uložil jinde, vrátí se 409 TRIP_CONFLICT s aktuálním
// stavem a nic se nepřepíše. Bez `version` (starší klient) se ukládá jako dřív.
router.put('/:id', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const { title, startDate, endDate, activities, expenses, packingList, documents, budgetTarget, version, dayShift } = req.body;

    // Strop na velikost jednoho uložení: každá položka je INSERT, takže
    // bez limitu by jeden request mohl udělat statisíce zápisů.
    const overLimit = Object.entries({ activities, expenses, packingList, documents })
      .find(([key, list]) => list !== undefined && (!Array.isArray(list) || list.length > TRIP_LIST_LIMITS[key]));
    if (overLimit) {
      await connection.rollback();
      return res.status(400).json({ error: 'Výlet obsahuje příliš mnoho položek.' });
    }
    if (title !== undefined && title !== null && (typeof title !== 'string' || title.length > 255)) {
      await connection.rollback();
      return res.status(400).json({ error: 'Neplatný název výletu.' });
    }

    const role = await getTripRole(tripId, userId);
    if (!role) {
      await connection.rollback();
      return res.status(404).json({ error: 'Výlet nenalezen.' });
    }
    if (role === 'viewer') {
      await connection.rollback();
      return res.status(403).json({ error: 'Nemáte oprávnění upravovat tento výlet.' });
    }

    // FOR UPDATE zamkne řádek do konce transakce, takže dvě souběžná uložení
    // se stejnou verzí neprojdou obě.
    const [[current]] = await connection.query('SELECT version FROM trips WHERE id = ? FOR UPDATE', [tripId]);
    if (version !== undefined && version !== null && Number(version) !== current.version) {
      await connection.rollback();
      return res.status(409).json({
        error: 'Výlet mezitím upravil někdo jiný.',
        code: 'TRIP_CONFLICT',
        trip: await fetchFullTrip(tripId, userId, role),
      });
    }

    if (startDate || endDate) {
      const effectiveStart = startDate || (await connection.query("SELECT DATE_FORMAT(start_date, '%Y-%m-%d') AS d FROM trips WHERE id = ?", [tripId]))[0][0]?.d;
      const effectiveEnd = endDate || (await connection.query("SELECT DATE_FORMAT(end_date, '%Y-%m-%d') AS d FROM trips WHERE id = ?", [tripId]))[0][0]?.d;
      const dateValidationError = validateTripDates(effectiveStart, effectiveEnd);
      if (dateValidationError) {
        await connection.rollback();
        return res.status(dateValidationError.status).json({ error: dateValidationError.error });
      }
    }

    // Změna termínu: místa přiřazená ke dnům se posunou o `dayShift` (klient
    // drží program u stejných kalendářních dnů) a místa ze dnů, které po
    // zkrácení zmizely, zůstanou ve výletu bez dne.
    if (startDate && endDate) {
      const shift = Number.isInteger(dayShift) ? dayShift : 0;
      const lastIndex = Math.round((new Date(`${formatDateForDb(endDate)}T00:00:00Z`) - new Date(`${formatDateForDb(startDate)}T00:00:00Z`)) / 86400000);
      await connection.query(
        `UPDATE trip_places
         SET day_index = CASE WHEN CAST(day_index AS SIGNED) - ? BETWEEN 0 AND ? THEN CAST(day_index AS SIGNED) - ? ELSE NULL END
         WHERE trip_id = ? AND day_index IS NOT NULL`,
        [shift, lastIndex, shift, tripId]
      );
    }

    if (title || startDate || endDate || budgetTarget !== undefined) {
      const budgetClause = budgetTarget !== undefined ? ', budget_target = ?' : '';
      const budgetParams = budgetTarget !== undefined ? [budgetTarget] : [];
      await connection.query(
        `UPDATE trips SET title = COALESCE(?, title), start_date = COALESCE(?, start_date), end_date = COALESCE(?, end_date)${budgetClause} WHERE id = ?`,
        [title, formatDateForDb(startDate), formatDateForDb(endDate), ...budgetParams, tripId]
      );
    }

    if (activities !== undefined) {
      await connection.query('DELETE FROM trip_activities WHERE trip_id = ?', [tripId]);
      for (let i = 0; i < activities.length; i++) {
        const a = activities[i];
        await connection.query(
          'INSERT INTO trip_activities (trip_id, day_index, date, title, plan, location) VALUES (?, ?, ?, ?, ?, ?)',
          [tripId, i, formatDateForDb(a.date), a.title || `Den ${i + 1}`, a.plan || '', a.location || '']
        );
      }
    }

    if (expenses !== undefined) {
      // Plátce a podíly smí být jen členové výletu (vlastník + spolupracovníci).
      // Bez toho by šlo podstrčit libovolné id a souhrn vyrovnání by pak
      // prozradil jméno a avatar cizího uživatele. Kdo z výletu odešel, ale
      // ve starých výdajích figuruje, zůstává povolený (ať se historie nerozbije).
      const [memberRows] = await connection.query(
        `SELECT user_id AS id FROM trips WHERE id = ?
         UNION SELECT user_id FROM trip_collaborators WHERE trip_id = ?
         UNION SELECT paid_by FROM trip_expenses WHERE trip_id = ? AND paid_by IS NOT NULL
         UNION SELECT es.user_id FROM expense_splits es JOIN trip_expenses te ON te.id = es.expense_id WHERE te.trip_id = ?`,
        [tripId, tripId, tripId, tripId]
      );
      const allowedIds = new Set(memberRows.map((r) => Number(r.id)));
      const memberId = (value) => {
        if (value == null || value === '') return null;
        const id = parseInt(value);
        return Number.isInteger(id) && allowedIds.has(id) ? id : null;
      };

      // Splits cascade-delete with their expense, so removing the expenses
      // here also clears the old expense_splits rows.
      await connection.query('DELETE FROM trip_expenses WHERE trip_id = ?', [tripId]);
      for (const e of expenses) {
        const paidBy = memberId(e.paidBy);
        const fx = foreignExpenseFields(e);
        const [insertResult] = await connection.query(
          `INSERT INTO trip_expenses (trip_id, description, amount, category, date, paid_by,
             original_amount, original_currency, exchange_rate, rate_date, rate_source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [tripId, e.description, e.amount, e.category || 'other', formatDateForDb(e.date), paidBy,
            fx.originalAmount, fx.originalCurrency, fx.exchangeRate, fx.rateDate, fx.rateSource]
        );

        const expenseId = insertResult.insertId;
        const splits = Array.isArray(e.splits) ? e.splits : [];
        for (const s of splits) {
          const splitUserId = memberId(s?.userId);
          if (splitUserId == null) continue;
          const splitAmount = Number(s.amount);
          if (!Number.isFinite(splitAmount) || splitAmount <= 0) continue;
          await connection.query(
            `INSERT INTO expense_splits (expense_id, user_id, amount) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE amount = VALUES(amount)`,
            [expenseId, splitUserId, splitAmount]
          );
        }
      }
    }

    // Kdo už ve výletu nějakou položku přidal (viz resolveAuthor).
    const knownAuthors = async (table) => {
      const [rows] = await connection.query(
        `SELECT DISTINCT created_by AS id FROM ${table} WHERE trip_id = ? AND created_by IS NOT NULL`,
        [tripId]
      );
      return new Set(rows.map((r) => r.id));
    };

    if (packingList !== undefined) {
      const authors = await knownAuthors('trip_packing_items');
      await connection.query('DELETE FROM trip_packing_items WHERE trip_id = ?', [tripId]);
      for (const p of packingList) {
        await connection.query(
          'INSERT INTO trip_packing_items (trip_id, text, checked, created_by) VALUES (?, ?, ?, ?)',
          [tripId, p.text, p.checked ? 1 : 0, resolveAuthor(p, authors, userId)]
        );
      }
    }

    if (documents !== undefined) {
      const authors = await knownAuthors('trip_documents');
      await connection.query('DELETE FROM trip_documents WHERE trip_id = ?', [tripId]);
      for (const d of documents) {
        await connection.query(
          'INSERT INTO trip_documents (trip_id, title, content, created_by) VALUES (?, ?, ?, ?)',
          [tripId, d.title, d.content, resolveAuthor(d, authors, userId)]
        );
      }
    }

    await connection.query('UPDATE trips SET version = version + 1 WHERE id = ?', [tripId]);

    await connection.commit();

    res.json({ trip: await fetchFullTrip(tripId, userId, role) });
  } catch (err) {
    await connection.rollback();
    console.error('Update trip error:', err);
    res.status(500).json({ error: 'Chyba při aktualizaci výletu.' });
  } finally {
    connection.release();
  }
});

// ── GET /api/trips/trash ────────────────────────────────────
// Lists the caller's soft-deleted trips, newest deletion first.
// Anything past the 30-day retention window is purged lazily here as a
// fallback — the daily cron (/api/cron/purge-trash) is the primary sweeper.
router.get('/trash', async (req, res) => {
  try {
    const userId = req.userId;

    const expiredWhere = 'user_id = ? AND deleted_at IS NOT NULL AND deleted_at < NOW() - INTERVAL 30 DAY';
    const expiredCovers = await coverKeysWhere(expiredWhere, [userId]);
    await pool.query(`DELETE FROM trips WHERE ${expiredWhere}`, [userId]);
    await releaseCovers(expiredCovers);

    const [trips] = await pool.query(
      `SELECT id, title,
         DATE_FORMAT(start_date, '%Y-%m-%d') AS startDate,
         DATE_FORMAT(end_date, '%Y-%m-%d') AS endDate,
         deleted_at AS deletedAt
       FROM trips
       WHERE user_id = ? AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC`,
      [userId]
    );

    res.json({ trips: trips.map((t) => ({ ...t, id: t.id.toString() })) });
  } catch (err) {
    console.error('Get trash error:', err);
    res.status(500).json({ error: 'Chyba při načítání koše.' });
  }
});

// ── GET /api/trips/balances-summary ─────────────────────────
// Cross-trip settle-up rollup for the dashboard overview: how much the
// caller is owed, how much they owe, and by/to whom — across every trip
// they take part in. GET /api/trips deliberately doesn't carry recorded
// settlements, so this can't be derived on the client without showing
// debts that have already been paid off.
// Registered before /:id/* routes; 'balances-summary' is a single segment
// so it can't be swallowed by them either way.
router.get('/balances-summary', async (req, res) => {
  try {
    const userId = req.userId;

    const [tripRows] = await pool.query(
      `SELECT t.id, t.title, t.currency FROM trips t
       WHERE t.user_id = ? AND t.deleted_at IS NULL
       UNION
       SELECT t.id, t.title, t.currency FROM trips t
       JOIN trip_collaborators tc ON tc.trip_id = t.id AND tc.user_id = ?
       WHERE t.deleted_at IS NULL`,
      [userId, userId]
    );

    // Výlety mají každý svou měnu; souhrn je v hlavní měně uživatele.
    const currency = await getUserCurrency(pool, userId);
    const empty = { currency, owedToMe: 0, iOwe: 0, net: 0, counterparties: [], trips: [] };
    if (tripRows.length === 0) return res.json(empty);
    const toMain = await makeConverter(currency, tripRows.map((t) => t.currency));

    const tripIds = tripRows.map((t) => t.id);

    // Same batched IN (?) shape as GET / — one query per sub-resource
    // instead of a per-trip fan-out that would saturate the pool.
    const [[expenseRows], [splitRows], [settlementRows]] = await Promise.all([
      pool.query(
        'SELECT id, trip_id AS tripId, amount, paid_by AS paidBy FROM trip_expenses WHERE trip_id IN (?)',
        [tripIds]
      ),
      pool.query(
        `SELECT te.trip_id AS tripId, es.expense_id AS expenseId, es.user_id AS userId, es.amount
         FROM expense_splits es
         JOIN trip_expenses te ON te.id = es.expense_id
         WHERE te.trip_id IN (?)`,
        [tripIds]
      ),
      pool.query(
        'SELECT trip_id AS tripId, from_user_id AS fromUserId, to_user_id AS toUserId, amount FROM trip_settlements WHERE trip_id IN (?)',
        [tripIds]
      ),
    ]);

    const splitsByExpense = new Map();
    for (const s of splitRows) {
      if (!splitsByExpense.has(s.expenseId)) splitsByExpense.set(s.expenseId, []);
      splitsByExpense.get(s.expenseId).push({ userId: s.userId, amount: parseFloat(s.amount) });
    }

    const expensesByTrip = new Map();
    for (const e of expenseRows) {
      if (!expensesByTrip.has(e.tripId)) expensesByTrip.set(e.tripId, []);
      expensesByTrip.get(e.tripId).push({
        amount: parseFloat(e.amount),
        paidBy: e.paidBy != null ? e.paidBy : null,
        splits: splitsByExpense.get(e.id) || [],
      });
    }

    const settlementsByTrip = new Map();
    for (const s of settlementRows) {
      if (!settlementsByTrip.has(s.tripId)) settlementsByTrip.set(s.tripId, []);
      settlementsByTrip.get(s.tripId).push({
        fromUserId: s.fromUserId,
        toUserId: s.toUserId,
        amount: parseFloat(s.amount),
      });
    }

    // Cents everywhere until the response, so summing a dozen trips can't drift.
    const toCents = (v) => Math.round(Number(v || 0) * 100);
    const me = Number(userId);

    let owedCents = 0;
    let owingCents = 0;
    const byCounterparty = new Map(); // otherUserId → cents (positive = owes me)
    const tripBreakdown = [];

    for (const trip of tripRows) {
      const expenses = expensesByTrip.get(trip.id) || [];
      if (expenses.length === 0) continue;
      // Bez kurzu (výpadek ECB) se výlet v cizí měně do souhrnu nepočítá.
      if (toMain(1, trip.currency) == null) continue;
      const inMain = (v) => toMain(Number(v || 0), trip.currency);

      const { balances, settlements } = calculateBalances(
        expenses,
        settlementsByTrip.get(trip.id) || []
      );

      const myNet = balances.find((b) => Number(b.userId) === me);
      const myNetCents = myNet ? toCents(inMain(myNet.net)) : 0;
      if (myNetCents === 0) continue;

      if (myNetCents > 0) owedCents += myNetCents;
      else owingCents += -myNetCents;

      tripBreakdown.push({
        tripId: trip.id.toString(),
        title: trip.title,
        net: myNetCents / 100,
      });

      // The simplified ledger already says who pays whom; keep only the
      // legs the caller is on and roll them up per person.
      for (const s of settlements) {
        const cents = toCents(inMain(s.amount));
        if (Number(s.to) === me) {
          const other = Number(s.from);
          byCounterparty.set(other, (byCounterparty.get(other) || 0) + cents);
        } else if (Number(s.from) === me) {
          const other = Number(s.to);
          byCounterparty.set(other, (byCounterparty.get(other) || 0) - cents);
        }
      }
    }

    const counterpartyIds = [...byCounterparty.keys()].filter((id) => byCounterparty.get(id) !== 0);
    let userById = new Map();
    if (counterpartyIds.length > 0) {
      const [users] = await pool.query(
        'SELECT id, first_name AS firstName, last_name AS lastName, avatar_url AS avatarUrl, avatar_image AS avatarImage FROM users WHERE id IN (?)',
        [counterpartyIds]
      );
      userById = new Map(users.map((u) => [Number(u.id), u]));
    }

    const counterparties = counterpartyIds
      .map((id) => {
        const cents = byCounterparty.get(id);
        const user = userById.get(id);
        return {
          userId: id,
          firstName: user?.firstName ?? null,
          lastName: user?.lastName ?? null,
          avatarUrl: user?.avatarUrl ?? null,
          avatarImage: user?.avatarImage ?? null,
          amount: Math.abs(cents) / 100,
          direction: cents > 0 ? 'owedToMe' : 'iOwe',
        };
      })
      .sort((a, b) => b.amount - a.amount);

    res.json({
      currency,
      owedToMe: owedCents / 100,
      iOwe: owingCents / 100,
      net: (owedCents - owingCents) / 100,
      counterparties,
      trips: tripBreakdown.sort((a, b) => Math.abs(b.net) - Math.abs(a.net)),
    });
  } catch (err) {
    console.error('Get balances summary error:', err);
    res.status(500).json({ error: 'Chyba při výpočtu vyrovnání.' });
  }
});

// ── DELETE /api/trips/trash ─────────────────────────────────
// Empties the caller's trash (hard-deletes every soft-deleted trip).
// Must be registered before DELETE /:id so 'trash' isn't parsed as an id.
router.delete('/trash', async (req, res) => {
  try {
    const covers = await coverKeysWhere('user_id = ? AND deleted_at IS NOT NULL', [req.userId]);
    const [result] = await pool.query(
      'DELETE FROM trips WHERE user_id = ? AND deleted_at IS NOT NULL',
      [req.userId]
    );
    await releaseCovers(covers);
    res.json({ message: 'Koš byl vysypán.', deleted: result.affectedRows });
  } catch (err) {
    console.error('Empty trash error:', err);
    res.status(500).json({ error: 'Chyba při vysypání koše.' });
  }
});

// ── DELETE /api/trips/:id ───────────────────────────────────
// Only the owner can delete a trip. This is a soft delete: the trip moves
// to the trash (deleted_at = NOW()) and can be restored for 30 days.
// Related rows (activities, expenses, …) stay intact until the purge.
router.delete('/:id', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);

    const [result] = await pool.query(
      'UPDATE trips SET deleted_at = NOW() WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
      [tripId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Výlet nenalezen nebo nemáte oprávnění jej smazat.' });
    }

    res.json({ message: 'Výlet byl přesunut do koše.' });
  } catch (err) {
    console.error('Delete trip error:', err);
    res.status(500).json({ error: 'Chyba při mazání výletu.' });
  }
});

// ── POST /api/trips/:id/restore ─────────────────────────────
// Owner brings a trip back from the trash fully intact.
router.post('/:id/restore', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);

    if (await guestTripLimitReached(req)) {
      const [[trip]] = await pool.query('SELECT is_sample FROM trips WHERE id = ? AND user_id = ?', [tripId, userId]);
      if (!trip?.is_sample) return guestTripLimitResponse(res);
    }

    const [result] = await pool.query(
      'UPDATE trips SET deleted_at = NULL WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL',
      [tripId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Výlet v koši nenalezen.' });
    }

    res.json({ message: 'Výlet byl obnoven.' });
  } catch (err) {
    console.error('Restore trip error:', err);
    res.status(500).json({ error: 'Chyba při obnovení výletu.' });
  }
});

// ── DELETE /api/trips/:id/permanent ─────────────────────────
// Owner hard-deletes a trip from the trash right now ("Delete forever").
// Only trips already in the trash can be purged this way.
router.delete('/:id/permanent', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);

    const covers = await coverKeysWhere('id = ? AND user_id = ? AND deleted_at IS NOT NULL', [tripId, userId]);
    const [result] = await pool.query(
      'DELETE FROM trips WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL',
      [tripId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Výlet v koši nenalezen.' });
    }
    await releaseCovers(covers);

    res.json({ message: 'Výlet byl trvale smazán.' });
  } catch (err) {
    console.error('Permanent delete trip error:', err);
    res.status(500).json({ error: 'Chyba při trvalém mazání výletu.' });
  }
});

// ── GET /api/trips/:id/collaborators ────────────────────────
router.get('/:id/collaborators', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);

    const role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });

    const [rows] = await pool.query(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.avatar_url, u.avatar_image, tc.role
       FROM trip_collaborators tc
       JOIN users u ON u.id = tc.user_id
       WHERE tc.trip_id = ?
       ORDER BY tc.created_at ASC`,
      [tripId]
    );

    res.json({ collaborators: rows });
  } catch (err) {
    console.error('Get collaborators error:', err);
    res.status(500).json({ error: 'Chyba při načítání spolupracovníků.' });
  }
});

// ── GET /api/trips/:id/balances ─────────────────────────────
// Computes the simplified "who owes whom" ledger for a trip from its
// expenses + splits. Returns trip members, each member's net balance,
// and the minimal set of settlement transactions.
router.get('/:id/balances', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);

    const role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });

    // Trip members = owner + collaborators. bankAccount is included so the
    // Settle Up modal can show where to send money.
    const [members] = await pool.query(
      `SELECT u.id, u.first_name AS firstName, u.last_name AS lastName,
              u.email, u.avatar_url AS avatarUrl, u.avatar_image AS avatarImage, u.bank_account AS bankAccount, 'owner' AS role
       FROM trips t JOIN users u ON u.id = t.user_id
       WHERE t.id = ?
       UNION
       SELECT u.id, u.first_name AS firstName, u.last_name AS lastName,
              u.email, u.avatar_url AS avatarUrl, u.avatar_image AS avatarImage, u.bank_account AS bankAccount, tc.role
       FROM trip_collaborators tc JOIN users u ON u.id = tc.user_id
       WHERE tc.trip_id = ?`,
      [tripId, tripId]
    );

    const expenses = await fetchExpensesWithSplits(tripId);
    const recordedSettlements = await fetchSettlements(tripId);
    const { balances, settlements } = calculateBalances(expenses, recordedSettlements);

    // Index net balances by user for a stable, member-ordered response.
    const netByUser = new Map(balances.map((b) => [Number(b.userId), b.net]));

    res.json({
      members,
      balances: members.map((m) => ({ userId: m.id, net: netByUser.get(Number(m.id)) || 0 })),
      settlements,
    });
  } catch (err) {
    console.error('Get balances error:', err);
    res.status(500).json({ error: 'Chyba při výpočtu zůstatků.' });
  }
});

// ── POST /api/trips/:id/settle ──────────────────────────────
// Records a compensating payment from the caller (debtor) to `toUserId`
// (creditor), zeroing out that debt. Returns the receiver's bank account.
router.post('/:id/settle', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const { toUserId, amount, locale } = req.body;

    const role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });

    const toId = parseInt(toUserId);
    const amt = Number(amount);
    if (!toId || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Neplatný příjemce nebo částka.' });
    }
    if (toId === userId) {
      return res.status(400).json({ error: 'Nemůžete vyrovnat dluh sám se sebou.' });
    }

    // The receiver must also be a member of this trip.
    const receiverRole = await getTripRole(tripId, toId);
    if (!receiverRole) {
      return res.status(400).json({ error: 'Příjemce není účastníkem výletu.' });
    }

    // Record the compensating payment: caller (payer) → receiver.
    await pool.query(
      'INSERT INTO trip_settlements (trip_id, from_user_id, to_user_id, amount) VALUES (?, ?, ?, ?)',
      [tripId, userId, toId, amt]
    );

    // Fetch the receiver's contact + bank account, the payer's name, and the
    // trip name — for the response and the notification email.
    const [[receiver]] = await pool.query(
      'SELECT email, first_name AS firstName, last_name AS lastName, bank_account AS bankAccount FROM users WHERE id = ?',
      [toId]
    );
    const [[payer]] = await pool.query(
      'SELECT first_name AS firstName, last_name AS lastName FROM users WHERE id = ?',
      [userId]
    );
    const [[trip]] = await pool.query('SELECT title, currency FROM trips WHERE id = ?', [tripId]);

    // Notify the person who was owed money (non-blocking, fire-and-forget).
    if (receiver?.email && await wantsEmail(toId, 'settlements')) {
      const payerName = [payer?.firstName, payer?.lastName].filter(Boolean).join(' ').trim() || 'Někdo';
      waitUntil(
        sendSettlementEmail(receiver.email, {
          payerName,
          amountLabel: formatAmountLabel(amt, trip?.currency, locale),
          tripName: trip?.title || '',
          locale,
        }).catch((err) => console.error('Settlement email error:', err))
      );
    }

    track(req, 'settlement');
    res.json({
      success: true,
      receiverBankAccount: receiver?.bankAccount || null,
    });
  } catch (err) {
    console.error('Settle error:', err);
    res.status(500).json({ error: 'Chyba při vyrovnání dluhu.' });
  }
});

// ── POST /api/trips/:id/share ───────────────────────────────
// Owner adds a friend as editor or viewer
router.post('/:id/share', blockGuests, async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const { userId: targetUserId, role } = req.body;

    if (!targetUserId || !role) {
      return res.status(400).json({ error: 'userId a role jsou povinné.' });
    }
    if (!['editor', 'viewer'].includes(role)) {
      return res.status(400).json({ error: 'Role musí být editor nebo viewer.' });
    }
    if (parseInt(targetUserId) === userId) {
      return res.status(400).json({ error: 'Nemůžete sdílet výlet sami se sebou.' });
    }

    const callerRole = await getTripRole(tripId, userId);
    if (!callerRole) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (callerRole !== 'owner') return res.status(403).json({ error: 'Pouze vlastník může sdílet výlet.' });

    const [[friendship]] = await pool.query(
      `SELECT id FROM friendships
       WHERE status = 'ACCEPTED'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
      [userId, targetUserId, targetUserId, userId]
    );
    if (!friendship) {
      return res.status(400).json({ error: 'Výlet lze sdílet pouze s přáteli.' });
    }

    await pool.query(
      `INSERT INTO trip_collaborators (trip_id, user_id, role) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE role = VALUES(role), updated_at = CURRENT_TIMESTAMP`,
      [tripId, targetUserId, role]
    );

    track(req, 'collaborator_added', { props: { role } });
    res.status(201).json({ message: 'Výlet byl sdílen.' });
  } catch (err) {
    console.error('Share trip error:', err);
    res.status(500).json({ error: 'Chyba při sdílení výletu.' });
  }
});

// ── PUT /api/trips/:id/share/:targetUserId ──────────────────
// Owner updates a collaborator's role
router.put('/:id/share/:targetUserId', blockGuests, async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const targetUserId = parseInt(req.params.targetUserId);
    const { role } = req.body;

    if (!role || !['editor', 'viewer'].includes(role)) {
      return res.status(400).json({ error: 'Role musí být editor nebo viewer.' });
    }

    const callerRole = await getTripRole(tripId, userId);
    if (!callerRole) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (callerRole !== 'owner') return res.status(403).json({ error: 'Pouze vlastník může měnit oprávnění.' });

    const [result] = await pool.query(
      'UPDATE trip_collaborators SET role = ? WHERE trip_id = ? AND user_id = ?',
      [role, tripId, targetUserId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Spolupracovník nenalezen.' });
    }

    res.json({ message: 'Oprávnění bylo aktualizováno.' });
  } catch (err) {
    console.error('Update share error:', err);
    res.status(500).json({ error: 'Chyba při aktualizaci oprávnění.' });
  }
});

// ── DELETE /api/trips/:id/share/:targetUserId ───────────────
// Owner removes a collaborator's access
router.delete('/:id/share/:targetUserId', blockGuests, async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const targetUserId = parseInt(req.params.targetUserId);

    const callerRole = await getTripRole(tripId, userId);
    if (!callerRole) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (callerRole !== 'owner') return res.status(403).json({ error: 'Pouze vlastník může odebírat přístup.' });

    const [result] = await pool.query(
      'DELETE FROM trip_collaborators WHERE trip_id = ? AND user_id = ?',
      [tripId, targetUserId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Spolupracovník nenalezen.' });
    }

    res.json({ message: 'Přístup byl odebrán.' });
  } catch (err) {
    console.error('Remove share error:', err);
    res.status(500).json({ error: 'Chyba při odebírání přístupu.' });
  }
});

// ── POST /api/trips/:id/share-link ─────────────────────────
// Owner generates a public share token
router.post('/:id/share-link', blockGuests, async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (role !== 'owner') return res.status(403).json({ error: 'Pouze vlastník může generovat odkaz.' });

    const token = randomBytes(32).toString('hex');
    await pool.query('UPDATE trips SET share_token = ? WHERE id = ?', [token, tripId]);
    track(req, 'share_link_created');
    res.json({ token });
  } catch (err) {
    console.error('Generate share link error:', err);
    res.status(500).json({ error: 'Chyba při generování odkazu.' });
  }
});

// ── DELETE /api/trips/:id/share-link ───────────────────────
// Owner revokes the public share token
router.delete('/:id/share-link', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (role !== 'owner') return res.status(403).json({ error: 'Pouze vlastník může zrušit odkaz.' });

    await pool.query('UPDATE trips SET share_token = NULL WHERE id = ?', [tripId]);
    res.json({ success: true });
  } catch (err) {
    console.error('Revoke share link error:', err);
    res.status(500).json({ error: 'Chyba při rušení odkazu.' });
  }
});

// ── POST /api/trips/:id/invite-link ────────────────────────
// Owner gets the trip's invite link (/join/:token), creating it on first use.
// Whoever accepts it joins as an editor — unlike the read-only share link.
router.post('/:id/invite-link', blockGuests, async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (role !== 'owner') return res.status(403).json({ error: 'Pozvánku může vytvořit jen vlastník.' });

    const [[row]] = await pool.query('SELECT invite_token AS token FROM trips WHERE id = ?', [tripId]);
    if (row?.token) return res.json({ token: row.token });

    const token = randomBytes(32).toString('hex');
    await pool.query('UPDATE trips SET invite_token = ? WHERE id = ?', [token, tripId]);
    track(req, 'invite_link_created');
    res.json({ token });
  } catch (err) {
    console.error('Generate invite link error:', err);
    res.status(500).json({ error: 'Chyba při vytváření pozvánky.' });
  }
});

// ── DELETE /api/trips/:id/invite-link ──────────────────────
// Owner revokes the invite link. People who already joined stay.
router.delete('/:id/invite-link', async (req, res) => {
  try {
    const userId = req.userId;
    const tripId = parseInt(req.params.id);
    const role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (role !== 'owner') return res.status(403).json({ error: 'Pozvánku může zrušit jen vlastník.' });

    await pool.query('UPDATE trips SET invite_token = NULL WHERE id = ?', [tripId]);
    res.json({ success: true });
  } catch (err) {
    console.error('Revoke invite link error:', err);
    res.status(500).json({ error: 'Chyba při rušení pozvánky.' });
  }
});

// ── POST /api/trips/join/:token ────────────────────────────
// Accept an invite link: the caller becomes an editor of the trip. Someone
// who's already in keeps their role (the owner may have set them to viewer
// on purpose), so accepting twice is harmless.
router.post('/join/:token', blockGuests, async (req, res) => {
  try {
    const userId = req.userId;
    const { token } = req.params;
    if (!token || token.length !== 64) return res.status(404).json({ error: 'Pozvánka není platná.' });

    const [[trip]] = await pool.query(
      'SELECT id, title, user_id AS ownerId FROM trips WHERE invite_token = ? AND deleted_at IS NULL',
      [token]
    );
    if (!trip) return res.status(404).json({ error: 'Pozvánka není platná nebo ji vlastník zrušil.' });

    if (trip.ownerId === userId) return res.json({ tripId: trip.id.toString(), status: 'owner' });

    const [result] = await pool.query(
      `INSERT IGNORE INTO trip_collaborators (trip_id, user_id, role) VALUES (?, ?, 'editor')`,
      [trip.id, userId]
    );
    if (result.affectedRows === 0) return res.json({ tripId: trip.id.toString(), status: 'member' });

    // Jméno se ukládá do zprávy, notifikace ho pak čte odtud (jako TRIP_TRANSFERRED).
    const [[joiner]] = await pool.query('SELECT first_name, last_name FROM users WHERE id = ?', [userId]);
    const name = `${joiner?.first_name || ''} ${joiner?.last_name || ''}`.trim() || 'Někdo';
    await pool.query(
      `INSERT INTO notifications (user_id, type, reference_id, message) VALUES (?, 'TRIP_JOINED', ?, ?)`,
      [trip.ownerId, trip.id, name]
    );

    track(req, 'trip_joined');
    res.status(201).json({ tripId: trip.id.toString(), status: 'joined' });
  } catch (err) {
    console.error('Join trip error:', err);
    res.status(500).json({ error: 'Chyba při připojování k výletu.' });
  }
});

// Posune YYYY-MM-DD o daný počet dní (v UTC, ať nehraje roli časové pásmo).
const shiftIsoDate = (iso, days) => {
  if (!iso) return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const COPY_LEAD_DAYS = 30;

// ── POST /api/trips/copy/:shareToken ───────────────────────
// Copies a publicly shared trip into the caller's account as a new trip they
// own: the day plan, the packing list (unchecked) and the map places. Expenses,
// documents and collaborators stay with the original — they're personal.
// Accommodation places are skipped too, since they can reveal where the
// original travellers stayed. A trip that already happened is moved to start
// a month from now, keeping its length.
router.post('/copy/:shareToken', async (req, res) => {
  const { shareToken } = req.params;
  if (!shareToken || shareToken.length !== 64) return res.status(404).json({ error: 'Odkaz není platný.' });

  if (await guestTripLimitReached(req)) return guestTripLimitResponse(res);

  const connection = await pool.getConnection();
  try {
    const userId = req.userId;

    const [[source]] = await connection.query(
      `SELECT id, title, cover_image, cover_focus_x, cover_focus_y,
         DATE_FORMAT(start_date, '%Y-%m-%d') AS startDate,
         DATE_FORMAT(end_date, '%Y-%m-%d') AS endDate
       FROM trips WHERE share_token = ? AND deleted_at IS NULL`,
      [shareToken]
    );
    if (!source) return res.status(404).json({ error: 'Výlet nenalezen nebo odkaz byl zrušen.' });

    const today = new Date().toISOString().slice(0, 10);
    const shift = source.startDate < today
      ? Math.round((new Date(`${shiftIsoDate(today, COPY_LEAD_DAYS)}T00:00:00Z`) - new Date(`${source.startDate}T00:00:00Z`)) / 86400000)
      : 0;

    const [[activities], [packing], [places]] = await Promise.all([
      connection.query(
        "SELECT day_index AS dayIndex, DATE_FORMAT(date, '%Y-%m-%d') AS date, title, plan, location FROM trip_activities WHERE trip_id = ? ORDER BY day_index ASC",
        [source.id]
      ),
      connection.query('SELECT text FROM trip_packing_items WHERE trip_id = ? ORDER BY created_at ASC', [source.id]),
      connection.query(
        `SELECT day_index, name, address, lat, lng, category, country_code, city, sort_order
         FROM trip_places WHERE trip_id = ? AND category != 'stay' ORDER BY sort_order ASC, id ASC`,
        [source.id]
      ),
    ]);

    // Výdaje se nekopírují, takže kopie je rovnou v hlavní měně toho, kdo kopíruje.
    const currency = await getUserCurrency(connection, userId);

    await connection.beginTransaction();

    const [result] = await connection.query(
      // Obálka se sdílí klíčem, ne kopií souboru (viz lib/media.js).
      `INSERT INTO trips (user_id, title, start_date, end_date, currency, cover_image, cover_focus_x, cover_focus_y)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, source.title, shiftIsoDate(source.startDate, shift), shiftIsoDate(source.endDate, shift), currency,
        source.cover_image, source.cover_focus_x, source.cover_focus_y]
    );
    const tripId = result.insertId;

    for (const a of activities) {
      await connection.query(
        'INSERT INTO trip_activities (trip_id, day_index, date, title, plan, location) VALUES (?, ?, ?, ?, ?, ?)',
        [tripId, a.dayIndex, shiftIsoDate(a.date, shift), a.title, a.plan || '', a.location || '']
      );
    }
    for (const p of packing) {
      await connection.query('INSERT INTO trip_packing_items (trip_id, text, checked) VALUES (?, ?, 0)', [tripId, p.text]);
    }
    for (const p of places) {
      await connection.query(
        `INSERT INTO trip_places
          (user_id, trip_id, day_index, name, address, lat, lng, category, status, country_code, city, source, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'wishlist', ?, ?, 'manual', ?)`,
        [userId, tripId, p.day_index, p.name, p.address, p.lat, p.lng, p.category, p.country_code, p.city, p.sort_order]
      );
    }

    await connection.commit();
    track(req, 'trip_created', { props: { source: 'copy' } });

    res.status(201).json({ trip: await fetchFullTrip(tripId, userId, 'owner') });
  } catch (err) {
    await connection.rollback();
    console.error('Copy trip error:', err);
    res.status(500).json({ error: 'Chyba při kopírování výletu.' });
  } finally {
    connection.release();
  }
});

// ── POST /api/trips/:id/currency ────────────────────────────
// Změna měny výletu. S `convert` se všechny částky výletu (výdaje, dělení,
// vyrovnání, limit) přepočtou posledním kurzem ECB; výdaj zadaný v nové
// měně se vrátí přesně na původní částku a výdaj zadaný ve staré měně si
// ji zapamatuje jako původní. Bez `convert` se jen přejmenuje měna (oprava
// špatně zvolené měny). Hlídá `version` stejně jako PUT.
router.post('/:id/currency', async (req, res) => {
  const userId = req.userId;
  const tripId = parseInt(req.params.id);
  const { currency, convert, version } = req.body;

  if (!isSupportedCurrency(currency)) return res.status(400).json({ error: 'Nepodporovaná měna.' });

  let role;
  let before;
  let fx = null;
  try {
    role = await getTripRole(tripId, userId);
    if (!role) return res.status(404).json({ error: 'Výlet nenalezen.' });
    if (role === 'viewer') return res.status(403).json({ error: 'Nemáte oprávnění upravovat tento výlet.' });

    [[before]] = await pool.query('SELECT currency FROM trips WHERE id = ?', [tripId]);
    if (before.currency === currency) {
      return res.json({ trip: await fetchFullTrip(tripId, userId, role) });
    }
  } catch (err) {
    console.error('Change trip currency error:', err);
    return res.status(500).json({ error: 'Chyba při změně měny výletu.' });
  }

  // Kurz se stahuje před transakcí, ať zámek řádku nečeká na síť.
  if (convert) {
    try {
      fx = await getRate(before.currency, currency);
    } catch (err) {
      console.error('Trip currency rate error:', err);
      return res.status(502).json({ error: 'Aktuální kurz se nepodařilo načíst. Zkuste to prosím později.' });
    }
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [[current]] = await connection.query('SELECT currency, version FROM trips WHERE id = ? FOR UPDATE', [tripId]);
    const stale = version !== undefined && version !== null && Number(version) !== current.version;
    if (stale || current.currency !== before.currency) {
      await connection.rollback();
      return res.status(409).json({
        error: 'Výlet mezitím upravil někdo jiný.',
        code: 'TRIP_CONFLICT',
        trip: await fetchFullTrip(tripId, userId, role),
      });
    }

    if (fx) {
      const round2 = (v) => Math.round(v * 100) / 100;
      const [expenses] = await connection.query(
        'SELECT id, amount, original_amount AS originalAmount, original_currency AS originalCurrency, exchange_rate AS exchangeRate FROM trip_expenses WHERE trip_id = ?',
        [tripId]
      );
      const [splits] = await connection.query(
        'SELECT es.id, es.expense_id AS expenseId, es.amount FROM expense_splits es JOIN trip_expenses te ON te.id = es.expense_id WHERE te.trip_id = ?',
        [tripId]
      );

      for (const e of expenses) {
        const oldAmount = parseFloat(e.amount);
        let amount;
        if (e.originalCurrency === currency) {
          amount = parseFloat(e.originalAmount);
          await connection.query(
            'UPDATE trip_expenses SET amount = ?, original_amount = NULL, original_currency = NULL, exchange_rate = NULL, rate_date = NULL, rate_source = NULL WHERE id = ?',
            [amount, e.id]
          );
        } else if (e.originalCurrency) {
          amount = round2(oldAmount * fx.rate);
          await connection.query(
            'UPDATE trip_expenses SET amount = ?, exchange_rate = ? WHERE id = ?',
            [amount, parseFloat(e.exchangeRate) * fx.rate, e.id]
          );
        } else {
          amount = round2(oldAmount * fx.rate);
          await connection.query(
            `UPDATE trip_expenses SET amount = ?, original_amount = ?, original_currency = ?, exchange_rate = ?,
               rate_date = ?, rate_source = 'ecb' WHERE id = ?`,
            [amount, oldAmount, current.currency, fx.rate, fx.date, e.id]
          );
        }

        // Podíly se škálují stejným poměrem a zaokrouhlovací zbytek dostane
        // největší z nich, aby součet seděl na haléř s částkou výdaje.
        const own = splits.filter((s) => s.expenseId === e.id);
        if (own.length === 0) continue;
        const ratio = oldAmount > 0 ? amount / oldAmount : 0;
        const scaled = own.map((s) => ({ id: s.id, amount: round2(parseFloat(s.amount) * ratio) }));
        const drift = round2(amount - scaled.reduce((sum, s) => sum + s.amount, 0));
        const oldSum = own.reduce((sum, s) => sum + parseFloat(s.amount), 0);
        if (drift !== 0 && Math.abs(oldSum - oldAmount) < 0.011) {
          const largest = scaled.reduce((a, b) => (b.amount > a.amount ? b : a));
          largest.amount = round2(largest.amount + drift);
        }
        for (const s of scaled) {
          await connection.query('UPDATE expense_splits SET amount = ? WHERE id = ?', [s.amount, s.id]);
        }
      }

      await connection.query('UPDATE trip_settlements SET amount = ROUND(amount * ?, 2) WHERE trip_id = ?', [fx.rate, tripId]);
      await connection.query('UPDATE trips SET budget_target = ROUND(budget_target * ?, 2) WHERE id = ? AND budget_target IS NOT NULL', [fx.rate, tripId]);
    }

    await connection.query('UPDATE trips SET currency = ?, version = version + 1 WHERE id = ?', [currency, tripId]);
    await connection.commit();

    res.json({ trip: await fetchFullTrip(tripId, userId, role) });
  } catch (err) {
    await connection.rollback();
    console.error('Change trip currency error:', err);
    res.status(500).json({ error: 'Chyba při změně měny výletu.' });
  } finally {
    connection.release();
  }
});

export default router;
