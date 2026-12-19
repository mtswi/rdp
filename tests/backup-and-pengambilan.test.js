'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { buildBackupFilename } = require('../shared/validation');
const { buildDaftarPengambilanSheetHtml } = require('../public/js/pengambilan-rapor');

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

test('buildBackupFilename formats active academic year, semester, and extension safely', () => {
  assert.equal(buildBackupFilename('2026/2027', 'Ganjil', 'db'), 'rdp_backup_2026-2027_Ganjil.db');
  assert.equal(buildBackupFilename('2026/2027', 'Genap', 'sql'), 'rdp_backup_2026-2027_Genap.sql');
  assert.equal(buildBackupFilename(' 2027 / 2028 ', 'Ganjil!', 'DB'), 'rdp_backup_2027-2028_Ganjil.db');
  assert.equal(buildBackupFilename('', '', ''), 'rdp_backup_2026-2027_Ganjil.db');
});

test('GET /api/backup/db dynamically names downloaded file with active tahun and semester', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdp-backup-name-'));
  const dbPath = path.join(tmpDir, 'backup.db');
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

  const loginRes = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  assert.equal(loginRes.status, 200);
  const adminCookie = extractCookie(loginRes.headers.get('set-cookie'));

  // 1. Default seeded period (2026/2027 Ganjil)
  const b1 = await fetch(`${baseUrl}/api/backup/db`, { headers: { Cookie: adminCookie } });
  assert.equal(b1.status, 200);
  assert.equal(b1.headers.get('content-disposition'), 'attachment; filename="rdp_backup_2026-2027_Ganjil.db"');
  await b1.arrayBuffer();

  // 2. Switch period to 2027/2028 Genap -> filename updates automatically
  const updRes = await fetch(`${baseUrl}/api/pesantren`, {
    method: 'PUT',
    headers: { Origin: baseUrl, Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tahun: '2027/2028', semester: 'Genap' })
  });
  assert.equal(updRes.status, 200);

  const b2 = await fetch(`${baseUrl}/api/backup/db`, { headers: { Cookie: adminCookie } });
  assert.equal(b2.status, 200);
  assert.equal(b2.headers.get('content-disposition'), 'attachment; filename="rdp_backup_2027-2028_Genap.db"');
  await b2.arrayBuffer();
});

test('buildDaftarPengambilanSheetHtml renders exact 6 columns, uppercase names, sorted order, and active period', () => {
  const ctx = {
    pesantren: {
      nama: 'MTs Wathoniyah Islamiyah Kebarongan',
      namaArab: 'المعهد الإسلامي',
      alamat: 'Kebarongan',
      nspp: '123',
      npsn: '456',
      tahun: '2026/2027',
      semester: 'Ganjil',
      tanggalIso: '2026-12-20'
    },
    classes: [{ id: 1, kode: 'VII.B', tingkat: '7', waliId: 't1' }],
    teachers: [{ id: 't1', nama: 'Ust. Ahmad', waliKelas: 'VII.B' }],
    students: [
      { id: 2, nama: 'narendra rabbani abimanyu', kelas: 'VII.B' },
      { id: 1, nama: 'Ahza Danish Pradana', kelas: 'VII.B' },
      { id: 3, nama: 'Santri Kelas Lain', kelas: 'VII.A' }
    ]
  };

  const html = buildDaftarPengambilanSheetHtml('VII.B', ctx, null, true);

  // Exact 6 headers in order
  const headerMatches = [...html.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(m => m[1].trim());
  assert.deepEqual(headerMatches, [
    'No',
    'Nama',
    'Tanggal Pengambilan',
    'Tanda Tangan',
    'Tanggal Pengembalian',
    'Tanda Tangan'
  ]);

  // Period, title, wali kelas
  assert.ok(html.includes('DAFTAR PENGAMBILAN RAPOR'));
  assert.ok(html.includes('SEMESTER Ganjil — TAHUN PELAJARAN 2026/2027'));
  assert.ok(html.includes('Ust. Ahmad'));
  assert.ok(html.includes('(2 santri)'));

  // Uppercase & alphabetical order, excluding other class
  const idxAhza = html.indexOf('AHZA DANISH PRADANA');
  const idxNarendra = html.indexOf('NARENDRA RABBANI ABIMANYU');
  assert.ok(idxAhza > -1 && idxNarendra > -1);
  assert.ok(idxAhza < idxNarendra, 'Expected alphabetical order');
  assert.ok(!html.includes('narendra rabbani abimanyu'));
  assert.ok(!html.includes('SANTRI KELAS LAIN'));
});
