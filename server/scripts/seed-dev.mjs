// ============================================================
// Seed lokální vývojové databáze (journeo_dev).
// Spuštění:  npm run db:seed   (z kořene repa)
//
// Smaže všechna data v DB a naplní ji účty pro každý stav, který aplikace
// umí. Odmítne běžet nad databází, která nekončí na „_dev“, takže ji nejde
// omylem pustit na produkci. Data jsou relativní k dnešku, takže výlety jsou
// pořád „za týden / probíhá / minulý“.
//
// Heslo všech účtů je DEV_PASSWORD níže (kromě google@, ten heslo nemá).
// E-maily na .test se v dev režimu neposílají, vypíšou se do konzole API
// i s ověřovacím kódem (server/lib/mailer.js).
//
// FOTKY (ukládají se do server/media): vlastní profilovku mají petr, jana,
// tomas, eva, english, google a dedic; martin a plny ikonku; ostatní iniciály.
// Fotografickou obálku mají Lisabon, Vysoké Tatry, Island, Asie a Rozlučka,
// kreslenou Japonsko, Chorvatsko, Vídeň, London, Praha a ukázka pro hosty;
// Kodaň, Brno a další jsou bez obálky. google@ má navíc neexistující Google
// fotku (stav chyby importu).
//
// ÚČTY (vše @journeo.test):
//   petr          Hlavní účet, admin. Výlety ve všech stavech, přátelé,
//                 dluhy, sdílení, koš, notifikace, místa, statistiky.
//   jana, tomas   Přátelé a spolucestovatelé (editor). Jana vlastní výlet,
//                 kde je Petr editor; Tomáš výlet, kde je Petr jen divák.
//   eva           Přítelkyně, na Petrově výletě má roli divák (read-only).
//   martin        Poslal Petrovi žádost o přátelství (čeká na Petra).
//   lucie         Petr jí poslal žádost (čeká na Lucii).
//   karel         Odmítl Petrovu žádost o přátelství.
//   novy          Čerstvě registrovaný: žádné výlety, místa ani přátelé
//                 (prázdné stavy, uvítací checklist).
//   neovereny     Registrace bez ověřeného e-mailu → přihlášení chce kód.
//                 Platný kód: 111111 (nebo si vyžádejte nový, je v konzoli).
//   google        Účet jen přes Google, bez hesla (has_password = 0).
//                 Heslem se nepřihlásí; v Nastavení je stav „bez hesla“.
//   english       Angličtina, tmavý motiv, EUR, všechna upozornění vypnutá.
//   zmena         Rozdělaná změna e-mailu na nova-adresa@journeo.test,
//                 kód 222222 (platí 15 min od seedu).
//   reset         Rozdělaný reset hesla, kód 333333 (platí 15 min od seedu).
//   dedic         Zdědil výlet po smazaném účtu (notifikace TRIP_TRANSFERRED).
//   plny          Hodně dat: 36 výletů, 160 míst (hledání, filtry, výkon mapy).
//   host          Zkušební účet (host), zbývají 2 dny, vlastní výlet
//                 vyčerpán (limit 1) + ukázkový výlet.
//   host-konci    Host, kterému zbývá 50 minut (odpočet, výzva k registraci).
//   host-vyprsel  Host po vypršení (jen čtení, smaže se do 24 h).
//   ukazka        Vlastník zdrojového ukázkového výletu (SAMPLE_TRIP_ID=1),
//                 ze kterého se kopíruje ukázka pro nové hosty.
// ============================================================
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'node:fs/promises';
import { Buffer } from 'node:buffer';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '..', '.env') });

const DEV_PASSWORD = 'journeo-dev-heslo';

const dbName = process.env.DB_NAME || '';
if (!dbName.endsWith('_dev')) {
  console.error(`❌ DB_NAME="${dbName}" nekončí na _dev. Seed běží jen nad vývojovou databází.`);
  process.exit(1);
}

// Až po dotenv: lib/media.js přes config/db.js čte .env při importu.
const { saveAvatar, saveCover, MEDIA_ROOT } = await import('../lib/media.js');
const { default: sharp } = await import('sharp');
// Upload SVG nepřijímá, generované obrázky proto nejdřív převedeme na PNG.
const png = (svg) => sharp(svg).png().toBuffer();

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: dbName,
});
const q = (sql, params) => db.query(sql, params);
const insert = async (sql, params) => (await q(sql, params))[0].insertId;

// ── Pomocníci na data ────────────────────────────────────────
// Místní čas (DB porovnává s NOW() v časové zóně serveru, ne v UTC).
const sqlTime = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return sqlTime(d).slice(0, 10);
};
const ago = (days, hours = 0) => sqlTime(new Date(Date.now() - (days * 24 + hours) * 3600 * 1000));
const token = () => crypto.randomBytes(24).toString('hex');
// Deterministický „náhodný“ generátor, ať je seed pokaždé stejný.
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

// ── Vyčistit všechny tabulky ──────────────────────────────────
const [tables] = await q(
  "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'"
);
await q('SET FOREIGN_KEY_CHECKS = 0');
for (const { t } of tables) await q('TRUNCATE TABLE ??', [t]);
await q('SET FOREIGN_KEY_CHECKS = 1');

// ── Uživatelé ────────────────────────────────────────────────
const hash = await bcrypt.hash(DEV_PASSWORD, 10);
const noPasswordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

