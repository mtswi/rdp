-- Allow 'viewer' role in users table CHECK constraint (D1 compatible, no explicit BEGIN/COMMIT)
CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  passwordHash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'guru', 'siswa', 'viewer')),
  displayName TEXT NOT NULL,
  teacherId TEXT,
  studentId INTEGER
);
INSERT INTO users_new (id, username, passwordHash, role, displayName, teacherId, studentId)
SELECT id, username, passwordHash, role, displayName, teacherId, studentId FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE INDEX IF NOT EXISTS idx_users_teacher ON users(teacherId);
CREATE INDEX IF NOT EXISTS idx_users_student ON users(studentId);
