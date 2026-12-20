-- Baseline schema matching current production RDP Cloudflare D1 database
-- Idempotent statements safe for provisioning a fresh database instance

CREATE TABLE IF NOT EXISTS pesantren_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nama TEXT NOT NULL,
  namaArab TEXT NOT NULL,
  nspp TEXT,
  npsn TEXT,
  alamat TEXT,
  kotaArab TEXT,
  tanggalArab TEXT,
  kepala TEXT,
  kepalaArab TEXT,
  tahun TEXT,
  semester TEXT,
  semesterArab TEXT,
  kurikulum TEXT,
  kkmDefault INTEGER DEFAULT 75,
  logoDataUrl TEXT,
  tanggalIso TEXT DEFAULT '2025-12-20',
  watermarkType TEXT DEFAULT 'logo',
  watermarkText TEXT DEFAULT '',
  watermarkDataUrl TEXT,
  watermarkOpacity REAL DEFAULT 0.08,
  watermarkColor TEXT DEFAULT 'color',
  watermarkSize INTEGER DEFAULT 300,
  watermarkFontSize INTEGER DEFAULT 24,
  nomorSkKejuaraan TEXT DEFAULT '001/SK-KEJ/PP-WI/XII/2025',
  predikatConfig TEXT,
  adminWhatsapp TEXT DEFAULT '',
  raporReleased INTEGER NOT NULL DEFAULT 0,
  raporReleaseNote TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY,
  tahun TEXT NOT NULL DEFAULT '2026/2027',
  kode TEXT NOT NULL,
  tingkat TEXT NOT NULL,
  waliId TEXT,
  kurikulum TEXT,
  UNIQUE(tahun, kode)
);

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY,
  kelompok TEXT NOT NULL,
  namaArab TEXT NOT NULL,
  namaId TEXT NOT NULL,
  jam INTEGER NOT NULL DEFAULT 2,
  kkm INTEGER NOT NULL DEFAULT 75,
  kkmOverride INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  sortOrder INTEGER
);

CREATE TABLE IF NOT EXISTS teachers (
  id TEXT PRIMARY KEY,
  nama TEXT NOT NULL,
  namaArab TEXT NOT NULL,
  initials TEXT,
  role TEXT,
  nuptk TEXT,
  nip TEXT,
  ttl TEXT,
  pendidikan TEXT,
  waliKelas TEXT,
  jumlahSiswa INTEGER DEFAULT 0,
  ekskul TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY,
  tahun TEXT NOT NULL DEFAULT '2026/2027',
  teacherId TEXT NOT NULL,
  kelas TEXT NOT NULL,
  kode TEXT NOT NULL,
  mapel TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS assignment_periods (
  assignmentId INTEGER NOT NULL,
  tahun TEXT NOT NULL,
  semester TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (assignmentId, tahun, semester)
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL,
  nis TEXT,
  nisn TEXT,
  nik TEXT,
  tempatLahir TEXT,
  tglLahir TEXT,
  kelas TEXT NOT NULL,
  jk TEXT,
  alamat TEXT,
  telp TEXT,
  ayah TEXT,
  ibu TEXT,
  wali TEXT,
  sakit INTEGER DEFAULT 0,
  izin INTEGER DEFAULT 0,
  alpa INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS student_enrollments (
  studentId INTEGER NOT NULL,
  tahun TEXT NOT NULL,
  semester TEXT NOT NULL DEFAULT 'Ganjil',
  kelas TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aktif',
  mutasiCatatan TEXT DEFAULT '',
  mutasiTanggal TEXT DEFAULT '',
  sakit INTEGER DEFAULT 0,
  izin INTEGER DEFAULT 0,
  alpa INTEGER DEFAULT 0,
  PRIMARY KEY (studentId, tahun, semester)
);

CREATE TABLE IF NOT EXISTS student_attendance (
  studentId INTEGER NOT NULL,
  tahun TEXT NOT NULL,
  semester TEXT NOT NULL,
  sakit INTEGER DEFAULT 0,
  izin INTEGER DEFAULT 0,
  alpa INTEGER DEFAULT 0,
  PRIMARY KEY (studentId, tahun, semester)
);

CREATE TABLE IF NOT EXISTS scores (
  studentId INTEGER NOT NULL,
  subjectId INTEGER NOT NULL,
  tahun TEXT NOT NULL DEFAULT '2026/2027',
  semester TEXT NOT NULL DEFAULT 'Ganjil',
  score REAL NOT NULL DEFAULT 80,
  PRIMARY KEY (studentId, subjectId, tahun, semester)
);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user TEXT NOT NULL,
  level TEXT NOT NULL,
  activity TEXT NOT NULL,
  time TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  passwordHash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'guru', 'siswa', 'viewer')),
  displayName TEXT NOT NULL,
  teacherId TEXT,
  studentId INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  userId INTEGER NOT NULL,
  createdAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_classes_tahun ON classes(tahun);
CREATE UNIQUE INDEX IF NOT EXISTS idx_assignments_unique ON assignments(tahun, teacherId, kode, mapel);
CREATE INDEX IF NOT EXISTS idx_assignments_tahun_kode ON assignments(tahun, kode);
CREATE INDEX IF NOT EXISTS idx_assignment_periods_period ON assignment_periods(tahun, semester);
CREATE INDEX IF NOT EXISTS idx_enrollments_tahun_kelas ON student_enrollments(tahun, kelas);
CREATE INDEX IF NOT EXISTS idx_enrollments_period_kelas ON student_enrollments(tahun, semester, kelas, status);
CREATE INDEX IF NOT EXISTS idx_attendance_period ON student_attendance(tahun, semester);
CREATE INDEX IF NOT EXISTS idx_scores_period ON scores(tahun, semester);
CREATE INDEX IF NOT EXISTS idx_scores_student_period ON scores(studentId, tahun, semester);
CREATE INDEX IF NOT EXISTS idx_scores_subject ON scores(subjectId);
CREATE INDEX IF NOT EXISTS idx_students_nisn ON students(nisn);
CREATE INDEX IF NOT EXISTS idx_teachers_nuptk ON teachers(nuptk);
CREATE INDEX IF NOT EXISTS idx_users_teacher ON users(teacherId);
CREATE INDEX IF NOT EXISTS idx_users_student ON users(studentId);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(userId);
CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(createdAt);
