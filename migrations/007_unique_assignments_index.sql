-- Deduplicate assignments before enforcing UNIQUE index on (tahun, teacherId, kode, mapel)
DELETE FROM assignment_periods
WHERE assignmentId IN (
  SELECT a.id FROM assignments a
  WHERE EXISTS (
    SELECT 1 FROM assignments keep_a
    WHERE keep_a.tahun = a.tahun
      AND keep_a.teacherId = a.teacherId
      AND keep_a.kode = a.kode
      AND keep_a.mapel = a.mapel
      AND keep_a.id < a.id
  )
);

DELETE FROM assignments
WHERE id IN (
  SELECT a.id FROM assignments a
  WHERE EXISTS (
    SELECT 1 FROM assignments keep_a
    WHERE keep_a.tahun = a.tahun
      AND keep_a.teacherId = a.teacherId
      AND keep_a.kode = a.kode
      AND keep_a.mapel = a.mapel
      AND keep_a.id < a.id
  )
);

DROP INDEX IF EXISTS idx_assignments_tahun_teacher;
DROP INDEX IF EXISTS idx_assignments_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_assignments_unique ON assignments(tahun, teacherId, kode, mapel);
CREATE INDEX IF NOT EXISTS idx_assignments_tahun_kode ON assignments(tahun, kode);
CREATE INDEX IF NOT EXISTS idx_scores_subject ON scores(subjectId);
