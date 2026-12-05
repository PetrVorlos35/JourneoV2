-- ============================================================
-- Migration 015 – Změna e-mailu s ověřením kódem
--
-- Nastavení → Účet → E-mail → Upravit. Kód se posílá na NOVOU adresu
-- a ukládá se do verification_tokens s typem EMAIL_CHANGE:
--   email   = nová (zatím neověřená) adresa
--   user_id = účet, kterému se adresa mění
-- Kódy pro registraci a reset hesla user_id nepotřebují (NULL).
--
-- users.has_password říká, jestli si uživatel heslo sám nastavil.
-- Účty založené přes Google mají jen náhodný hash, takže u nich změna
-- e-mailu heslo nevyžaduje. Stávající účty dostanou 1 (bezpečnější
-- výchozí stav: Google účtům z doby před migrací stačí jednou
-- projít „Zapomenuté heslo“).
--
-- Spusť PŘED nasazením kódu, který typ a sloupce používá
-- (přihlášení přes Google, reset hesla a změna e-mailu na ně sahají).
-- Safe to run repeatedly (idempotent) on existing databases.
-- Run with:  mysql -u <user> -p <db> < server/migrations/015_email_change.sql
-- ============================================================

ALTER TABLE verification_tokens
  MODIFY COLUMN type ENUM('REGISTER', 'RESET', 'EMAIL_CHANGE') NOT NULL;

ALTER TABLE verification_tokens
  ADD COLUMN IF NOT EXISTS user_id INT UNSIGNED NULL DEFAULT NULL
    COMMENT 'Jen EMAIL_CHANGE: účet, kterému se mění e-mail' AFTER id;

ALTER TABLE verification_tokens
  ADD INDEX IF NOT EXISTS idx_tokens_user (user_id, type);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS has_password TINYINT(1) NOT NULL DEFAULT 1
    COMMENT '0 = účet jen přes Google (heslo si nikdy nenastavil)' AFTER password_hash;