const U = {};
async function user(key, {
  first, last, role = 'user', verified = 1, hasPassword = 1, bio = null, bank = null, avatar = null,
  guestHours = null, createdDaysAgo = 30,
  settings = {},
}) {
  const id = await insert(
    `INSERT INTO users (email, password_hash, has_password, first_name, last_name, role, is_verified,
       bio, bank_account, avatar_url, is_guest, guest_expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `${key}@journeo.test`, hasPassword ? hash : noPasswordHash, hasPassword, first, last, role, verified,
      bio, bank, avatar, guestHours != null ? 1 : 0,
      guestHours != null ? sqlTime(new Date(Date.now() + guestHours * 3600 * 1000)) : null,
      ago(createdDaysAgo),
    ]
  );
  const s = { theme: 'light', language: 'cs', currency: 'CZK', emails: 1, ...settings };
  await q(
    `INSERT INTO user_settings (user_id, theme, language, currency,
       email_friend_requests, email_settlements, email_trip_transfers, email_trip_reminders)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, s.theme, s.language, s.currency, s.emails, s.emails, s.emails, s.emails]
  );
  U[key] = id;
  return id;
}

// avatar_url je jen id přednastavené ikonky; vlastní fotky (avatar_image)
// a obálky výletů se generují níž (sekce „Fotky“).
const avatar = (preset) => preset;

// ukazka první, ať má zdrojový ukázkový výlet id 1 (SAMPLE_TRIP_ID=1).
await user('ukazka', { first: 'Journeo', last: 'Ukázka', createdDaysAgo: 400 });
await user('petr', {
  first: 'Petr', last: 'Vývojář', role: 'admin', createdDaysAgo: 365,
  bio: 'Cestuju hlavně po horách a městech. Rád plánuju, nerad počítám, kdo komu co dluží.',
  bank: 'CZ65 0800 0000 1920 0014 5399',
});
await user('jana', { first: 'Jana', last: 'Nováková', bank: '123456789/0800', bio: 'Moře, jídlo a dobrá káva.' });
await user('tomas', { first: 'Tomáš', last: 'Svoboda', avatar: avatar('mountain') });
await user('eva', { first: 'Eva', last: 'Malá' });
await user('martin', { first: 'Martin', last: 'Dvořák', avatar: avatar('travel') });
await user('lucie', { first: 'Lucie', last: 'Černá' });
await user('karel', { first: 'Karel', last: 'Procházka' });
await user('novy', { first: 'Nový', last: 'Uživatel', createdDaysAgo: 0 });
await user('neovereny', { first: 'Neověřený', last: 'Účet', verified: 0, createdDaysAgo: 0 });
await user('google', { first: 'Gabriela', last: 'Googlová', hasPassword: 0 });
// Neexistující Google fotka: tlačítko „Použít fotku z Google účtu“ se ukáže
// a import skončí chybovou hláškou (stav chyby).
await q("UPDATE users SET google_picture = 'https://lh3.googleusercontent.com/a/journeo-dev-seed=s96-c' WHERE id = ?", [U.google]);
await user('english', {
  first: 'Emily', last: 'Walker',
  settings: { theme: 'dark', language: 'en', currency: 'EUR', emails: 0 },
});
await user('zmena', { first: 'Zdeněk', last: 'Změna' });
await user('reset', { first: 'Radka', last: 'Resetová' });
await user('dedic', { first: 'David', last: 'Dědic' });
await user('plny', { first: 'Pavla', last: 'Plná', avatar: avatar('beach'), createdDaysAgo: 700 });
await user('host', { first: null, last: null, guestHours: 48, createdDaysAgo: 1 });
await user('host-konci', { first: null, last: null, guestHours: 50 / 60, createdDaysAgo: 3 });
await user('host-vyprsel', { first: null, last: null, guestHours: -6, createdDaysAgo: 3 });

// ── Ověřovací kódy (rozdělané procesy) ───────────────────────
const in15 = new Date(Date.now() + 15 * 60 * 1000);
await q("INSERT INTO verification_tokens (email, token, type, expires_at) VALUES (?, '111111', 'REGISTER', ?)", ['neovereny@journeo.test', in15]);
await q("INSERT INTO verification_tokens (user_id, email, token, type, expires_at) VALUES (?, ?, '222222', 'EMAIL_CHANGE', ?)", [U.zmena, 'nova-adresa@journeo.test', in15]);
await q("INSERT INTO verification_tokens (email, token, type, expires_at) VALUES (?, '333333', 'RESET', ?)", ['reset@journeo.test', in15]);

