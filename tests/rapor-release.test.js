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

test('db.js auto-migrates legacy pesantren_profile with raporReleased defaulted to 0 (locked)', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-rel-mig-'));
  const dbPath = path.join(tmpDir, 'legacy.db');
  try {
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE pesantren_profile (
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
        logoDataUrl TEXT
      );
      INSERT INTO pesantren_profile (id, nama, namaArab, tahun, semester)
      VALUES (1, 'Pesantren Test', 'المعهد', '2026/2027', 'Ganjil');
    `);
    legacy.close();

    execFileSync(
      process.execPath,
      [
        '-e',
        `const { db, getFullState } = require('./db');
         const cols = db.prepare("PRAGMA table_info(pesantren_profile)").all().map(c => c.name);
         if (!cols.includes('raporReleased') || !cols.includes('raporReleaseNote')) process.exit(2);
         const row = db.prepare("SELECT raporReleased, raporReleaseNote FROM pesantren_profile WHERE id = 1").get();
         if (!row || Number(row.raporReleased) !== 0) process.exit(3);
         const full = getFullState();
         if (full.pesantren.raporReleased !== false || full.pesantren.raporReleaseNote !== '') process.exit(4);`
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

test('admin release control strictly locks, validates, opens, and re-locks student report access', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-rel-http-'));
  const dbPath = path.join(tmpDir, 'release.db');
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

  // 1. Admin logs in, inspects default state (locked), ensures student has a score & creates student + viewer users
  const adminLogin = await api('POST', '/api/login', { username: 'admin', password: 'admin123' });
  assert.equal(adminLogin.status, 200);
  const adminCookie = extractCookie(adminLogin.headers.get('set-cookie'));

  const adminState = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(adminState.status, 200);
  assert.equal(adminState.json.pesantren.raporReleased, false);
  assert.equal(adminState.json.pesantren.raporReleaseNote, '');
  assert.ok(adminState.json.students.length > 0);
  assert.ok(adminState.json.subjects.length > 0);

  const targetStudent = adminState.json.students[0];
  const targetSubject = adminState.json.subjects[0];

  const putScore = await api(
    'PUT',
    '/api/scores',
    { scores: [{ studentId: targetStudent.id, subjectId: targetSubject.id, score: 88 }] },
    adminCookie
  );
  assert.equal(putScore.status, 200);

  const createStudentUser = await api(
    'POST',
    '/api/users',
    {
      username: 'santri_uji',
      password: 'password123',
      role: 'siswa',
      displayName: targetStudent.nama,
      studentId: targetStudent.id
    },
    adminCookie
  );
  assert.equal(createStudentUser.status, 201);

  const createViewerUser = await api(
    'POST',
    '/api/users',
    {
      username: 'viewer_uji',
      password: 'password123',
      role: 'viewer',
      displayName: 'Viewer Uji'
    },
    adminCookie
  );
  assert.equal(createViewerUser.status, 201);

  // 2. Student logs in while locked -> zero scores/subjects/ranks, biodata preserved
  const studentLogin = await api('POST', '/api/login', { username: 'santri_uji', password: 'password123' });
  assert.equal(studentLogin.status, 200);
  const studentCookie = extractCookie(studentLogin.headers.get('set-cookie'));

  const lockedState = await api('GET', '/api/state', undefined, studentCookie);
  assert.equal(lockedState.status, 200);
  assert.equal(lockedState.json.pesantren.raporReleased, false);
  assert.deepEqual(lockedState.json.subjects, []);
  assert.equal(lockedState.json.students.length, 1);
  const lockedMe = lockedState.json.students[0];
  assert.equal(lockedMe.id, targetStudent.id);
  assert.equal(lockedMe.nama, targetStudent.nama);
  assert.equal(lockedMe.nisn, targetStudent.nisn);
  assert.equal(lockedMe.kelas, targetStudent.kelas);
  assert.equal(lockedMe.raporLocked, true);
  assert.deepEqual(lockedMe.scores, {});
  assert.equal(lockedMe.sakit, 0);
  assert.equal(lockedMe.izin, 0);
  assert.equal(lockedMe.alpa, 0);
  assert.equal(lockedMe.rankOverride, undefined);
  assert.equal(lockedMe.classScoredOverride, undefined);

  // Student and viewer cannot modify release status
  const studentMutate = await api('PUT', '/api/pesantren', { raporReleased: true }, studentCookie);
  assert.equal(studentMutate.status, 403);

  const viewerLogin = await api('POST', '/api/login', { username: 'viewer_uji', password: 'password123' });
  assert.equal(viewerLogin.status, 200);
  const viewerCookie = extractCookie(viewerLogin.headers.get('set-cookie'));
  const viewerMutate = await api('PUT', '/api/pesantren', { raporReleased: true }, viewerCookie);
  assert.equal(viewerMutate.status, 403);

  // 3. Admin validation checks
  const badBool = await api('PUT', '/api/pesantren', { raporReleased: 'yes' }, adminCookie);
  assert.equal(badBool.status, 400);

  const longNote = await api('PUT', '/api/pesantren', { raporReleaseNote: 'x'.repeat(301) }, adminCookie);
  assert.equal(longNote.status, 400);

  // Admin opens report release with announcement note
  const noteText = 'Rapor resmi Semester Ganjil telah dibuka.';
  const openRes = await api(
    'PUT',
    '/api/pesantren',
    { raporReleased: true, raporReleaseNote: noteText },
    adminCookie
  );
  assert.equal(openRes.status, 200);
  assert.equal(openRes.json.ok, true);

  // 4. Student now sees scores, subjects, ranks, and announcement note
  const unlockedState = await api('GET', '/api/state', undefined, studentCookie);
  assert.equal(unlockedState.status, 200);
  assert.equal(unlockedState.json.pesantren.raporReleased, true);
  assert.equal(unlockedState.json.pesantren.raporReleaseNote, noteText);
  assert.ok(unlockedState.json.subjects.length > 0);
  const unlockedMe = unlockedState.json.students[0];
  assert.equal(unlockedMe.raporLocked, undefined);
  assert.equal(unlockedMe.scores[targetSubject.id], 88);
  assert.ok(unlockedMe.rankOverride && Number.isFinite(unlockedMe.rankOverride.rank));
  assert.ok(unlockedMe.classScoredOverride);

  // Admin still had full access even when closed; also check activity logs
  const midAdminState = await api('GET', '/api/state', undefined, adminCookie);
  assert.ok(midAdminState.json.activities.some(a => a.activity === 'Membuka akses rapor santri (Rilis Resmi)'));

  // 5. Admin closes report release again -> student immediately re-locked
  const closeRes = await api('PUT', '/api/pesantren', { raporReleased: false }, adminCookie);
  assert.equal(closeRes.status, 200);

  const relockedState = await api('GET', '/api/state', undefined, studentCookie);
  assert.equal(relockedState.status, 200);
  assert.equal(relockedState.json.pesantren.raporReleased, false);
  assert.deepEqual(relockedState.json.subjects, []);
  assert.equal(relockedState.json.students[0].raporLocked, true);
  assert.deepEqual(relockedState.json.students[0].scores, {});
  assert.equal(relockedState.json.students[0].rankOverride, undefined);

  const finalAdminState = await api('GET', '/api/state', undefined, adminCookie);
  assert.ok(finalAdminState.json.activities.some(a => a.activity === 'Menutup akses rapor santri (Belum Dirilis)'));
});
