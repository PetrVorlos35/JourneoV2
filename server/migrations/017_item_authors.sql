-- ============================================================
-- Migration 017 – Autoři položek balicího seznamu a odkazů
--
-- Ve sdíleném výletu je vidět, kdo co přidal. Balení i odkazy se
-- ukládají přepsáním celého seznamu (DELETE + INSERT), proto klient
-- posílá createdBy zpátky a server ho přijme jen od autorů, kteří už
-- ve výletu něco mají (jinak zapíše toho, kdo ukládá).
-- NULL = starší položka, autor neznámý.
--
-- Spusť PŘED nasazením kódu (SELECTy na nové sloupce sahají).
-- Safe to run repeatedly (idempotent) on existing databases.
-- Run with:  mysql -u <user> -p <db> < server/migrations/017_item_authors.sql
-- ============================================================

ALTER TABLE trip_packing_items
  ADD COLUMN IF NOT EXISTS created_by INT UNSIGNED NULL DEFAULT NULL
    COMMENT 'Kdo položku přidal (NULL = neznámý)' AFTER checked;

ALTER TABLE trip_documents
  ADD COLUMN IF NOT EXISTS created_by INT UNSIGNED NULL DEFAULT NULL
    COMMENT 'Kdo odkaz/poznámku přidal (NULL = neznámý)' AFTER content;

-- FK zvlášť, ať jde migrace pustit znovu (MariaDB: ADD FOREIGN KEY IF NOT EXISTS).
ALTER TABLE trip_packing_items
  ADD FOREIGN KEY IF NOT EXISTS fk_packing_created_by (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE trip_documents
  ADD FOREIGN KEY IF NOT EXISTS fk_documents_created_by (created_by) REFERENCES users(id) ON DELETE SET NULL;
