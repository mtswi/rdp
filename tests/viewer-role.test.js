'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : null;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function extractCookie(setCookieHeader) {
  if (!setCookieHeader) return '';
  return String(setCookieHeader).split(';')[0].trim();
}

async function waitForServer(baseUrl, child) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited prematurely with code ${child.exitCode}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Timed out waiting for test server');
}

function removeDbFiles(dbPath) {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      if (fs.existsSync(dbPath + suffix)) fs.unlinkSync(dbPath + suffix);
    } catch (_) {}
  }
}

test('db.js auto-migrates legacy users CHECK constraint to allow viewer without losing existing users', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-mig-'));
  const dbPath = path.join(tmpDir, 'legacy.db');
  try {
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        passwordHash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'guru', 'siswa')),
        displayName TEXT NOT NULL,
        teacherId TEXT,
        studentId INTEGER
      );
      INSERT INTO users (username, passwordHash, role, displayName)
      VALUES ('legacyadmin', 'salt:hash', 'admin', 'Legacy Admin');
    `);
    legacy.close();

    execFileSync(
      process.execPath,
      [
        '-e',
        `const { db } = require('./db');
         const ddl = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
         const row = db.prepare("SELECT username, role, displayName FROM users WHERE username='legacyadmin'").get();
         if (!ddl || !ddl.sql.includes("'viewer'")) process.exit(2);
         if (!row || row.role !== 'admin') process.exit(3);
         db.prepare("INSERT INTO users (username, passwordHash, role, displayName) VALUES ('vtest', 's:h', 'viewer', 'Viewer Test')").run();
         const v = db.prepare("SELECT role FROM users WHERE username='vtest'").get();
         if (!v || v.role !== 'viewer') process.exit(4);`
      ],
      {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, DB_PATH: dbPath },
        stdio: 'inherit'
      }
    );
  } finally {
    removeDbFiles(dbPath);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('viewer role has full read-only admin visibility and cannot mutate database or download backups', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-viewer-'));
  const dbPath = path.join(tmpDir, 'viewer.db');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DB_PATH: dbPath },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await new Promise((resolve) => {
        child.once('exit', resolve);
        setTimeout(resolve, 3000);
      });
    }
    removeDbFiles(dbPath);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  });

  await waitForServer(baseUrl, child);

  const api = async (method, route, body, cookie) => {
    const headers = { Origin: baseUrl };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    return { status: res.status, headers: res.headers, json, text };
  };

  // 1. Login as default admin, seed sensitive PII data, and verify admin can read /api/users
  const adminLogin = await api('POST', '/api/login', { username: 'admin', password: 'admin123' });
  assert.equal(adminLogin.status, 200);
  const adminCookie = extractCookie(adminLogin.headers.get('set-cookie'));
  assert.ok(adminCookie.startsWith('rdp_session='));

  const setWa = await api('PUT', '/api/pesantren', { adminWhatsapp: '081234567890' }, adminCookie);
  assert.equal(setWa.status, 200);

  const addTeacher = await api(
    'POST',
    '/api/teachers',
    {
      nama: 'Ust. Rahasia PII',
      namaArab: 'أحمد',
      nuptk: '9538761234567890',
      nip: '198001012010011001',
      ttl: 'Banyumas, 01-01-1980',
      pendidikan: 'S1',
      password: 'Password123'
    },
    adminCookie
  );
  assert.equal(addTeacher.status, 201);

  const baseForClass = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(baseForClass.status, 200);
  const sampleKelas = baseForClass.json.classes[0].kode;
  const activeTahun = baseForClass.json.pesantren.tahun;
  const activeSemester = baseForClass.json.pesantren.semester;

  const addStudent = await api(
    'POST',
    '/api/students',
    {
      tahun: activeTahun,
      semester: activeSemester,
      students: [{
        nama: 'Santri Uji PII',
        kelas: sampleKelas,
        nis: '778899',
        nisn: '0138811379',
        nik: '3302011234560001',
        tempatLahir: 'Banyumas',
        tglLahir: '15-07-2013',
        jk: 'Laki-laki',
        alamat: 'Jl. Rahasia No. 42 RT 01 RW 02',
        telp: '081298765432',
        ayah: 'Budi Santoso',
        ibu: 'Siti Aminah',
        wali: 'Budi Santoso'
      }]
    },
    adminCookie
  );
  assert.equal(addStudent.status, 201);

  const addMutasi = await api(
    'POST',
    '/api/students',
    {
      tahun: activeTahun,
      semester: activeSemester,
      students: [{
        nama: 'Santri Mutasi PII',
        kelas: sampleKelas,
        nis: '554433',
        nisn: '0199887766',
        jk: 'Perempuan'
      }]
    },
    adminCookie
  );
  assert.equal(addMutasi.status, 201);
  const mutasiId = addMutasi.json.id;
  const markMutasi = await api(
    'PUT',
    `/api/students/${mutasiId}/status`,
    {
      tahun: activeTahun,
      semester: activeSemester,
      status: 'mutasi_keluar',
      mutasiCatatan: 'Pindah ikut orang tua rahasia',
      mutasiTanggal: '2026-10-15'
    },
    adminCookie
  );
  assert.equal(markMutasi.status, 200);

  const adminUsersList = await api('GET', '/api/users', undefined, adminCookie);
  assert.equal(adminUsersList.status, 200);
  assert.ok(adminUsersList.json.users.some((u) => u.username === 'demo' && u.role === 'viewer'));

  const createViewer = await api(
    'POST',
    '/api/users',
    {
      username: 'buyer_demo',
      password: 'viewer123',
      role: 'viewer',
      displayName: 'Calon Pembeli Demo'
    },
    adminCookie
  );
  assert.equal(createViewer.status, 201);
  assert.equal(createViewer.json.ok, true);

  const baselineStateRes = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(baselineStateRes.status, 200);
  const baselineActivityCount = baselineStateRes.json.activities.length;
  const baselineNama = baselineStateRes.json.pesantren.nama;
  const baselineClassCount = baselineStateRes.json.classes.length;
  const baselineTeacherCount = baselineStateRes.json.teachers.length;
  const baselineSubjectCount = baselineStateRes.json.subjects.length;
  const baselineStudentCount = baselineStateRes.json.students.length;

  await api('POST', '/api/logout', undefined, adminCookie);

  // 2. Verify seeded public demo account ('demo' / 'demo123') works with viewer role
  const demoLogin = await api('POST', '/api/login', { username: 'demo', password: 'demo123' });
  assert.equal(demoLogin.status, 200);
  assert.equal(demoLogin.json.user.role, 'viewer');
  assert.equal(demoLogin.json.mustChangePassword, false);
  const demoCookie = extractCookie(demoLogin.headers.get('set-cookie'));
  assert.ok(demoCookie.startsWith('rdp_session='));
  await api('POST', '/api/logout', undefined, demoCookie);

  // 3. Login as viewer
  const viewerLogin = await api('POST', '/api/login', { username: 'buyer_demo', password: 'viewer123' });
  assert.equal(viewerLogin.status, 200);
  assert.equal(viewerLogin.json.user.role, 'viewer');
  assert.equal(viewerLogin.json.mustChangePassword, false);
  const viewerCookie = extractCookie(viewerLogin.headers.get('set-cookie'));
  assert.ok(viewerCookie.startsWith('rdp_session='));

  // 4. Read endpoints return masked PII & hide admin WA and user list
  const boot = await api('GET', '/api/bootstrap', undefined, viewerCookie);
  assert.equal(boot.status, 200);
  assert.equal(boot.json.authenticated, true);
  assert.equal(boot.json.user.role, 'viewer');
  assert.equal(boot.json.state.classes.length, baselineClassCount);
  assert.equal(boot.json.state.teachers.length, baselineTeacherCount);
  assert.equal(boot.json.state.subjects.length, baselineSubjectCount);
  assert.equal(boot.json.state.students.length, baselineStudentCount);
  // Viewer login must NOT pollute activities table
  assert.equal(boot.json.state.activities.length, baselineActivityCount);

  const fullState = await api('GET', '/api/state', undefined, viewerCookie);
  assert.equal(fullState.status, 200);
  assert.equal(fullState.json.pesantren.nama, baselineNama);
  assert.equal(fullState.json.pesantren.adminWhatsapp, '');
  assert.equal(fullState.json.pesantren.adminWhatsappMasked, true);
  assert.equal(boot.json.state.pesantren.adminWhatsapp, '');
  assert.equal(boot.json.state.pesantren.adminWhatsappMasked, true);

  const piiTeacher = fullState.json.teachers.find((tr) => tr.nama === 'Ust. Rahasia PII');
  assert.ok(piiTeacher);
  assert.ok(!String(piiTeacher.nuptk || '').includes('9538761234567890'));
  assert.ok(!String(piiTeacher.nip || '').includes('198001012010011001'));
  assert.equal(piiTeacher.ttl, 'Disamarkan, ••-••-••••');

  const piiStudent = fullState.json.students.find((s) => s.nama === 'Santri Uji PII');
  assert.ok(piiStudent);
  assert.ok(!String(piiStudent.nis || '').includes('778899'));
  assert.ok(!String(piiStudent.nisn || '').includes('0138811379'));
  assert.ok(!String(piiStudent.nik || '').includes('3302011234560001'));
  assert.ok(!String(piiStudent.alamat || '').includes('Rahasia'));
  assert.ok(!String(piiStudent.telp || '').includes('081298765432'));
  assert.ok(!String(piiStudent.ayah || '').includes('Budi'));
  assert.ok(!String(piiStudent.ibu || '').includes('Siti'));
  assert.ok(!String(piiStudent.wali || '').includes('Santoso'));
  assert.equal(piiStudent.tglLahir, '••-••-••••');

  const piiMutasi = fullState.json.mutatedStudents.find((s) => s.nama === 'Santri Mutasi PII');
  assert.ok(piiMutasi);
  assert.ok(!String(piiMutasi.nisn || '').includes('0199887766'));
  assert.equal(piiMutasi.mutasiCatatan, 'Catatan disamarkan (Mode Demo)');
  assert.equal(piiMutasi.mutasiTanggal, '••••-••-••');

  // Ensure activities never expose raw admin display names or raw student NISNs
  const rawAdminAct = fullState.json.activities.find((a) => a.level === 'Admin');
  if (rawAdminAct) {
    assert.equal(rawAdminAct.user, 'Admin / Operator');
  }
  assert.ok(!fullState.text.includes('3302011234560001'));
  assert.ok(!fullState.text.includes('0138811379'));
  assert.ok(!fullState.text.includes('081298765432'));
  assert.ok(!fullState.text.includes('6281234567890'));
  assert.ok(!fullState.text.includes('9538761234567890'));

  // /api/users MUST be forbidden for public Demo/Viewer (403)
  const usersList = await api('GET', '/api/users', undefined, viewerCookie);
  assert.equal(usersList.status, 403);

  // 5. Backup DB and password changes are strictly forbidden (403)
  const backupRes = await api('GET', '/api/backup/db', undefined, viewerCookie);
  assert.equal(backupRes.status, 403);

  const pwRes = await api('PUT', '/api/me/password', { oldPassword: 'viewer123', newPassword: 'newpass123' }, viewerCookie);
  assert.equal(pwRes.status, 403);

  // 5. All write/mutating endpoints return 403 and make zero DB changes
  const writeAttempts = [
    ['PUT', '/api/pesantren', { nama: 'Hacked Name' }],
    ['POST', '/api/classes', { kode: 'X.Z', tingkat: '9' }],
    ['POST', '/api/teachers', { nama: 'Guru Baru', nuptk: '9988776655', password: 'Password123' }],
    ['POST', '/api/subjects', { kelompok: 'umum', namaArab: 'اختبار', namaId: 'Uji Coba', jam: 2 }],
    ['POST', '/api/students', { nama: 'Santri Palsu', kelas: 'VII.A', nisn: '9999888877' }],
    ['POST', '/api/users', { username: 'rogue', password: 'password123', role: 'admin', displayName: 'Rogue' }],
    ['PUT', '/api/scores', { tahun: '2026/2027', semester: 'Ganjil', scores: [{ studentId: 1, subjectId: 1, score: 100 }] }],
    ['POST', '/api/activities', { activity: 'Viewer spoof' }],
    ['DELETE', '/api/users/1', undefined]
  ];

  for (const [m, p, payload] of writeAttempts) {
    const res = await api(m, p, payload, viewerCookie);
    assert.equal(res.status, 403, `Expected 403 for ${m} ${p}, got ${res.status}`);
  }

  // Confirm DB remained completely unchanged
  const afterState = await api('GET', '/api/state', undefined, viewerCookie);
  assert.equal(afterState.status, 200);
  assert.equal(afterState.json.pesantren.nama, baselineNama);
  assert.equal(afterState.json.classes.length, baselineClassCount);
  assert.equal(afterState.json.teachers.length, baselineTeacherCount);
  assert.equal(afterState.json.subjects.length, baselineSubjectCount);
  assert.equal(afterState.json.students.length, baselineStudentCount);
  assert.equal(afterState.json.activities.length, baselineActivityCount);

  // 6. Logout succeeds and clears session
  const logoutRes = await api('POST', '/api/logout', undefined, viewerCookie);
  assert.equal(logoutRes.status, 200);
  const meAfterLogout = await api('GET', '/api/me', undefined, viewerCookie);
  assert.equal(meAfterLogout.status, 200);
  assert.equal(meAfterLogout.json.authenticated, false);
});
