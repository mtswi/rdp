-- Migration 005: Kontrol rilis akses rapor santri (default tertutup / 0)
ALTER TABLE pesantren_profile ADD COLUMN raporReleased INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pesantren_profile ADD COLUMN raporReleaseNote TEXT DEFAULT '';
