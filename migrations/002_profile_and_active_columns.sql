-- Incremental schema additions after 001_student_semester_enrollments.sql
-- (Already applied on production D1 `rdp-db` and auto-migrated in `db.js`)

ALTER TABLE pesantren_profile ADD COLUMN predikatConfig TEXT;
ALTER TABLE pesantren_profile ADD COLUMN adminWhatsapp TEXT DEFAULT '';
ALTER TABLE teachers ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE subjects ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
