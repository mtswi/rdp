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

test('db.js auto-migrates legacy subjects table with kkmOverride defaulting to NULL', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-kkm-mig-'));
  const dbPath = path.join(tmpDir, 'legacy.db');
  try {
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE pesantren_profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        nama TEXT NOT NULL,
        namaArab TEXT NOT NULL,
        tahun TEXT,
        semester TEXT
      );
      INSERT INTO pesantren_profile (id, nama, namaArab, tahun, semester)
      VALUES (1, 'Pesantren Test', 'معهد', '2026/2027', 'Ganjil');
      CREATE TABLE subjects (
        id INTEGER PRIMARY KEY,
        kelompok TEXT NOT NULL,
        namaArab TEXT NOT NULL,
        namaId TEXT NOT NULL,
        jam INTEGER NOT NULL DEFAULT 2,
        kkm INTEGER NOT NULL DEFAULT 75,
        active INTEGER NOT NULL DEFAULT 1,
        sortOrder INTEGER
      );
      INSERT INTO subjects (id, kelompok, namaArab, namaId, jam, kkm, active, sortOrder)
      VALUES (1, 'syari', 'التفسير', 'Tafsir', 2, 75, 1, 1);
    `);
    legacy.close();

    execFileSync(
      process.execPath,
      [
        '-e',
        `const { db, getFullState } = require('./db');
         const cols = db.prepare("PRAGMA table_info(subjects)").all().map(c => c.name);
         if (!cols.includes('kkmOverride')) process.exit(2);
         const full = getFullState();
         const tafsir = full.subjects.find(s => s.id === 1);
         if (!tafsir || tafsir.namaId !== 'Tafsir' || tafsir.kkmOverride !== null) process.exit(3);`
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

test('POST/PUT /api/subjects supports manual kkmOverride, reset to null, validation, and role guard', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-kkm-http-'));
  const dbPath = path.join(tmpDir, 'kkm.db');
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

  const adminLogin = await api('POST', '/api/login', { username: 'admin', password: 'admin123' });
  assert.equal(adminLogin.status, 200);
  const adminCookie = extractCookie(adminLogin.headers.get('set-cookie'));

  // Create viewer for 403 check
  const createViewer = await api(
    'POST',
    '/api/users',
    { username: 'viewer_kkm', password: 'password123', role: 'viewer', displayName: 'Viewer KKM' },
    adminCookie
  );
  assert.equal(createViewer.status, 201);
  const viewerLogin = await api('POST', '/api/login', { username: 'viewer_kkm', password: 'password123' });
  assert.equal(viewerLogin.status, 200);
  const viewerCookie = extractCookie(viewerLogin.headers.get('set-cookie'));

  // 1. Default seeded subjects start with kkmOverride === null
  const initState = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(initState.status, 200);
  assert.ok(initState.json.subjects.length > 0);
  assert.ok(initState.json.subjects.every(s => s.kkmOverride === null));

  const firstSub = initState.json.subjects[0];

  // 2. PUT manual kkmOverride & verify persistence
  const setRes = await api('PUT', `/api/subjects/${firstSub.id}`, { kkmOverride: 84 }, adminCookie);
  assert.equal(setRes.status, 200);

  const afterSet = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(afterSet.json.subjects.find(s => s.id === firstSub.id).kkmOverride, 84);

  // 3. Validation & role guard
  const invalidHigh = await api('PUT', `/api/subjects/${firstSub.id}`, { kkmOverride: 105 }, adminCookie);
  assert.equal(invalidHigh.status, 400);

  const invalidText = await api('PUT', `/api/subjects/${firstSub.id}`, { kkmOverride: 'abc' }, adminCookie);
  assert.equal(invalidText.status, 400);

  const viewerAttempt = await api('PUT', `/api/subjects/${firstSub.id}`, { kkmOverride: 60 }, viewerCookie);
  assert.equal(viewerAttempt.status, 403);

  // 4. Reset back to null (via null and empty string)
  const resetNull = await api('PUT', `/api/subjects/${firstSub.id}`, { kkmOverride: null }, adminCookie);
  assert.equal(resetNull.status, 200);
  const afterReset = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(afterReset.json.subjects.find(s => s.id === firstSub.id).kkmOverride, null);

  await api('PUT', `/api/subjects/${firstSub.id}`, { kkmOverride: 80 }, adminCookie);
  const resetBlank = await api('PUT', `/api/subjects/${firstSub.id}`, { kkmOverride: '   ' }, adminCookie);
  assert.equal(resetBlank.status, 200);
  const afterBlank = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(afterBlank.json.subjects.find(s => s.id === firstSub.id).kkmOverride, null);

  // 5. POST new subject with explicit kkmOverride and without kkmOverride
  const postInvalid = await api(
    'POST',
    '/api/subjects',
    { kelompok: 'syari', namaArab: 'اختبار', namaId: 'Uji Invalid', jam: 2, kkmOverride: -5 },
    adminCookie
  );
  assert.equal(postInvalid.status, 400);

  const postWithOv = await api(
    'POST',
    '/api/subjects',
    { kelompok: 'syari', namaArab: 'المنطق', namaId: 'Ilmu Mantiq', jam: 2, kkmOverride: 82 },
    adminCookie
  );
  assert.equal(postWithOv.status, 201);
  assert.equal(postWithOv.json.kkmOverride, 82);

  const postDefault = await api(
    'POST',
    '/api/subjects',
    { kelompok: 'umum', namaArab: 'العروض', namaId: 'Ilmu Arudh', jam: 2 },
    adminCookie
  );
  assert.equal(postDefault.status, 201);
  assert.equal(postDefault.json.kkmOverride, null);

  const finalState = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(finalState.json.subjects.find(s => s.id === postWithOv.json.id).kkmOverride, 82);
  assert.equal(finalState.json.subjects.find(s => s.id === postDefault.json.id).kkmOverride, null);
});