// ── Přátelství ───────────────────────────────────────────────
const friendship = (a, b, status, daysAgo = 20) =>
  insert('INSERT INTO friendships (requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [a, b, status, ago(daysAgo), ago(daysAgo)]);

await friendship(U.petr, U.jana, 'ACCEPTED', 200);
const fTomas = await friendship(U.tomas, U.petr, 'ACCEPTED', 120);
await friendship(U.petr, U.eva, 'ACCEPTED', 60);
await friendship(U.petr, U.google, 'ACCEPTED', 30);
await friendship(U.jana, U.tomas, 'ACCEPTED', 100);
await friendship(U.jana, U.eva, 'ACCEPTED', 90);
const fMartin = await friendship(U.martin, U.petr, 'PENDING', 1);
await friendship(U.petr, U.lucie, 'PENDING', 3);
await friendship(U.petr, U.karel, 'DECLINED', 10);
await friendship(U.plny, U.jana, 'ACCEPTED', 300);
await friendship(U.english, U.jana, 'ACCEPTED', 50);

// ── Výlety: stavební bloky ───────────────────────────────────
async function trip(owner, {
  title, start, end, currency = 'CZK', budget = null, editors = [], viewers = [],
  share = false, invite = false, deletedDaysAgo = null, sample = 0, createdDaysAgo = 30,
}) {
  const id = await insert(
    `INSERT INTO trips (user_id, title, start_date, end_date, currency, budget_target, share_token, invite_token,
       is_sample, deleted_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [owner, title, start, end, currency, budget, share ? token() : null, invite ? token() : null,
      sample, deletedDaysAgo != null ? ago(deletedDaysAgo) : null, ago(createdDaysAgo)]
  );
  await q("INSERT INTO trip_collaborators (trip_id, user_id, role) VALUES (?, ?, 'owner')", [id, owner]);
  for (const m of editors) await q("INSERT INTO trip_collaborators (trip_id, user_id, role) VALUES (?, ?, 'editor')", [id, m]);
  for (const m of viewers) await q("INSERT INTO trip_collaborators (trip_id, user_id, role) VALUES (?, ?, 'viewer')", [id, m]);
  return id;
}

// Den za dnem: [title, location, plan]. Prázdný plan = nenaplánovaný den.
async function days(tripId, start, list) {
  for (const [i, [title, location, plan]] of list.entries()) {
    const d = new Date(`${start}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    await q('INSERT INTO trip_activities (trip_id, day_index, date, title, plan, location) VALUES (?, ?, ?, ?, ?, ?)',
      [tripId, i, d.toISOString().slice(0, 10), title, plan || '', location || '']);
  }
}

// Celý výlet naplánovaný (pro 100% připravenost) – každý den dostane plán.
async function plannedDays(tripId, start, end, place) {
  const n = Math.round((new Date(end) - new Date(start)) / 86400000) + 1;
  await days(tripId, start, Array.from({ length: n }, (_, i) => [`Den ${i + 1}`, place, `09:00 snídaně\n10:30 program dne ${i + 1}\n19:00 večeře`]));
}

async function packing(tripId, items) {
  for (const [text, checked] of items) await q('INSERT INTO trip_packing_items (trip_id, text, checked) VALUES (?, ?, ?)', [tripId, text, checked ? 1 : 0]);
}

async function docs(tripId, items) {
  for (const [title, content] of items) await q('INSERT INTO trip_documents (trip_id, title, content) VALUES (?, ?, ?)', [tripId, title, content]);
}

// Výdaj. between = rovné dělení; custom = [[userId, částka], …]; bez paidBy = osobní (starý) výdaj.
async function expense(tripId, { description, amount, category = 'other', date, paidBy = null, between = [], custom = null, original = null }) {
  const id = await insert(
    `INSERT INTO trip_expenses (trip_id, description, amount, category, date, paid_by,
       original_amount, original_currency, exchange_rate, rate_date, rate_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [tripId, description, amount, category, date, paidBy,
      original?.amount ?? null, original?.currency ?? null, original?.rate ?? null,
      original ? date : null, original?.source ?? null]
  );
  const parts = custom || (() => {
    if (!paidBy || between.length === 0) return [];
    const cents = Math.round(amount * 100);
    const share = Math.floor(cents / between.length);
    return between.map((u, i) => [u, (share + (i === 0 ? cents - share * between.length : 0)) / 100]);
  })();
  for (const [u, a] of parts) await q('INSERT INTO expense_splits (expense_id, user_id, amount) VALUES (?, ?, ?)', [id, u, a]);
  return id;
}

const settle = (tripId, from, to, amount, daysAgo = 1) =>
  q('INSERT INTO trip_settlements (trip_id, from_user_id, to_user_id, amount, created_at) VALUES (?, ?, ?, ?, ?)', [tripId, from, to, amount, ago(daysAgo)]);

let placeOrder = 0;
async function place(owner, tripId, [name, lat, lng, category, status, city, country, note = null, dayIndex = null]) {
  await q(
    `INSERT INTO trip_places (user_id, trip_id, day_index, name, lat, lng, category, status, city, country_code, note, source, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [owner, tripId, dayIndex, name, lat, lng, category, status, city, country, note, pick(['manual', 'search', 'search', 'gps']), placeOrder++]
  );
}

const notify = (userId, type, ref, message, isRead = 0, daysAgo = 0) =>
  q('INSERT INTO notifications (user_id, type, reference_id, message, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?)', [userId, type, ref, message, isRead, ago(daysAgo, 2)]);

const STD_PACKING = [['Pas / občanka', 1], ['Nabíječka', 1], ['Adaptér do zásuvky', 0], ['Léky', 0], ['Pláštěnka', 0], ['Powerbanka', 1]];

// ── 1) Zdrojový ukázkový výlet (pro hosty, SAMPLE_TRIP_ID=1) ──
const sample = await trip(U.ukazka, { title: 'Ukázka: Víkend v Amsterdamu', start: day(14), end: day(16), currency: 'EUR', budget: 600, createdDaysAgo: 400 });
await days(sample, day(14), [
  ['Příjezd a kanály', 'Jordaan', '14:00 check-in\n16:00 projížďka po kanálech\n20:00 večeře v Jordaanu'],
  ['Muzea', 'Museumplein', '10:00 Rijksmuseum\n14:00 Van Gogh Museum\n18:00 Vondelpark'],
  ['Trhy a odjezd', 'De Pijp', '10:00 Albert Cuyp Market\n15:00 vlak domů'],
]);
await packing(sample, [['Pas', 1], ['Deštník', 0], ['Pohodlné boty', 1]]);
await docs(sample, [['Rezervace hotelu', 'Hotel V Nesplein, č. rezervace 4471, check-in od 15:00'], ['Vstupenky Rijksmuseum', 'https://www.rijksmuseum.nl/en/tickets']]);
await expense(sample, { description: 'Hotel 2 noci', amount: 320, category: 'accommodation', date: day(-10) });
await expense(sample, { description: 'Vlak Praha–Amsterdam', amount: 118, category: 'transport', date: day(-12) });
for (const p of [
  ['Rijksmuseum', 52.359998, 4.885218, 'sight', 'wishlist', 'Amsterdam', 'NL', null, 1],
  ['Albert Cuyp Market', 52.355738, 4.893986, 'food', 'wishlist', 'Amsterdam', 'NL', null, 2],
]) await place(U.ukazka, sample, p);

// ── 2) Petrovy výlety ve všech stavech ───────────────────────
// a) Za týden, 3 lidi + divák, EUR, sdílený odkaz i pozvánka, rozpracovaná připravenost,
//    vlastní dělení, výdaj v cizí měně, částečné vyrovnání.
const lisbon = await trip(U.petr, {
  title: 'Lisabon s partou', start: day(7), end: day(13), currency: 'EUR', budget: 900,
  editors: [U.jana, U.tomas], viewers: [U.eva], share: true, invite: true, createdDaysAgo: 45,
});
await days(lisbon, day(7), [
  ['Přílet, Alfama', 'Alfama', '13:20 přílet LIS\n15:00 check-in\n18:00 vyhlídka Miradouro da Graça'],
  ['Belém', 'Belém', '10:00 Torre de Belém\n12:00 pastéis de nata\n14:00 Mosteiro dos Jerónimos'],
  ['Výlet do Sintry', 'Sintra', '08:30 vlak z Rossio\n10:00 Palácio da Pena'],
  ['Pláž Cascais', 'Cascais', ''],
  ['', '', ''],
  ['', '', ''],
  ['Odlet', 'Letiště', '11:00 odlet'],
]);
await packing(lisbon, [...STD_PACKING, ['Plavky', 0], ['Krém na opalování', 0]]);
await docs(lisbon, [['Letenky', 'https://www.ryanair.com/booking/ABC123'], ['Airbnb', 'Rua dos Remédios 12, kód od schránky 4589']]);
await expense(lisbon, { description: 'Letenky', amount: 450, category: 'transport', date: day(-20), paidBy: U.petr, between: [U.petr, U.jana, U.tomas] });
await expense(lisbon, { description: 'Airbnb Alfama', amount: 540, category: 'accommodation', date: day(-15), paidBy: U.jana, between: [U.petr, U.jana, U.tomas] });
await expense(lisbon, { description: 'Vstupenky Pena (Tomáš bez slevy)', amount: 64, category: 'activities', date: day(-2), paidBy: U.tomas, custom: [[U.petr, 20], [U.jana, 20], [U.tomas, 24]] });
await expense(lisbon, { description: 'Cestovní pojištění', amount: 37.2, category: 'other', date: day(-5), paidBy: U.petr, between: [U.petr, U.jana], original: { amount: 920, currency: 'CZK', rate: 0.040435, source: 'ecb' } });
await settle(lisbon, U.tomas, U.petr, 50, 3);
for (const p of [
  ['Castelo de São Jorge', 38.713909, -9.133476, 'sight', 'wishlist', 'Lisabon', 'PT', 'Vstupné 15 €, ráno bez front', 0],
  ['Time Out Market', 38.706983, -9.145994, 'food', 'wishlist', 'Lisabon', 'PT', null, 1],
  ['Palácio da Pena', 38.787586, -9.390576, 'sight', 'wishlist', 'Sintra', 'PT', 'Lístky koupené na 10:00', 2],
  ['Praia da Rainha', 38.697420, -9.420810, 'nature', 'wishlist', 'Cascais', 'PT', null, 3],
  ['Airbnb Alfama', 38.711220, -9.128740, 'stay', 'wishlist', 'Lisabon', 'PT'],
]) await place(U.petr, lisbon, p);

// b) Právě probíhá (den 3), dva lidi, Petr dluží Tomášovi.
const tatry = await trip(U.petr, { title: 'Vysoké Tatry', start: day(-2), end: day(3), editors: [U.tomas], createdDaysAgo: 30 });
await days(tatry, day(-2), [
  ['Štrbské pleso', 'Štrbské pleso', 'Příjezd, procházka kolem plesa'],
  ['Rysy', 'Rysy', '06:00 start z Popradského plesa\n11:00 vrchol'],
  ['Skalnaté pleso', 'Tatranská Lomnica', 'Lanovka a túra'],
  ['Odpočinek', 'AquaCity Poprad', ''],
  ['', '', ''],
  ['Cesta domů', '', '10:00 odjezd'],
]);
await packing(tatry, [['Pohorky', 1], ['Čelovka', 1], ['Mapa', 1], ['Lékárnička', 1], ['Mačky', 0]]);
await expense(tatry, { description: 'Chata', amount: 4800, category: 'accommodation', date: day(-2), paidBy: U.tomas, between: [U.petr, U.tomas] });
await expense(tatry, { description: 'Benzín', amount: 1750, category: 'transport', date: day(-2), paidBy: U.petr, between: [U.petr, U.tomas] });
await expense(tatry, { description: 'Večeře v Koliba', amount: 1380, category: 'food', date: day(-1), paidBy: U.tomas, between: [U.petr, U.tomas] });
await expense(tatry, { description: 'Lanovka', amount: 1180, category: 'activities', date: day(0), paidBy: U.petr, between: [U.petr, U.tomas], original: { amount: 48, currency: 'EUR', rate: 24.583333, source: 'manual' } });
for (const p of [
  ['Štrbské pleso', 49.119418, 20.062349, 'nature', 'visited', 'Štrba', 'SK', null, 0],
  ['Rysy', 49.179547, 20.088113, 'nature', 'visited', 'Vysoké Tatry', 'SK', 'Výhled stál za to', 1],
  ['Skalnaté pleso', 49.189663, 20.233955, 'nature', 'wishlist', 'Tatranská Lomnica', 'SK', null, 2],
]) await place(U.petr, tatry, p);

// c) Minulý, plně vyrovnaný.
const vieden = await trip(U.petr, { title: 'Vídeň na víkend', start: day(-60), end: day(-58), editors: [U.jana], createdDaysAgo: 90 });
await days(vieden, day(-60), [['Schönbrunn', 'Schönbrunn', 'Zámek a zahrady'], ['Centrum', 'Stephansplatz', 'Dóm, Naschmarkt'], ['Odjezd', '', '']]);
await expense(vieden, { description: 'Vlak', amount: 1200, category: 'transport', date: day(-60), paidBy: U.petr, between: [U.petr, U.jana] });
await expense(vieden, { description: 'Hotel', amount: 3600, category: 'accommodation', date: day(-60), paidBy: U.jana, between: [U.petr, U.jana] });
await settle(vieden, U.petr, U.jana, 1200, 55);
for (const p of [
  ['Schönbrunn', 48.184864, 16.312240, 'sight', 'visited', 'Vídeň', 'AT'],
  ['Naschmarkt', 48.198830, 16.362850, 'food', 'visited', 'Vídeň', 'AT'],
  ['Prater', 48.216660, 16.395940, 'activity', 'visited', 'Vídeň', 'AT'],
]) await place(U.petr, vieden, p);

// d) Budoucí sólo výlet bez ničeho (0 % připravenost, prázdné stavy).
await trip(U.petr, { title: 'Kodaň', start: day(40), end: day(44), createdDaysAgo: 2 });

// e) Dlouhý výlet (21 dní), JPY, 100% připravenost.
const japan = await trip(U.petr, { title: 'Japonsko', start: day(120), end: day(140), currency: 'JPY', budget: 450000, editors: [U.jana], createdDaysAgo: 20 });
await plannedDays(japan, day(120), day(140), 'Tokio');
await packing(japan, STD_PACKING.map(([t]) => [t, 1]));
await docs(japan, [['JR Pass', 'Voucher č. 88123, vyzvednout na letišti Narita'], ['Itinerář', 'https://www.japan-guide.com/e/e2361.html']]);
await expense(japan, { description: 'Letenky', amount: 312000, category: 'transport', date: day(-15), paidBy: U.petr, between: [U.petr, U.jana], original: { amount: 48900, currency: 'CZK', rate: 6.380368, source: 'ecb' } });
for (const p of [
  ['Fushimi Inari', 34.967140, 135.772672, 'sight', 'wishlist', 'Kjóto', 'JP'],
  ['Shibuya Crossing', 35.659482, 139.700560, 'sight', 'wishlist', 'Tokio', 'JP'],
  ['Ichiran Shibuya', 35.661040, 139.701180, 'food', 'wishlist', 'Tokio', 'JP'],
]) await place(U.petr, japan, p);

// f) Jednodenní výlet zítra.
const brno = await trip(U.petr, { title: 'Brno na skok', start: day(1), end: day(1), createdDaysAgo: 5 });
await days(brno, day(1), [['Brno', 'Brno', '08:00 vlak\n10:00 Špilberk\n13:00 oběd\n17:00 zpět']]);
await packing(brno, [['Jízdenka', 1], ['Svačina', 0]]);

// g) Rok starý, rozpočet překročen, starý výdaj bez plátce, částečně vyrovnáno.
const iceland = await trip(U.petr, { title: 'Island', start: day(-370), end: day(-360), budget: 60000, editors: [U.jana, U.tomas], createdDaysAgo: 420 });
await plannedDays(iceland, day(-370), day(-360), 'Reykjavík');
await expense(iceland, { description: 'Půjčení auta', amount: 32000, category: 'transport', date: day(-370), paidBy: U.petr, between: [U.petr, U.jana, U.tomas] });
await expense(iceland, { description: 'Kemp', amount: 18900, category: 'accommodation', date: day(-369), paidBy: U.jana, between: [U.petr, U.jana, U.tomas] });
await expense(iceland, { description: 'Blue Lagoon', amount: 9600, category: 'activities', date: day(-365), paidBy: U.tomas, between: [U.petr, U.jana, U.tomas] });
await expense(iceland, { description: 'Moje suvenýry (starý výdaj bez dělení)', amount: 2400, category: 'other', date: day(-361) });
await settle(iceland, U.jana, U.petr, 2000, 300);
for (const p of [
  ['Skógafoss', 63.532072, -19.511339, 'nature', 'visited', 'Skógar', 'IS'],
  ['Jökulsárlón', 64.048400, -16.179200, 'nature', 'visited', 'Jökulsárlón', 'IS'],
  ['Hallgrímskirkja', 64.141697, -21.926596, 'sight', 'visited', 'Reykjavík', 'IS'],
]) await place(U.petr, iceland, p);

// h) Dlouhý název (zalamování).
const asia = await trip(U.petr, { title: 'Velká cesta po jihovýchodní Asii: Thajsko, Laos, Vietnam a Kambodža s batohem a bez plánu', start: day(-200), end: day(-170), createdDaysAgo: 260 });
await days(asia, day(-200), [['Bangkok', 'Bangkok', 'Přílet']]);
await expense(asia, { description: 'Letenka', amount: 21500, category: 'transport', date: day(-230) });

// i) Koš: smazaný před 3 dny a před 29 dny (zítra zmizí).
await trip(U.petr, { title: 'Řím (zrušeno)', start: day(30), end: day(34), deletedDaysAgo: 3, createdDaysAgo: 50 });
await trip(U.petr, { title: 'Barcelona 2024', start: day(-400), end: day(-395), deletedDaysAgo: 29, createdDaysAgo: 500 });

// j) Petr je editor (vlastní Jana) a divák (vlastní Tomáš).
const croatia = await trip(U.jana, { title: 'Chorvatsko u moře', start: day(20), end: day(27), currency: 'EUR', editors: [U.petr, U.eva], createdDaysAgo: 25 });
await days(croatia, day(20), [['Split', 'Split', 'Příjezd'], ['Hvar', 'Hvar', 'Trajekt 9:00']]);
await expense(croatia, { description: 'Apartmán', amount: 840, category: 'accommodation', date: day(-10), paidBy: U.jana, between: [U.jana, U.petr, U.eva] });
await place(U.jana, croatia, ['Diokleciánův palác', 43.508133, 16.440193, 'sight', 'wishlist', 'Split', 'HR']);

const stag = await trip(U.tomas, { title: 'Rozlučka se svobodou', start: day(60), end: day(62), editors: [U.jana], viewers: [U.petr], createdDaysAgo: 15 });
await days(stag, day(60), [['Pátek', 'Praha', 'Sraz v 18:00 (tajné)'], ['Sobota', '', 'Překvapení'], ['Neděle', '', '']]);
await expense(stag, { description: 'Záloha na chatu', amount: 6000, category: 'accommodation', date: day(-3), paidBy: U.tomas, between: [U.tomas, U.jana, U.petr] });

// Samostatná místa (mapa bez výletu).
for (const p of [
  ['Hallstatt', 47.562235, 13.649262, 'sight', 'wishlist', 'Hallstatt', 'AT', 'Ideálně na podzim'],
  ['Dolomity – Seceda', 46.600700, 11.725300, 'nature', 'wishlist', 'Ortisei', 'IT'],
  ['Kavárna Místo', 50.081570, 14.428030, 'food', 'visited', 'Praha', 'CZ'],
  ['Pražský hrad', 50.090930, 14.400850, 'sight', 'visited', 'Praha', 'CZ'],
  ['Letiště Václava Havla', 50.100830, 14.260000, 'transport', 'visited', 'Praha', 'CZ'],
]) await place(U.petr, null, p);

// Lajky Petrových výletů a notifikace všech typů (přečtené i nepřečtené).
for (const [u, t] of [[U.jana, lisbon], [U.tomas, lisbon], [U.eva, iceland], [U.jana, iceland], [U.google, vieden]]) {
  await q('INSERT INTO votes (user_id, trip_id, value) VALUES (?, ?, 1)', [u, t]);
}
await notify(U.petr, 'FRIEND_REQUEST', fMartin, 'Martin Dvořák vám poslal/a žádost o přátelství.', 0, 1);
await notify(U.petr, 'TRIP_JOINED', lisbon, 'Eva Malá', 0, 2);
await notify(U.petr, 'FRIEND_ACCEPTED', fTomas, 'Tomáš Svoboda přijal/a vaši žádost o přátelství.', 1, 120);
await notify(U.petr, 'TRIP_JOINED', tatry, 'Tomáš Svoboda', 1, 29);

// Připomínka před odjezdem už odeslaná (Brno zítra), ať ji cron neposílá znovu.
await q("INSERT INTO trip_reminders (trip_id, user_id, kind) VALUES (?, ?, 'before_3d')", [brno, U.petr]);

// ── 3) Ostatní účty ──────────────────────────────────────────
// english: výlety v EUR a GBP.
const london = await trip(U.english, { title: 'London weekend', start: day(10), end: day(12), currency: 'GBP', budget: 500, editors: [U.jana] });
await days(london, day(10), [['Arrival', 'Soho', 'Check in, dinner'], ['Museums', 'South Kensington', 'V&A, Natural History'], ['Departure', '', '']]);
await expense(london, { description: 'Hotel', amount: 360, category: 'accommodation', date: day(-3), paidBy: U.english, between: [U.english, U.jana] });
await place(U.english, london, ['British Museum', 51.519413, -0.126957, 'sight', 'wishlist', 'London', 'GB']);
await trip(U.english, { title: 'Paris', start: day(-90), end: day(-87), currency: 'EUR' });

// dedic: zdědil výlet po smazaném účtu.
const inherited = await trip(U.dedic, { title: 'Skotsko (po Ondřejovi)', start: day(80), end: day(88), currency: 'GBP', createdDaysAgo: 150 });
await days(inherited, day(80), [['Edinburgh', 'Edinburgh', 'Hrad, Royal Mile'], ['Highlands', 'Glencoe', '']]);
await notify(U.dedic, 'TRIP_TRANSFERRED', inherited, 'Ondřej Bývalý', 0, 1);

// google: jeden výlet s Petrem.
const prague = await trip(U.google, { title: 'Praha s přáteli', start: day(5), end: day(6), editors: [U.petr] });
await expense(prague, { description: 'Večeře', amount: 1840, category: 'food', date: day(-1), paidBy: U.google, between: [U.google, U.petr] });

// Hosté: ukázka + (u „host“) vlastní výlet = limit vyčerpán.
for (const key of ['host', 'host-konci', 'host-vyprsel']) {
  const s = await trip(U[key], { title: 'Ukázka: Víkend v Amsterdamu', start: day(14), end: day(16), currency: 'EUR', budget: 600, sample: 1, createdDaysAgo: 1 });
  await days(s, day(14), [['Příjezd a kanály', 'Jordaan', '14:00 check-in'], ['Muzea', 'Museumplein', '10:00 Rijksmuseum'], ['Odjezd', '', '']]);
  await expense(s, { description: 'Hotel 2 noci', amount: 320, category: 'accommodation', date: day(-10) });
}
const guestTrip = await trip(U.host, { title: 'Můj první výlet', start: day(30), end: day(33), createdDaysAgo: 1 });
await days(guestTrip, day(30), [['Den 1', 'Olomouc', '']]);

// plny: hodně výletů a míst.
const CITIES = [
  ['Paříž', 'FR', 48.8566, 2.3522], ['Berlín', 'DE', 52.52, 13.405], ['Řím', 'IT', 41.9028, 12.4964], ['Madrid', 'ES', 40.4168, -3.7038],
  ['Budapešť', 'HU', 47.4979, 19.0402], ['Krakov', 'PL', 50.0647, 19.945], ['Lublaň', 'SI', 46.0569, 14.5058], ['Atény', 'GR', 37.9838, 23.7275],
  ['Oslo', 'NO', 59.9139, 10.7522], ['Stockholm', 'SE', 59.3293, 18.0686], ['Dublin', 'IE', 53.3498, -6.2603], ['Porto', 'PT', 41.1579, -8.6291],
  ['New York', 'US', 40.7128, -74.006], ['Istanbul', 'TR', 41.0082, 28.9784], ['Marrákeš', 'MA', 31.6295, -7.9811], ['Bangkok', 'TH', 13.7563, 100.5018],
  ['Kapské Město', 'ZA', -33.9249, 18.4241], ['Sydney', 'AU', -33.8688, 151.2093],
];
const CATS = ['sight', 'food', 'stay', 'nature', 'activity', 'transport', 'other'];
const plnyTrips = [];
for (let i = 0; i < 36; i++) {
  const [city, cc] = CITIES[i % CITIES.length];
  const offset = -700 + i * 25;
  const len = 2 + (i % 9);
  const t = await trip(U.plny, {
    title: `${city} ${i < CITIES.length ? '' : '(podruhé)'}`.trim(), start: day(offset), end: day(offset + len),
    currency: pick(['CZK', 'CZK', 'EUR', 'USD']), budget: i % 3 === 0 ? 20000 : null,
    editors: i % 5 === 0 ? [U.jana] : [], createdDaysAgo: Math.max(0, -offset + 30),
  });
  plnyTrips.push(t);
  await days(t, day(offset), [[city, city, i % 2 ? 'Prohlídka města' : '']]);
  if (i % 2 === 0) await expense(t, { description: 'Ubytování', amount: 3000 + i * 120, category: 'accommodation', date: day(offset) });
}
for (let i = 0; i < 160; i++) {
  const ci = i % CITIES.length;
  const [city, cc, lat, lng] = CITIES[ci];
  const tripId = i % 4 === 0 ? null : plnyTrips[ci + (i % 2 ? CITIES.length : 0)] ?? null;
  const isPast = tripId != null && plnyTrips.indexOf(tripId) < 28;
  await place(U.plny, tripId, [
    `${pick(['Vyhlídka', 'Bistro', 'Muzeum', 'Park', 'Hostel', 'Nádraží', 'Kostel', 'Trh', 'Pláž', 'Galerie'])} ${city} ${i + 1}`,
    +(lat + (rnd() - 0.5) * 0.08).toFixed(6), +(lng + (rnd() - 0.5) * 0.08).toFixed(6),
    CATS[i % CATS.length], isPast && i % 3 ? 'visited' : 'wishlist', city, cc,
  ]);
}

// ── 4) Data pro admin (analytika a chyby) ────────────────────
const PATHS = ['/', '/dashboard', '/dashboard/trips', '/dashboard/trip/:id', '/dashboard/map', '/dashboard/budget', '/dashboard/settings'];
const REFS = [null, null, 'google.com', 'instagram.com', 't.co', 'l.facebook.com'];
const realUsers = [U.petr, U.jana, U.tomas, U.eva, U.english, U.plny, null, null, null];
const events = [];
for (let d = 0; d < 30; d++) {
  const visits = 8 + Math.floor(rnd() * 25) + (d < 7 ? 10 : 0);
  for (let v = 0; v < visits; v++) {
    const visitor = crypto.createHash('sha1').update(`v${d}-${v % 12}`).digest('hex').slice(0, 16);
    const created = ago(d, Math.floor(rnd() * 23));
    const userId = pick(realUsers);
    const ref = pick(REFS);
    events.push([created, 'pageview', userId, visitor, pick(PATHS), ref, ref === 'instagram.com' ? 'instagram' : null, pick(['mobile', 'mobile', 'desktop', 'tablet']), rnd() < 0.15 ? 1 : 0, pick(['CZ', 'CZ', 'CZ', 'SK', 'DE', null])]);
  }
  if (rnd() < 0.5) events.push([ago(d, 3), 'signup', null, 'signup' + d, '/', pick(REFS), null, 'mobile', 0, 'CZ']);
  if (rnd() < 0.7) events.push([ago(d, 5), 'trip_created', U.petr, 'tc' + d, '/dashboard/trips', null, null, 'desktop', 0, 'CZ']);
}
for (const e of events) {
  await q(`INSERT INTO analytics_events (created_at, env, name, user_id, visitor_id, path, referrer_host, utm_source, device, standalone, country)
           VALUES (?, 'production', ?, ?, ?, ?, ?, ?, ?, ?, ?)`, e);
}
const errors = [
  ['client', "TypeError: Cannot read properties of undefined (reading 'map')", '/dashboard/trip/:id', null, 14, 3, 0, null],
  ['server', 'ER_LOCK_DEADLOCK: Deadlock found when trying to get lock', '/api/trips/:id/expenses', 'POST', 2, 1, 1, null],
  ['client', 'ChunkLoadError: Loading chunk 412 failed.', '/dashboard/map', null, 37, 9, 3, null],
  ['server', 'Chyba při geokódování: timeout', '/api/geo/search', 'GET', 5, 2, 12, ago(10)],
];
for (const [source, message, path, method, count, affected, lastDaysAgo, resolved] of errors) {
  await q(`INSERT INTO app_errors (fingerprint, env, source, message, stack, path, method, count, users_affected, last_user_id, user_agent, first_seen, last_seen, resolved_at)
           VALUES (?, 'production', ?, ?, ?, ?, ?, ?, ?, ?, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)', ?, ?, ?)`,
    [crypto.createHash('sha1').update(message).digest('hex'), source, message, `${message}\n    at Example (app.js:1:1)`, path, method, count, affected, U.jana, ago(lastDaysAgo + 5), ago(lastDaysAgo), resolved]);
}

// ── Fotky: profilovky a obálky výletů ────────────────────────
// Generované obrázky (SVG → sharp → stejná cesta jako upload), ať jsou
// vidět všechny stavy: fotka / ikonka / iniciály, výlet s obálkou i bez.
await fs.rm(join(MEDIA_ROOT, 'avatars'), { recursive: true, force: true });
await fs.rm(join(MEDIA_ROOT, 'covers'), { recursive: true, force: true });

const avatarSvg = (initials, [a, b]) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
  <rect width="600" height="600" fill="url(#g)"/>
  <circle cx="300" cy="235" r="110" fill="rgba(255,255,255,0.85)"/>
  <ellipse cx="300" cy="560" rx="210" ry="170" fill="rgba(255,255,255,0.85)"/>
  <text x="300" y="262" font-family="Helvetica, Arial" font-size="84" font-weight="700" text-anchor="middle" fill="${b}">${initials}</text>
</svg>`);
const coverSvg = ([sky1, sky2, far, near]) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1200">
  <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient></defs>
  <rect width="2400" height="1200" fill="url(#s)"/>
  <circle cx="1750" cy="360" r="120" fill="rgba(255,255,255,0.75)"/>
  <path d="M0 760 L380 420 L700 700 L1100 330 L1500 720 L1850 480 L2400 800 L2400 1200 L0 1200 Z" fill="${far}"/>
  <path d="M0 950 L500 700 L900 900 L1400 640 L1900 920 L2400 760 L2400 1200 L0 1200 Z" fill="${near}"/>
</svg>`);

const setAvatarPhoto = async (userId, initials, colors) => {
  const key = await saveAvatar(await png(avatarSvg(initials, colors)));
  await q('UPDATE users SET avatar_image = ? WHERE id = ?', [key, userId]);
};
const setCover = async (tripId, palette, focusY = 50) => {
  const key = await saveCover(await png(coverSvg(palette)));
  await q('UPDATE trips SET cover_image = ?, cover_focus_y = ? WHERE id = ?', [key, focusY, tripId]);
  return key;
};

await setAvatarPhoto(U.petr, 'PV', ['#60a5fa', '#1d4ed8']);
await setAvatarPhoto(U.jana, 'JN', ['#f9a8d4', '#be185d']);
await setAvatarPhoto(U.tomas, 'TS', ['#86efac', '#15803d']);
await setAvatarPhoto(U.eva, 'EM', ['#c4b5fd', '#6d28d9']);
await setAvatarPhoto(U.english, 'EW', ['#fcd34d', '#b45309']);
await setAvatarPhoto(U.google, 'GG', ['#fdba74', '#c2410c']);
await setAvatarPhoto(U.dedic, 'DD', ['#a5f3fc', '#0e7490']);

// Fotografické obálky: výřezy z jediné fotky v repu (src/assets/hero_travel.webp,
// 2880×1922), ať je vidět, jak vypadá skutečná fotka; ostatní jsou kreslené.
const HERO = join(__dirname, '..', '..', 'src', 'assets', 'hero_travel.webp');
const setPhotoCover = async (tripId, [left, top, width, height], focusY = 50) => {
  const buffer = await sharp(HERO).extract({ left, top, width, height }).jpeg({ quality: 90 }).toBuffer();
  const key = await saveCover(buffer);
  await q('UPDATE trips SET cover_image = ?, cover_focus_y = ? WHERE id = ?', [key, focusY, tripId]);
};

await setPhotoCover(lisbon, [1100, 700, 1700, 1000], 55);   // serpentiny
await setPhotoCover(tatry, [0, 250, 1900, 1000], 45);       // mlha v údolí
await setPhotoCover(iceland, [1200, 0, 1680, 1000], 60);    // hřebeny při západu
await setPhotoCover(asia, [0, 0, 2880, 1300], 30);          // celá krajina
await setPhotoCover(stag, [500, 900, 1800, 1000], 50);      // les a silnice
await setCover(japan, ['#fecdd3', '#fb7185', '#9f1239', '#4c0519']);
await setCover(croatia, ['#cffafe', '#22d3ee', '#0e7490', '#164e63'], 70);
await setCover(vieden, ['#fef3c7', '#fcd34d', '#a16207', '#422006'], 60);
await setCover(london, ['#e5e7eb', '#9ca3af', '#4b5563', '#111827']);
await setCover(prague, ['#fee2e2', '#f87171', '#991b1b', '#450a0a'], 65);
// Ukázkový výlet pro hosty: kopie sdílí klíč obálky (lib/media.js).
const sampleCover = await setCover(sample, ['#ddd6fe', '#a78bfa', '#5b21b6', '#2e1065']);
await q('UPDATE trips SET cover_image = ? WHERE is_sample = 1', [sampleCover]);

await db.end();
const total = Object.keys(U).length;
console.log(`✅ journeo_dev naplněna: ${total} účtů (…@journeo.test), přehled účtů je v hlavičce server/scripts/seed-dev.mjs.`);
console.log('   Heslo: DEV_PASSWORD ve stejném souboru. Ukázka pro hosty: SAMPLE_TRIP_ID=1.');
