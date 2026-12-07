# Changelog

All notable changes to Journeo are documented here. This project follows
[Semantic Versioning](https://semver.org/).

## [1.9.0] – 2026-12-07

Announced in the app as v1.9 (it also announces the 1.8.1 guest trial and
trip reminder, plus the 2026-11/12 security and UX fixes).

### Added — Profile photos and trip covers

- **Storage** — files on disk under `MEDIA_ROOT` (VPS `/var/lib/journeo/media`,
  served by Caddy at `/media/*`, immutable cache; dev: Express static), random
  22-char keys, a new key on every change. Migration `016_media.sql` (run
  before deploy): `users.avatar_image`, `users.google_picture`,
  `trips.cover_image`, `cover_focus_x/y`; Google URLs move out of `avatar_url`,
  which now only holds preset ids.
- **Processing** (`server/lib/media.js`, sharp) — EXIF rotation, all metadata
  stripped, WebP output; avatar 512 px (+256 px JPEG for OG), cover 2400/1200
  px + 1200×630 `-og.jpg` following the focus point. 10 MB, 40 Mpx, JPEG/PNG/
  WebP/AVIF; HEIC rejected. Client downscales to 2560 px.
- **API** — `POST/DELETE /api/profile/avatar`, `POST /api/profile/avatar/google`,
  `POST/PATCH/DELETE /api/trips/:id/cover` (owner/editor). Guests blocked,
  `uploadLimiter` 30/hour. New Google accounts get their photo imported.
- **Cleanup** — trip copies share the cover key; files are deleted when nothing
  references them (replace, trash purge, account deletion) and the nightly
  purge-trash cron sweeps orphans older than 1 hour.
- **UI** — avatar crop dialog (react-easy-crop), "Vlastní fotka" in Settings
  with drag & drop and Google import; `TripCover` banner with Notion-style
  reposition; covers on trip cards, hero card, sidebar next trip, public/
  read-only/invite views, PDF title page and OG images.
- Events `avatar_uploaded`, `avatar_removed`, `cover_added`, `cover_changed`,
  `cover_repositioned`, `cover_removed`. Privacy policy updated (effective
  7 December 2026). Daily backup also uploads a media tarball when it changes.

### Changed

- Desktop trip cards: cover or tinted band on top, planning facts (days
  planned, packed, spent, shared, likes), delete moved to an always-visible
  "…" menu (owner only); footer with "Otevřít" and hover trash removed.

## [1.8.1] – 2026-11-02

Not announced in the app (no release notes, `APP_VERSION` stays 1.8) — it only
changes how new visitors get in.

### Added — Try without signing up (guest trial)

- **Guest accounts** — `users.is_guest`, `users.guest_expires_at`,
  `trips.is_sample` (migration `013_guest_accounts.sql`, run before deploy).
  A guest is a real account with an undeliverable `@guest.journeo.invalid`
  address (blocked in every auth email endpoint), no password login.
- **Trial lifecycle** — 3-day trial, then 1 day read-only (`auth` middleware
  answers writes with 403 `GUEST_EXPIRED`, account deletion still allowed),
  then 401 `GUEST_ENDED` and the nightly cron deletes the account (trips and
  places cascade, analytics is detached).
- **`POST /api/auth/guest`** — starts a trial; `guestLimiter` (5/hour/IP, DB
  store), `GUEST_HOURLY_CAP` env (default 200), bots rejected. Copies the
  sample trip from `SAMPLE_TRIP_ID` env (activities, packing, places, personal
  expenses, documents), shifted to start in 21 days.
- **`POST /api/auth/guest/claim`** — after register / login / Google the client
  sends the guest token and its trips, places, expenses, votes and analytics
  move to the real account; the sample is dropped if the account already had
  trips. Guest tokens can only be claimed once and never for a real account.
- **Limits** — guest: 1 own trip + the sample (create, copy and restore check
  it, 403 `GUEST_TRIP_LIMIT`); friends, sharing, share/invite links, joining
  and password change return 403 `GUEST_LOCKED`. Guests are hidden from friend
  search and requests; sample trips are hidden on friend profiles.
- **Entry points** — landing "Kam jedeš?" starts the trial directly (lazy
  registration); "Vyzkoušet bez registrace" on the landing hero, bottom CTA and
  the `/auth` email step.
- **UI** — `guest/guestUi`: `GuestBanner` (time left, save account, expired
  state with PDF via `?export=pdf`), `GuestUpsellSheet` (opened by `api.js` on
  any 403 `GUEST_*`), `GuestLockedPanel` (Friends, friend invite), Settings
  "Zkušební účet" group, "Ukázka" badge, upgrade heading on `/auth`, logout
  warning for guests. PWA install offer hidden for guests.
- **Admin & analytics** — guests and sample trips excluded from user/trip
  stats and lists; dashboard shows active guests and 30-day conversions.
  Events `guest_started`, `guest_converted`, `guest_trial_clicked`,
  `guest_upsell_shown`, `guest_upgrade_clicked`.
- Privacy policy section 1 mentions the trial (effective 2 November 2026).

### Added — Trip reminder

- **Reminder 3 days before a trip** — daily cron `/api/cron/trip-reminders`
  (07:00 UTC, `CRON_SECRET`) emails the owner and collaborators what's left:
  unpacked items, days without a plan, missing documents (`lib/tripReminders.js`,
  `sendTripReminderEmail`, CS/EN). `trip_reminders` dedupes per trip, person and
  kind; a failed send is retried on the next run. Guests, unverified accounts,
  sample and trashed trips are skipped. Link carries UTM `email / reminder`.
- **Setting** "Připomínka před cestou" (`user_settings.email_trip_reminders`,
  migration `014_trip_reminders.sql`, run before deploy).

### Changed

- Shared trip "Zkopírovat si výlet" without an account starts a trial (no
  sample trip, `POST /auth/guest { sample: false }`) and copies right away
  instead of sending people to sign-up.

## [1.8.0] – 2026-11-01

### Added — Journeo on your home screen

- **Installable PWA** — `public/manifest.json` now has icons (192, 512,
  maskable 512 in `public/icons/`), `start_url: /dashboard`, light
  `#fbfbfd` colors and a Czech name/description; `index.html` links an
  `apple-touch-icon`. Chrome now offers installation.
- **Install flow** — `utils/pwaInstall.js` captures `beforeinstallprompt` and
  picks a mode (`prompt`, `ios`, `android`, `inapp`, `installed`).
  `pwa/InstallAppSheet` shows iPhone (Share → Add to Home Screen), Android
  (⋮ menu) and in-app browser (open in Safari/Chrome + copy link) guides;
  `pwa/InstallAppCard` on the overview (phones only, after a first trip or a
  second visit, dismissible for 14 days); "Přidat na plochu" in the account
  menu, mobile menu and Settings → Aplikace.
- **Email preferences** — Settings → E-mailová upozornění with switches for
  friend requests, settled debts and handed-over trips (`user_settings.email_*`,
  migration `011_email_prefs.sql`, `lib/emailPrefs.js`). Verification codes are
  always sent; optional emails link to Settings in the footer.
- **Own analytics and error tracking (admin)** — cookie-less
  `analytics_events` and grouped `app_errors` (migration
  `012_analytics_errors.sql`), `POST /api/collect/events|error`, server
  `track()` for key actions, wrapped `console.error` with request context,
  client `ErrorBoundary` (reloads once on a stale chunk). Admin tabs Analytika
  and Chyby, user activity timeline. "Měření používání" toggle in cookie
  settings; privacy policy section 4 updated.

### Changed

- iOS home-screen app: top bars use `--safe-top` (safe-area inset plus a
  margin in standalone mode) so they clear the status bar.
- Skeleton loaders replace content spinners everywhere (app shell, admin,
  share modal, friends search, place suggestions, ECB rate).
- Shared trip (`/share`) defaults to light mode.
- Dashboard logo links to the landing page.

### Fixed

- Landing "Kam jedeš?" input collapsed on phones (`flex-1` in a column).
- Overview Countries tile counted wishlist places.
- Notifications showed "?" for deleted or nameless users.
- Admin totals summed different currencies; now converted to CZK.

## [1.7.0] – 2026-10-30

### Added — Expenses in any currency

- **Trip currency** — `trips.currency` (migration `010_trip_currency.sql`,
  backfilled from the owner's settings). All trip amounts (expenses, splits,
  settlements, budget limit) are in it, so shared trips are consistent.
  `POST /api/trips/:id/currency` changes it, optionally converting every amount
  at the latest ECB rate; expenses entered in the new currency go back to their
  exact original amount. "Měna výletu" control in the budget.
- **Foreign-currency expenses** — `trip_expenses.original_amount`,
  `original_currency`, `exchange_rate`, `rate_date`, `rate_source`. The add
  form has a currency picker (30 ECB currencies, search, pinned + recent,
  keyboard combobox) and shows the converted amount; the ECB rate for the
  expense date (`GET /api/settings/exchange-rate?date=`) is fetched only for
  new or changed expenses and can be overridden manually. Custom splits are
  entered in the expense currency and converted to the cent.
- **Main currency** — the settings currency is now the default for new trips
  and for cross-trip totals (overview, statistics, balances summary), which are
  converted via `server/lib/rates.js` / `GET /api/settings/exchange-rates`.
- **Editable trip dates** — `trip/TripDatesEditor` popover from the header
  date. Overlapping ranges keep the plan on the same calendar days, a moved trip
  shifts the plan; dropping days with content asks first. `PUT` takes
  `dayShift` to move day-linked places.
- **Editable links and notes** in `trip/NotesTool` (label and URL inline).

### Changed

- Settings currency change no longer rewrites every trip's amounts.
- Expense delete is instant with an undo toast / Cmd+Z (shared
  `ui/undoToast`, also used for trips); no trash for expenses.
- Expenses and the budget limit update optimistically; the latest queued save
  wins, client ids are kept across saves, failed saves roll back.
- Add-expense Esc closes one layer at a time; currency pickers and the dates
  editor are overlays, so nothing jumps when they open.

## [1.6.0] – 2026-10-26

### Added — Quick start and trip invites

- **Trip composer** (`TripComposer`) — one component for every new trip: the
  first-run view on the empty overview (`variant="first"`, "Kam to bude?") and
  the `/dashboard/new` page behind "+ Vytvořit výlet" and the N shortcut
  (`variant="new"`). Destination autocomplete, quick dates (this weekend, next
  weekend, a week next month, custom), optional packing prefill by trip type
  and a live `TripPreview` of days, packing and map pin. Esc leaves the page
  (the first Esc only closes destination suggestions).
- **Prefilled trips** — `handleCreateStarterTrip` creates the trip, then fills
  named days (arrival / … / heading home), the packing template when a type is
  picked, and the destination as an itinerary place for day 0. Steps report
  progress; a half-filled trip is opened instead of retried, so no duplicates.
- **Welcome checklist** (`trip/WelcomeChecklist`) on the first trip only:
  pack, plan day one, invite the crew; ticks off from real actions
  (`utils/onboarding.js`, localStorage `journeo_welcome`).
- **Trip invite links** — `trips.invite_token` (migration
  `009_trip_invite.sql`), `POST|DELETE /api/trips/:id/invite-link`,
  `POST /api/trips/join/:token` (joins as editor, keeps an existing role),
  public preview `GET /api/public/invite/:token` (shape only, no contents),
  `/join/:token` page that finishes the join after sign-up (`?accept=1`), OG
  tags and image for invite links, `TRIP_JOINED` notification for the owner.
- **Copy a shared trip** — `POST /api/trips/copy/:shareToken` copies plan,
  packing (unchecked) and places (no stays) into the caller's account; past
  trips move to start in 30 days. "Zkopírovat si výlet" on `/share/:token`,
  now visible on mobile too.
- **Landing hero** asks "Kam jedeš?" and carries the destination through
  sign-up (`/dashboard?plan=…`).
- **Empty states** — shared `EmptyShowcase` (copy, one action, labelled sample
  preview) for All trips, Statistics and Budget without trips;
  `BudgetEmptyState` with category quick-start and inline limit for a trip
  without expenses; a map side-panel intro with three ways to add a place.

### Changed

- `CreateTripModal` removed in favour of the composer page.
- Share modal redesigned: 880 px, "Kdo jede" on the left, invite link as the
  primary action and the read-only link as a switch on the right. The trip
  header Share button uses the share icon.
- What's new modal redesigned: version rail plus release detail; indigo
  accents removed per the one-blue rule.
- New accounts default to the light theme (register, Google sign-up, settings
  fallback, client default).

## [1.5.0] – 2026-10-06

### Changed — Trip detail redesigned as a notebook

The trip page was rebuilt around one day at a time, with the tools filed as
divider tabs on the page edge instead of competing with the day list for one
sidebar column.

- **Day pages** (`trip/DayPage`) — editable day title, place and plan on ruled
  paper (`.ruled-paper`); the plan textarea grows with its content. Prev/next
  links in the page footer, ←/→ keys and a horizontal swipe flip days.
- **Date strip** (`trip/DayStrip`) — weekday, numeral and place per day, today
  marked, auto-scrolls the selected day into view; edge fades only where the
  strip continues.
- **Divider tabs** (desktop) — Program, Balení, Odkazy a poznámky, Mapa and
  Rozpočet with live status; the active tab merges with the page. On mobile a
  bottom bar Program · Balení · [+ Výdaj] · Odkazy · Rozpočet, map in the
  header.
- **Autosave** replaces the manual "Uložit plán" button and the unsaved-changes
  dialog: edits save ~0.8 s after typing stops, saves are serialized, a
  pending change is flushed on leave, and the header shows Saving / Saved /
  retry on error.
- **Packing** (`trip/PackingTool`) — progress, "still to pack" and a
  collapsible "packed" group. **Links & notes** (`trip/NotesTool`) — compact
  composer; entries split into links (with hostname) and notes.
- **Budget inside a trip** — `Budget` takes `addRequest` (open the add-expense
  form from outside, used by "+ Výdaj") and renders an embedded ledger when
  `hideHeader`: a one-sentence summary, a category ledger that doubles as a
  filter, a hairline balances section, and history grouped by date with the
  trip day number.
- Share modal is light-first with `dark:` variants.
- Uppercase, widely tracked micro-labels were replaced with sentence-case
  labels across the dashboard, admin and public share view.
- `DESIGN.md` added; `PRODUCT.md` now records light as the primary register.

### Changed — App shell: passport sidebar and unified mobile navigation

- **Desktop sidebar** is a flush 264px column with a hairline instead of a
  floating card. It opens with a "passport" (avatar, name, visited countries,
  trips, days on the road, flag stamps) that toggles an account panel with
  appearance, settings and logout; one filled "+ Vytvořit výlet", ⌘K search,
  nav with a quiet blue-50 active state, and a next-trip countdown card
  (hidden on the overview). The bell and Admin entry moved into the sidebar;
  the floating top-right actions are gone.
- **Mobile**: top bar logo · search · bell · avatar (44px targets); the
  avatar replaces the hamburger everywhere, including the fullscreen map, and
  opens the passport as a bottom sheet. `MobileTabBar` is now the same
  full-width bar as in the trip detail — Přehled · Výlety · [+ Výlet] · Mapa ·
  Výdaje (four slots on the map) — and the floating "+" FAB was removed.
- `NotificationBell` takes `placement="sidebar"`; nav items carry short
  labels (`dashboardLayout.navShort`).

## [1.4.0] – 2026-08-06

### Added — Spotlight search (⌘K)

A command palette over the whole dashboard that searches *content*, not just
navigation. It indexes trips, itinerary days, expenses, packing items, notes,
saved places and friends alongside pages and actions, and every result is a
deep link into the exact spot it describes.

- **⌘K / Ctrl+K from anywhere**, including from inside a text field, plus a
  visible trigger in the sidebar and a search icon in the mobile top bar.
- **Diacritics-insensitive fuzzy matching** (`src/utils/fuzzy.js`) — "londyn"
  matches "Londýn"; per-token scoring across title, subtitle and keywords, so
  "praha 890" finds an expense by trip and amount. Matched characters are
  highlighted in the result title.
- **Deep links** — places focus and open on the map (`?place=<id>`), itinerary
  days open on that day (`?day=<n>`, 1-based), expenses / packing / notes open
  the matching trip tool (`?view=`).
- **Actions** — create a trip, switch appearance, switch language, log out.
- **Recents** — the last five opened items, kept in `localStorage`, shown
  before anything is typed alongside active trips and quick starts.
- **Keyboard** — arrows/Tab to move, Enter to open, Escape to close; grouped
  results ordered by best match, with the active row scrolled into view.
- Loaded as its own lazy chunk, so it costs nothing until first use. Places and
  friends are fetched once, on first open.

### Added — Dashboard overview

The overview was rebuilt around one question — "what now?" — instead of a
generic list of trips.

- **Hero card** (`overview/HeroCard`) adapts to the user's actual situation:
  the trip under way (today's day and plan, jump-in actions), a countdown for
  an upcoming trip, the last trip as a memory, or a first-run invitation.
- **Readiness card** (`overview/ReadinessCard`) — a weighted score (itinerary
  40, packing 30, places 15, documents 15) shown as a ring, with all four
  pillars listed and each linking to the tool that completes it, so the
  percentage is never a number taken on faith.
- **Metric tiles** (`overview/OverviewTiles`) — budget, cross-trip settle-up,
  countries visited and trip count. A four-column grid on desktop, a full-bleed
  horizontal snap rail on mobile.
- **Side data** (`overview/useOverviewData`) loads places, the settle-up rollup
  and pending friend requests independently; each failure degrades one tile to
  "—" rather than taking the overview down.

### Changed

- The overview no longer carries its own search box and status tabs. Filtering
  and sorting trips lives in **My trips**; finding anything specific is now
  ⌘K's job.
- `TripDetail` accepts `?day=<n>`; an explicit deep link now wins over the
  default "jump to today" behaviour. `MapPage` accepts `?place=<id>` and
  consumes the parameter after focusing.
- Helpers that had been copy-pasted across pages were extracted and shared:
  `utils/trip`, `utils/tripColor`, `utils/country`, `utils/currency`, and the
  `AnimatedValue` / `MetricCard` components (previously duplicated in
  Statistics and AllTrips).

### API

- Added `GET /api/trips/balances-summary` — a settle-up rollup across every
  trip the user takes part in, including recorded settlements. It can't be
  derived from `GET /api/trips`, which doesn't carry them.

## [1.3.0] – 2026-07-24

### Added — Places Map

Journeo now has a map. Users can save places — visited or on their wishlist —
on a personal global map spanning every trip, and on a per-trip map where places
are pinned to itinerary days and connected by a route. The experience is a single
immersive canvas, unified across desktop and mobile.

- **Global map** (`/dashboard/map`) — every saved place across all trips on one
  canvas, filterable by status (visited / wishlist), category, and trip.
- **Trip map** — places bound to itinerary days, with a dashed route drawn
  between them in day order and a total-distance summary.
- **Add a place** — via a crosshair ("place here") flow so the pin never hides
  under a finger or cursor, or by searching an address (Nominatim geocoding).
- **Reverse geocoding** — clicking/placing a point fills in the address, city,
  and country when available; the place still saves with bare coordinates if not.
- **Import from itinerary** — pull the locations written into a trip's daily
  plans onto the map in one action (server-side geocoding, batched).
- **Unified immersive UI** — a full-bleed map with floating controls and an
  information panel: a draggable bottom sheet on mobile, a collapsible floating
  side panel on desktop (shared `MapWorkspaceView`).
- **Light and dark map themes** — CARTO raster tiles matched to the app theme.

### Changed

- The global map and trip map desktop layouts were unified with the mobile
  immersive view; the previous side-column-in-flow desktop layout was removed.

### Database

- Added the `places` table (migration `server/migrations/005_places.sql`).

## [1.2.0] – 2026-07-10

### Added — PDF Trip Export

Every trip can now be exported as a polished, print-ready PDF document that
mirrors everything the user sees on the trip screen — designed to feel
unmistakably like Journeo (Inter typography, the signature blue accent,
soft rounded cards, and a handwritten "Bon voyage!" sign-off).

- **Export PDF button** — in the trip header on both desktop and mobile,
  available to owners, editors, and viewers alike.
- **Section picker** — clicking Export PDF opens a selection sheet so the user
  can choose exactly which sections (itinerary, packing list, links & notes,
  budget) go into the document, instead of always getting everything.
- **Complete trip snapshot** — the document includes the trip title and dates,
  quick-stat chips (days, stops, budget), the full day-by-day itinerary with
  locations and plans, the packing list with its checked-off state, and all
  saved links & notes.
- **Budget section** — total spent vs. planned target with a progress bar,
  a per-category breakdown, and a full expense table including the date,
  category, and who paid for each expense.
- **Balances for shared trips** — each member's net balance and the suggested
  settlements are folded into the budget section when the trip has shared
  expenses (fetched from `GET /api/trips/:id/balances`).
- **Fully localized** — the PDF renders in the user's language (cs / en),
  including dates and number formatting.
- **Zero new dependencies** — implemented as a print-optimized stylesheet
  (`TripPdfExport.jsx` plus a dedicated `@media print` layer) rendered through
  the browser's native PDF engine, so the output is crisp vector text, not a
  screenshot.

### Changed

- The trip detail header gained a dedicated export action next to Share.

## [1.1.0] – 2026-06-29

### Added — Advanced Expense Splitting / Shared Budgets

The Trip Budget feature has been expanded into a full expense-splitting system
(in the spirit of Splitwise / Spend Together), so collaborators on a shared trip
can track who paid for what and settle up fairly.

- **Who paid** — each expense now records which trip member paid for it
  (`paid_by` on `trip_expenses`).
- **Split among collaborators** — costs can be divided equally or with custom
  amounts across selected trip members, stored in a new `expense_splits`
  junction table.
- **Personal expenses** — an expense can be marked personal (not split) so it
  stays out of the shared ledger while still counting toward the budget.
- **Balances overview** — the Budget tab shows a glassmorphism "Balances" card
  with each member's net balance (gets back / owes / settled up) and their real
  chosen avatar.
- **Simplified settlements** — a backend debt-simplification engine
  (`server/lib/balances.js`) computes the minimal set of "who pays whom"
  transactions, surfaced via a new `GET /api/trips/:id/balances` endpoint.

### Added — Settle Up (Vyrovnání dluhů)

Debts can now be settled directly in the app, with bank details and an email
notification to close the loop.

- **Settle Up** — a button next to each debt you owe opens a glassmorphism modal
  showing "You owe [amount] to [name]" and the recipient's bank account, with a
  "Mark as paid" action.
- **Bank account / IBAN** — a profile field (Settings) so trip mates can pay you
  back; shown in the Settle Up modal with one-tap copy.
- **Compensating transactions** — settlements are recorded in a dedicated
  `trip_settlements` ledger and folded into the balance engine, zeroing the debt
  without inflating the budget total.
- **Email notification** — the person who was owed money gets a localized
  (cs / en) email when their debt is settled, sent non-blocking via Nodemailer.
- **All-settled confirmation** — once everyone is square, the Balances card shows
  a persistent "Everyone's settled up 🎉" banner.
- New endpoint: `POST /api/trips/:id/settle`.

### Changed

- `PUT /api/trips/:id` and `GET /api/trips` now persist and return each expense's
  `paidBy` and `splits`.
- `GET /api/trips/:id/balances` now folds in recorded settlements and includes
  each member's `bankAccount`.
- Currency conversion now scales split amounts alongside expense totals so they
  stay consistent.
- The Add Expense modal was redesigned to be more compact, with a clearer
  split/personal toggle and inline payer selection.

### Database

- Added `paid_by` to `trip_expenses` (FK → `users`, `ON DELETE SET NULL`).
- Added the `expense_splits` table (FK → `trip_expenses` `ON DELETE CASCADE`).
- Added `bank_account` to `users`.
- Added the `trip_settlements` table (FK → `trips` / `users`, `ON DELETE CASCADE`).
- Migrations: `server/migrations/001_expense_splitting.sql` and
  `002_settle_up.sql` (both idempotent).

## [1.0.0] – 2026-06-19

### Added — First public release

- Trip planning with a day-by-day itinerary.
- Budget with a target amount and expense tracking.
- Friends and trip sharing via a personal link with roles.
- Travel statistics gathered in one place.
- Light and dark mode, available in English and Czech.

[1.3.0]: https://github.com/
[1.2.0]: https://github.com/
[1.1.0]: https://github.com/
[1.0.0]: https://github.com/
