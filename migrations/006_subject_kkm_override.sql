-- Migration 006: KKM manual opsional per mata pelajaran (NULL = mengikuti KKM Default Lembaga)
ALTER TABLE subjects ADD COLUMN kkmOverride INTEGER;
