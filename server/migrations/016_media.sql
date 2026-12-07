-- ============================================================
-- Migration 016 – Vlastní profilovka a obálka (cover) výletu
--
-- Soubory leží na disku (MEDIA_ROOT, na VPS /var/lib/journeo/media)
-- pod náhodným klíčem; v DB je jen klíč:
--   users.avatar_image   → avatars/<klíč>.webp (512×512)
--   trips.cover_image    → covers/<klíč>-2400.webp a -1200.webp
--   trips.cover_focus_x/y → bod zaostření v procentech (0–100), podle
--                           něj se obálka ořezává na banneru i kartách
-- Kopie výletu sdílí klíč s originálem; soubor se maže, až na něj
-- neodkazuje žádný řádek (lib/media.js).
--
-- users.google_picture: URL fotky z Google účtu (ukládá se při
-- přihlášení přes Google). Slouží jen pro „Použít fotku z Google
-- účtu“ — server si ji stáhne k nám, na Google se nikdy neodkazuje.
-- users.avatar_url od teď drží jen id přednastavené ikonky; staré
-- Google URL se přesunou do google_picture, jiné odkazy se zahodí
-- (nikde se nezobrazovaly).
--
-- Spusť PŘED nasazením kódu (SELECTy na nové sloupce sahají).
-- Safe to run repeatedly (idempotent) on existing databases.
-- Run with:  mysql -u <user> -p <db> < server/migrations/016_media.sql
-- ============================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar_image VARCHAR(40) NULL DEFAULT NULL
    COMMENT 'Klíč nahrané profilovky (avatars/<klíč>.webp)' AFTER avatar_url;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_picture VARCHAR(500) NULL DEFAULT NULL
    COMMENT 'URL fotky z Google účtu, jen pro jednorázový import' AFTER avatar_image;

UPDATE users
SET google_picture = avatar_url
WHERE google_picture IS NULL AND avatar_url LIKE 'https://%googleusercontent.com/%';

UPDATE users
SET avatar_url = NULL
WHERE avatar_url LIKE 'http%';

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS cover_image VARCHAR(40) NULL DEFAULT NULL
    COMMENT 'Klíč obálky (covers/<klíč>-2400.webp, -1200.webp)' AFTER currency;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS cover_focus_x TINYINT UNSIGNED NOT NULL DEFAULT 50
    COMMENT 'Bod zaostření obálky, vodorovně 0–100 %' AFTER cover_image;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS cover_focus_y TINYINT UNSIGNED NOT NULL DEFAULT 50
    COMMENT 'Bod zaostření obálky, svisle 0–100 %' AFTER cover_focus_x;

ALTER TABLE trips
  ADD INDEX IF NOT EXISTS idx_trips_cover (cover_image);

ALTER TABLE users
  ADD INDEX IF NOT EXISTS idx_users_avatar_image (avatar_image);
