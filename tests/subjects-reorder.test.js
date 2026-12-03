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

test('db.js adds sortOrder column to legacy subjects table and backfills existing rows cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-sub-mig-'));
  const dbPath = path.join(tmpDir, 'legacy_subjects.db');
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
        active INTEGER NOT NULL DEFAULT 1
      );
      INSERT INTO subjects (id, kelompok, namaArab, namaId, jam, kkm, active)
      VALUES (1, 'umum', 'الرياضيات', 'Matematika', 4, 75, 1),
             (5, 'syari', 'الفقه', 'Fikih', 3, 75, 1);
    `);
    legacy.close();

    execFileSync(
      process.execPath,
      [
        '-e',
        `const { db } = require('./db');
         const rows = db.prepare('SELECT id, sortOrder, namaId FROM subjects ORDER BY COALESCE(sortOrder, id) ASC, id ASC').all();
         if (rows.length !== 2) process.exit(2);
         if (rows[0].id !== 1 || rows[0].sortOrder !== 1) process.exit(3);
         if (rows[1].id !== 5 || rows[1].sortOrder !== 5) process.exit(4);`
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

test('PUT /api/subjects/reorder persists custom order, appends new subjects at end, and validates input + role', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-sub-order-'));
  const dbPath = path.join(tmpDir, 'reorder.db');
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

  // 1. Admin login and check baseline subject IDs
  const adminLogin = await api('POST', '/api/login', { username: 'admin', password: 'admin123' });
  assert.equal(adminLogin.status, 200);
  const adminCookie = extractCookie(adminLogin.headers.get('set-cookie'));

  const initialState = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(initialState.status, 200);
  const initialIds = initialState.json.subjects.map((s) => s.id);
  assert.ok(initialIds.length >= 5);

  // 2. Reorder: move last subject first, swap index 0 and 1
  const customOrder = [
    initialIds[initialIds.length - 1],
    initialIds[1],
    initialIds[0],
    ...initialIds.slice(2, -1)
  ];
  const reorderRes = await api('PUT', '/api/subjects/reorder', { orderedIds: customOrder }, adminCookie);
  assert.equal(reorderRes.status, 200);
  assert.equal(reorderRes.json.ok, true);
  assert.deepEqual(reorderRes.json.orderedIds, customOrder);

  // 3. Verify GET /api/state returns subjects in the exact custom order
  const afterReorderState = await api('GET', '/api/state', undefined, adminCookie);
  assert.equal(afterReorderState.status, 200);
  assert.deepEqual(
    afterReorderState.json.subjects.map((s) => s.id),
    customOrder
  );

  // 4. Add a new subject and confirm it gets appended at the end
  const addRes = await api(
    'POST',
    '/api/subjects',
    { kelompok: 'syari', namaArab: 'البلاغة', namaId: 'Balaghah', jam: 2, kkm: 75 },
    adminCookie
  );
  assert.equal(addRes.status, 201);
  assert.equal(addRes.json.sortOrder, customOrder.length + 1);

  const afterAddState = await api('GET', '/api/state', undefined, adminCookie);
  const afterAddIds = afterAddState.json.subjects.map((s) => s.id);
  assert.deepEqual(afterAddIds, [...customOrder, addRes.json.id]);

  // 5. Validation checks
  const badPayloads = [
    {},
    { orderedIds: [] },
    { orderedIds: [customOrder[0], customOrder[0]] },
    { orderedIds: ['abc'] },
    { orderedIds: [0] },
    { orderedIds: [999999] }
  ];
  for (const payload of badPayloads) {
    const res = await api('PUT', '/api/subjects/reorder', payload, adminCookie);
    assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(payload)}, got ${res.status}`);
  }

  // 6. Create viewer user and confirm PUT /api/subjects/reorder is blocked with 403
  const createViewer = await api(
    'POST',
    '/api/users',
    { username: 'viewer_ro', password: 'viewer123', role: 'viewer', displayName: 'Viewer' },
    adminCookie
  );
  assert.equal(createViewer.status, 201);
  await api('POST', '/api/logout', undefined, adminCookie);

  const viewerLogin = await api('POST', '/api/login', { username: 'viewer_ro', password: 'viewer123' });
  assert.equal(viewerLogin.status, 200);
  const viewerCookie = extractCookie(viewerLogin.headers.get('set-cookie'));

  const viewerReorder = await api('PUT', '/api/subjects/reorder', { orderedIds: initialIds }, viewerCookie);
  assert.equal(viewerReorder.status, 403);

  const stateAfterViewerAttempt = await api('GET', '/api/state', undefined, viewerCookie);
  assert.deepEqual(
    stateAfterViewerAttempt.json.subjects.map((s) => s.id),
    afterAddIds
  );
});
