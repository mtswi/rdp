-- Add custom sortOrder column to subjects and backfill from existing id order (D1 compatible)
ALTER TABLE subjects ADD COLUMN sortOrder INTEGER;
UPDATE subjects SET sortOrder = id WHERE sortOrder IS NULL;
