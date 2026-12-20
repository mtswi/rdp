'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

function makeTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-opt-test-'));
  return { dir, dbPath: path.join(dir, 'test.db') };
}

function legacyScryptHash(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function startServer(dbPath, port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, DB_PATH: dbPath, PORT: String(port), HOST: '127.0.0.1' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Server start timeout. stderr: ${stderr}`));
    }, 8000);
    child.stdout.on('data', (d) => {
      const txt = d.toString();
      if (txt.includes('http://') || txt.includes(String(port))) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early (${code}). stderr: ${stderr}`));
    });
  });
}

function extractCookie(setCookieHeader) {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

test('PBKDF2 hashing, legacy scrypt auto-upgrade on login, role-scoped state, activities guard, and Genap carryover guard', async () => {
  const { dir, dbPath } = makeTempDbPath();
  const port = 3488;
  const baseUrl = `http://127.0.0.1:${port}`;
  let child = null;

  try {
    child = await startServer(dbPath, port);

    const api = async (method, urlPath, body, cookie) => {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers['Cookie'] = cookie;
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (_) {}
      return { status: res.status, headers: res.headers, text, json };
    };

    // 1. /vendor/tailwindcss.min.js served from public/vendor/
    const twRes = await fetch(`${baseUrl}/vendor/tailwindcss.min.js`);
    assert.equal(twRes.status, 200);
    const twText = await twRes.text();
    assert.ok(twText.length > 100000);

    // 2. Public branding includes mediaStamp and hasWatermark
    const brandRes = await api('GET', '/api/public/branding');
    assert.equal(brandRes.status, 200);
    assert.equal(typeof brandRes.json.mediaStamp, 'string');
    assert.equal(typeof brandRes.json.hasWatermark, 'boolean');

    // 3. Admin login with default 'admin123' warns mustChangePassword: true
    //    AND auto-upgrades legacy scrypt hash (if seeded with scrypt) to pbkdf2$sha256$
    const { DatabaseSync } = require('node:sqlite');
    const inspectDb = new DatabaseSync(dbPath);
    inspectDb.prepare('UPDATE users SET passwordHash = ? WHERE username = ?')
      .run(legacyScryptHash('admin123'), 'admin');
    inspectDb.close();

    const adminLogin = await api('POST', '/api/login', { username: 'admin', password: 'admin123' });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.json.mustChangePassword, true);
    const adminCookie = extractCookie(adminLogin.headers.get('set-cookie'));

    const afterUpgradeDb = new DatabaseSync(dbPath);
    const upgradedAdminRow = afterUpgradeDb.prepare('SELECT passwordHash FROM users WHERE username = ?').get('admin');
    assert.ok(upgradedAdminRow.passwordHash.startsWith('pbkdf2$sha256$50000$'), 'Expected auto-upgrade to PBKDF2');

    // 4. Subsequent PUT /api/me/password works cleanly with PBKDF2
    const pwChange = await api('PUT', '/api/me/password', { oldPassword: 'admin123', newPassword: 'StrongPassword99!' }, adminCookie);
    assert.equal(pwChange.status, 200);
    const newAdminCookie = extractCookie(pwChange.headers.get('set-cookie'));

    // 5. GET /api/bootstrap?omitMedia=1 returns mediaOmitted: true and mediaStamp
    const bootOmit = await api('GET', '/api/bootstrap?omitMedia=1', undefined, newAdminCookie);
    assert.equal(bootOmit.status, 200);
    assert.equal(bootOmit.json.state.pesantren.mediaOmitted, true);
    assert.equal(typeof bootOmit.json.state.pesantren.mediaStamp, 'string');

    // 6. Verify admin state, create guru & siswa for role-scoped checks
    const adminState = bootOmit.json.state;
    assert.ok(adminState.classes.length > 0 && adminState.students.length > 0 && adminState.teachers.length > 0);
    const targetClass = adminState.classes[0];
    const targetStudent = adminState.students.find(s => s.kelas === targetClass.kode) || adminState.students[0];
    const targetTeacher = adminState.teachers[0];

    const uGuru = await api('POST', '/api/users', {
      username: 'guru_opt_test',
      password: 'PasswordGuru1!',
      role: 'guru',
      displayName: 'Guru Test',
      teacherId: targetTeacher.id
    }, newAdminCookie);
    assert.equal(uGuru.status, 201);

    const uSiswa = await api('POST', '/api/users', {
      username: 'siswa_opt_test',
      password: 'PasswordSiswa1!',
      role: 'siswa',
      displayName: targetStudent.nama,
      studentId: targetStudent.id
    }, newAdminCookie);
    assert.equal(uSiswa.status, 201);

    // 7. Guru cannot POST /api/activities (403); Admin can (201)
    const guruLogin = await api('POST', '/api/login', { username: 'guru_opt_test', password: 'PasswordGuru1!' });
    assert.equal(guruLogin.status, 200);
    const guruCookie = extractCookie(guruLogin.headers.get('set-cookie'));

    const guruAct = await api('POST', '/api/activities', { activity: 'Spoof attempt' }, guruCookie);
    assert.equal(guruAct.status, 403);
    const adminAct = await api('POST', '/api/activities', { activity: 'Valid admin log' }, newAdminCookie);
    assert.equal(adminAct.status, 201);

    // Guru state has zero activities
    const guruState = await api('GET', '/api/state', undefined, guruCookie);
    assert.equal(guruState.status, 200);
    assert.deepEqual(guruState.json.activities, []);

    // 8. Siswa locked state does NOT force mediaOmitted=true when omitMedia=false and has no phantom namaArab
    const siswaLogin = await api('POST', '/api/login', { username: 'siswa_opt_test', password: 'PasswordSiswa1!' });
    assert.equal(siswaLogin.status, 200);
    const siswaCookie = extractCookie(siswaLogin.headers.get('set-cookie'));

    const lockedState = await api('GET', '/api/state', undefined, siswaCookie);
    assert.equal(lockedState.status, 200);
    assert.equal(lockedState.json.pesantren.mediaOmitted, false);
    assert.equal(lockedState.json.students.length, 1);
    assert.equal('namaArab' in lockedState.json.students[0], false);
    assert.equal(lockedState.json.students[0].raporLocked, true);

    // Open rapor release -> siswa sees own unlocked record + rankOverride + classScoredOverride
    const relOpen = await api('PUT', '/api/pesantren', { raporReleased: true }, newAdminCookie);
    assert.equal(relOpen.status, 200);
    const unlockedState = await api('GET', '/api/state', undefined, siswaCookie);
    assert.equal(unlockedState.status, 200);
    assert.equal(unlockedState.json.students.length, 1);
    assert.ok(unlockedState.json.students[0].rankOverride);
    assert.ok(unlockedState.json.students[0].classScoredOverride);

    // 9. Bulk POST /api/students validates unknown class codes
    const badBulk = await api('POST', '/api/students', {
      students: [{ nama: 'Ghost Student', kelas: 'NONEXISTENT.99' }]
    }, newAdminCookie);
    assert.equal(badBulk.status, 400);

    // 10. Conditional Genap carryover: switch to Genap (carries over), delete one class in Genap,
    //     edit raporReleaseNote -> deleted class MUST NOT be resurrected!
    const switchGenap = await api('PUT', '/api/pesantren', { semester: 'Genap' }, newAdminCookie);
    assert.equal(switchGenap.status, 200);
    assert.ok(switchGenap.json.carriedOver > 0);

    const activeTahun = adminState.pesantren.tahun;
    const delRes = await api('DELETE', `/api/students?kelas=${encodeURIComponent(targetClass.kode)}&semester=Genap`, undefined, newAdminCookie);
    assert.equal(delRes.status, 200);
    const countBefore = afterUpgradeDb.prepare('SELECT COUNT(*) AS cnt FROM student_enrollments WHERE tahun = ? AND semester = ? AND kelas = ?')
      .get(activeTahun, 'Genap', targetClass.kode).cnt;
    assert.equal(countBefore, 0);

    const noteEdit = await api('PUT', '/api/pesantren', { raporReleaseNote: 'Pengumuman semester genap' }, newAdminCookie);
    assert.equal(noteEdit.status, 200);
    assert.equal(noteEdit.json.carriedOver, 0);
    const countAfter = afterUpgradeDb.prepare('SELECT COUNT(*) AS cnt FROM student_enrollments WHERE tahun = ? AND semester = ? AND kelas = ?')
      .get(activeTahun, 'Genap', targetClass.kode).cnt;
    assert.equal(countAfter, 0);

    afterUpgradeDb.close();
  } finally {
    if (child) {
      child.kill();
      await new Promise((r) => child.once('exit', r));
    }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
});
