-- ============================================================
-- Journeo V2 – MariaDB Database Schema
-- Database: voreldb
-- ============================================================

-- ── Uživatelé ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    has_password TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = účet jen přes Google (heslo si nikdy nenastavil)',
    first_name VARCHAR(100) DEFAULT NULL,
    last_name VARCHAR(100) DEFAULT NULL,
    avatar_url TEXT DEFAULT NULL,
    avatar_image VARCHAR(40) NULL DEFAULT NULL COMMENT 'Klíč nahrané profilovky (avatars/<klíč>.webp)',
    google_picture VARCHAR(500) NULL DEFAULT NULL COMMENT 'URL fotky z Google účtu, jen pro jednorázový import',
    bio TEXT DEFAULT NULL,
    bank_account VARCHAR(64) DEFAULT NULL COMMENT 'Číslo účtu / IBAN pro vyrovnání dluhů',
    invite_token VARCHAR(64) UNIQUE NULL DEFAULT NULL,
    role ENUM('user', 'admin') DEFAULT 'user',
    is_guest TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Zkušební účet bez registrace',
    guest_expires_at DATETIME NULL COMMENT 'Konec zkoušky; den poté se účet smaže',
    is_verified TINYINT(1) DEFAULT 0,
    token_version INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Bump zneplatní všechny dříve vydané JWT',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_users_email (email),
    INDEX idx_users_guest (is_guest, guest_expires_at),
    INDEX idx_users_avatar_image (avatar_image)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Uživatelská nastavení ────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_settings (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL UNIQUE,
    theme ENUM('dark', 'light', 'system') DEFAULT 'light',
    language ENUM('cs', 'en') DEFAULT 'cs',
    currency VARCHAR(10) DEFAULT 'CZK',
    email_friend_requests TINYINT(1) NOT NULL DEFAULT 1,
    email_settlements TINYINT(1) NOT NULL DEFAULT 1,
    email_trip_transfers TINYINT(1) NOT NULL DEFAULT 1,
    email_trip_reminders TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Výlety ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trips (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    title VARCHAR(255) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    share_token VARCHAR(64) UNIQUE NULL DEFAULT NULL,
    invite_token CHAR(64) UNIQUE NULL DEFAULT NULL COMMENT 'Zvací odkaz /join/:token, kdo ho přijme, je editor',
    budget_target DECIMAL(12,2) NULL DEFAULT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'CZK' COMMENT 'Měna výletu, v ní jsou všechny částky výletu',
    cover_image VARCHAR(40) NULL DEFAULT NULL COMMENT 'Klíč obálky (covers/<klíč>-2400.webp, -1200.webp)',
    cover_focus_x TINYINT UNSIGNED NOT NULL DEFAULT 50 COMMENT 'Bod zaostření obálky, vodorovně 0–100 %',
    cover_focus_y TINYINT UNSIGNED NOT NULL DEFAULT 50 COMMENT 'Bod zaostření obálky, svisle 0–100 %',
    is_sample TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Ukázkový výlet ze zkušebního režimu',
    version INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Zvyšuje se při každém PUT /api/trips/:id (ochrana proti přepsání)',
    deleted_at DATETIME NULL DEFAULT NULL COMMENT 'Non-NULL = výlet je v koši; po 30 dnech se maže natvrdo',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_trips_user (user_id),
    INDEX idx_trips_deleted (deleted_at),
    INDEX idx_trips_cover (cover_image),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Denní plány (itinerář) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS trip_activities (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    day_index INT UNSIGNED NOT NULL COMMENT 'Pořadí dne (0, 1, 2, ...)',
    date DATE NOT NULL,
    title VARCHAR(255) DEFAULT '' COMMENT 'Název dne, např. Den 1',
    plan TEXT DEFAULT '' COMMENT 'Textový plán pro den',
    location VARCHAR(255) DEFAULT '' COMMENT 'Lokace / město',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_activities_trip (trip_id),
    UNIQUE KEY uq_trip_day (trip_id, day_index),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Místa na mapě ────────────────────────────────────────────
-- Bod na mapě. Může patřit k výletu (a volitelně ke dni itineráře),
-- nebo být osobní — trip_id NULL = wishlist mimo výlet.
CREATE TABLE IF NOT EXISTS trip_places (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NOT NULL COMMENT 'Kdo místo vytvořil',
    trip_id      INT UNSIGNED NULL COMMENT 'NULL = osobní místo mimo výlet',
    day_index    INT UNSIGNED NULL COMMENT 'Volitelná vazba na den itineráře',
    name         VARCHAR(255) NOT NULL,
    address      VARCHAR(500) NULL,
    lat          DECIMAL(9,6) NOT NULL,
    lng          DECIMAL(9,6) NOT NULL,
    category     ENUM('sight','food','stay','nature','activity','transport','other') NOT NULL DEFAULT 'other',
    status       ENUM('wishlist','visited') NOT NULL DEFAULT 'wishlist',
    note         TEXT NULL,
    country_code CHAR(2) NULL,
    city         VARCHAR(120) NULL,
    source       ENUM('manual','search','gps','itinerary') NOT NULL DEFAULT 'manual',
    sort_order   INT UNSIGNED NOT NULL DEFAULT 0,
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_places_user (user_id),
    INDEX idx_places_trip (trip_id, day_index),
    INDEX idx_places_country (user_id, country_code),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Cache geokódování ────────────────────────────────────────
-- Odpovědi Nominatimu (viz lib/geocode.js). Šetří jeho rate limit
-- a dělá z dávkového importu míst z itineráře instantní operaci.
CREATE TABLE IF NOT EXISTS geocode_cache (
    cache_key   VARCHAR(191) PRIMARY KEY COMMENT 'search:<sha1(q|lang)> nebo rev:<lat>,<lng>|<lang>',
    response    LONGTEXT NOT NULL COMMENT 'JSON pole normalizovaných výsledků',
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_geocache_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Výdaje ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trip_expenses (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    description VARCHAR(255) NOT NULL,
    amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00 COMMENT 'V měně výletu',
    original_amount DECIMAL(14, 2) NULL COMMENT 'Částka v měně, ve které se platilo (NULL = v měně výletu)',
    original_currency CHAR(3) NULL,
    exchange_rate DECIMAL(20, 10) NULL COMMENT '1 jednotka original_currency = exchange_rate jednotek měny výletu',
    rate_date DATE NULL COMMENT 'Den kurzu ECB',
    rate_source ENUM('ecb', 'manual') NULL,
    category ENUM('transport', 'accommodation', 'food', 'activities', 'other') DEFAULT 'other',
    date DATE DEFAULT NULL,
    paid_by INT UNSIGNED DEFAULT NULL COMMENT 'Uživatel, který výdaj zaplatil (NULL = osobní výdaj bez rozdělení)',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_expenses_trip (trip_id),
    INDEX idx_expenses_paid_by (paid_by),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (paid_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Rozdělení výdajů (kdo komu kolik dluží) ──────────────────
-- Junction table: jeden řádek = podíl jednoho účastníka na jednom výdaji.
CREATE TABLE IF NOT EXISTS expense_splits (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    expense_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00 COMMENT 'Částka, kterou tento účastník dluží za daný výdaj',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_expense_user (expense_id, user_id),
    INDEX idx_splits_expense (expense_id),
    INDEX idx_splits_user (user_id),
    FOREIGN KEY (expense_id) REFERENCES trip_expenses(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Vyrovnání dluhů (settle up) ──────────────────────────────
-- Each row is a compensating payment: from_user paid to_user `amount`,
-- which the balance engine folds in to zero out their debt.
CREATE TABLE IF NOT EXISTS trip_settlements (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    from_user_id INT UNSIGNED NOT NULL COMMENT 'Plátce (dlužník)',
    to_user_id INT UNSIGNED NOT NULL COMMENT 'Příjemce (věřitel)',
    amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_settlements_trip (trip_id),
    INDEX idx_settlements_from (from_user_id),
    INDEX idx_settlements_to (to_user_id),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Balící seznam ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trip_packing_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    text VARCHAR(255) NOT NULL,
    checked TINYINT(1) DEFAULT 0,
    created_by INT UNSIGNED NULL DEFAULT NULL COMMENT 'Kdo položku přidal (NULL = neznámý)',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_packing_trip (trip_id),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    CONSTRAINT fk_packing_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Odkazy a poznámky ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trip_documents (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    created_by INT UNSIGNED NULL DEFAULT NULL COMMENT 'Kdo odkaz/poznámku přidal (NULL = neznámý)',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_documents_trip (trip_id),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    CONSTRAINT fk_documents_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Přátelství ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS friendships (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    requester_id INT UNSIGNED NOT NULL,
    addressee_id INT UNSIGNED NOT NULL,
    status ENUM('PENDING', 'ACCEPTED', 'DECLINED', 'BLOCKED') DEFAULT 'PENDING',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_friendship (requester_id, addressee_id),
    INDEX idx_friendship_addressee (addressee_id),
    FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Notifikace ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    type ENUM('FRIEND_REQUEST', 'FRIEND_ACCEPTED', 'TRIP_VOTED', 'TRIP_TRANSFERRED', 'TRIP_JOINED') NOT NULL,
    reference_id INT UNSIGNED DEFAULT NULL COMMENT 'ID přátelství nebo výletu',
    message TEXT DEFAULT NULL,
    is_read TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_notif_user (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Hlasování (Reddit-style) ────────────────────────────────
CREATE TABLE IF NOT EXISTS votes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    trip_id INT UNSIGNED NOT NULL,
    value TINYINT NOT NULL COMMENT '1 = upvote, -1 = downvote',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_user_trip_vote (user_id, trip_id),
    INDEX idx_vote_trip (trip_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Spolupracovníci na výletech ─────────────────────────────
CREATE TABLE IF NOT EXISTS trip_collaborators (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    role ENUM('owner', 'editor', 'viewer') NOT NULL DEFAULT 'viewer',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_trip_user (trip_id, user_id),
    INDEX idx_collab_user (user_id),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Ověřovací tokeny ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS verification_tokens (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NULL DEFAULT NULL COMMENT 'Jen EMAIL_CHANGE: účet, kterému se mění e-mail',
    email VARCHAR(255) NOT NULL,
    token VARCHAR(255) NOT NULL,
    type ENUM('REGISTER', 'RESET', 'EMAIL_CHANGE') NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_tokens_email (email),
    INDEX idx_tokens_user (user_id, type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Sdílené počítadlo rate limitů ────────────────────────────
-- In-memory počítadla express-rate-limit nejsou na serverless sdílená
-- mezi instancemi; tahle tabulka ano (viz lib/dbRateStore.js).
CREATE TABLE IF NOT EXISTS rate_limits (
    rl_key VARCHAR(191) PRIMARY KEY,
    hits INT UNSIGNED NOT NULL DEFAULT 1,
    reset_at DATETIME NOT NULL,

    INDEX idx_rate_limits_reset (reset_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── Odeslané připomínky výletů (aby nepřišly dvakrát) ────────
CREATE TABLE IF NOT EXISTS trip_reminders (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    kind VARCHAR(16) NOT NULL COMMENT 'before_3d',
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uniq_trip_reminder (trip_id, user_id, kind),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Analytika a chyby (z migrace 012) ──────────────────────
-- ============================================================
-- Migration 012 – Vlastní analytika a hlídání chyb
--
-- analytics_events: zobrazení stránek a akce uživatelů (registrace,
-- nový výlet, přidané místo…). Bez cookies: anonymní návštěvník je
-- denně se měnící hash (IP + prohlížeč + den + tajný klíč), IP se
-- neukládá. Přihlášený uživatel má user_id; po smazání účtu se
-- vynuluje (SET NULL), takže zůstane jen anonymní statistika.
-- env odděluje produkci od lokálního vývoje (ten běží proti stejné DB).
--
-- app_errors: chyby z prohlížeče i ze serveru, seskupené podle
-- otisku (fingerprint) — stejná chyba = jeden řádek s počítadlem.
--
-- Spusť PŘED nasazením kódu, který tabulky používá.
-- Safe to run repeatedly (idempotent) on existing databases.
-- Run with:  mysql -u <user> -p <db> < server/migrations/012_analytics_errors.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS analytics_events (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    env VARCHAR(16) NOT NULL DEFAULT 'production',
    name VARCHAR(48) NOT NULL COMMENT 'pageview, signup, trip_created, …',
    user_id INT UNSIGNED NULL,
    visitor_id CHAR(16) NOT NULL COMMENT 'Denně rotující hash, bez cookies',
    path VARCHAR(255) NULL COMMENT 'Normalizovaná cesta (/dashboard/trip/:id)',
    referrer_host VARCHAR(120) NULL,
    utm_source VARCHAR(80) NULL,
    utm_medium VARCHAR(80) NULL,
    utm_campaign VARCHAR(120) NULL,
    device ENUM('mobile', 'tablet', 'desktop') NULL,
    standalone TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Spuštěno jako PWA z plochy',
    country CHAR(2) NULL,
    props JSON NULL,

    INDEX idx_events_time (env, created_at),
    INDEX idx_events_name (env, name, created_at),
    INDEX idx_events_user (user_id, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_errors (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    fingerprint CHAR(40) NOT NULL,
    env VARCHAR(16) NOT NULL DEFAULT 'production',
    source ENUM('client', 'server') NOT NULL,
    message VARCHAR(500) NOT NULL,
    stack TEXT NULL,
    path VARCHAR(255) NULL,
    method VARCHAR(8) NULL,
    count INT UNSIGNED NOT NULL DEFAULT 1,
    users_affected INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Přibližně: zvýší se, když chybu dostane jiný uživatel než minule',
    last_user_id INT UNSIGNED NULL,
    user_agent VARCHAR(255) NULL,
    first_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,

    UNIQUE KEY uniq_error_fingerprint (fingerprint),
    INDEX idx_errors_last_seen (env, last_seen),
    FOREIGN KEY (last_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
