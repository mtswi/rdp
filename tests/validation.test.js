'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeWhatsAppNumber,
  parseScoreValue,
  parseAttendanceCount,
  parseBoundedInt,
  parseBoundedNumber,
  isValidNuptk,
  isValidNisn,
  isValidImageDataUrl,
  buildDefaultPredikatConfig,
  parseAndValidatePredikatConfig,
  isDefaultImportPassword,
  roleToActivityLevel,
  isValidUserRole,
  formatWibTimestamp,
  maskCodePrefix,
  maskWordsInitial,
  sanitizeStateForViewer
} = require('../shared/validation');

test('normalizeWhatsAppNumber formats Indonesian and international numbers', () => {
  assert.equal(normalizeWhatsAppNumber('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('6281234567890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('   '), '');
  assert.equal(normalizeWhatsAppNumber(null), '');
});

test('parseScoreValue clamps and rejects invalid inputs', () => {
  assert.deepEqual(parseScoreValue(''), { empty: true });
  assert.deepEqual(parseScoreValue('  '), { empty: true });
  assert.deepEqual(parseScoreValue(null), { empty: true });
  assert.deepEqual(parseScoreValue(true), { invalid: true });
  assert.deepEqual(parseScoreValue('abc'), { invalid: true });
  assert.deepEqual(parseScoreValue(88.6), { value: 89 });
  assert.deepEqual(parseScoreValue(120), { value: 100 });
  assert.deepEqual(parseScoreValue(-5), { value: 0 });
});

test('parseAttendanceCount handles valid, empty, and negative values', () => {
  assert.equal(parseAttendanceCount(null), null);
  assert.equal(parseAttendanceCount(''), null);
  assert.equal(parseAttendanceCount('abc'), null);
  assert.equal(parseAttendanceCount(-3), 0);
  assert.equal(parseAttendanceCount('4.7'), 5);
});

test('parseBoundedInt and parseBoundedNumber enforce ranges and reject objects', () => {
  assert.equal(parseBoundedInt('75', 0, 100), 75);
  assert.equal(parseBoundedInt('101', 0, 100), null);
  assert.equal(parseBoundedInt({}, 0, 100), null);
  assert.equal(parseBoundedNumber('0.08', 0, 1), 0.08);
  assert.equal(parseBoundedNumber('1.5', 0, 1), null);
});

test('NUPTK, NISN, and data URL image validators', () => {
  assert.equal(isValidNuptk('1234567890123456'), true);
  assert.equal(isValidNuptk('00000000'), false);
  assert.equal(isValidNuptk('123'), false);
  assert.equal(isValidNisn('00812345'), true);
  assert.equal(isValidNisn('-'), false);
  assert.equal(isValidImageDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isValidImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
});

test('predikat config builder and validator enforce KKM ordering', () => {
  const tiers = buildDefaultPredikatConfig(75);
  assert.equal(tiers.length, 5);
  assert.equal(tiers[3].min, 75);
  assert.equal(tiers[4].min, 0);
  const res = parseAndValidatePredikatConfig(tiers, 75);
  assert.equal(res.ok, true);
  const bad = parseAndValidatePredikatConfig([
    { key: 'A', min: 80, label: 'A' },
    { key: 'B', min: 85, label: 'B' },
    { key: 'C', min: 75, label: 'C' },
    { key: 'D', min: 75, label: 'D' },
    { key: 'E', min: 0, label: 'E' }
  ], 75);
  assert.equal(bad.ok, false);
});

test('default import password detector, role level, and WIB timestamp', () => {
  assert.equal(isDefaultImportPassword('mtswihebat'), true);
  assert.equal(isDefaultImportPassword('guru123'), true);
  assert.equal(isDefaultImportPassword('admin123'), true);
  assert.equal(isDefaultImportPassword('customStrong99!'), false);
  assert.equal(roleToActivityLevel('admin'), 'Admin');
  assert.equal(roleToActivityLevel('viewer'), 'Viewer');
  assert.equal(roleToActivityLevel('siswa'), 'Siswa');
  assert.equal(roleToActivityLevel('guru'), 'Guru');
  assert.equal(isValidUserRole('admin'), true);
  assert.equal(isValidUserRole('guru'), true);
  assert.equal(isValidUserRole('siswa'), true);
  assert.equal(isValidUserRole('viewer'), true);
  assert.equal(isValidUserRole('superadmin'), false);
  assert.equal(isValidUserRole(''), false);
  assert.equal(isValidUserRole(null), false);
  assert.match(formatWibTimestamp(new Date('2026-01-01T00:00:00Z')), /^01 Jan 2026, 07:00 WIB$/);
});

test('maskCodePrefix, maskWordsInitial, and sanitizeStateForViewer mask sensitive PII without mutating input', () => {
  assert.equal(maskCodePrefix('', 4), '');
  assert.equal(maskCodePrefix('-', 4), '-');
  assert.equal(maskCodePrefix('1234', 4), '12••••');
  assert.equal(maskCodePrefix('3302011234560001', 0), '••••••••••••••••');
  assert.equal(maskCodePrefix('0138811379', 4), '0138••••••');
  assert.equal(maskWordsInitial('Banyumas Kota'), 'B•••• K••••');
  assert.equal(maskWordsInitial('-'), '-');

  const raw = {
    pesantren: { nama: 'PP WI', adminWhatsapp: '6281234567890' },
    teachers: [
      { id: 't1', nama: 'Ust. Ahmad', namaArab: 'أحمد', nuptk: '9538761234567890', nip: '198001012010011001', ttl: 'Banyumas, 01-01-1980', waliKelas: 'VII.A' }
    ],
    students: [
      {
        id: 1, nama: 'Santri A', kelas: 'VII.A',
        nis: '12345', nisn: '0138811379', nik: '3302011234560001',
        tempatLahir: 'Banyumas', tglLahir: '15-07-2013',
        alamat: 'Jl. Melati No. 10 RT 02 RW 03', telp: '081234567890',
        ayah: 'Budi Santoso', ibu: 'Siti Aminah', wali: 'Budi Santoso',
        scores: { 1: 90 }
      }
    ],
    mutatedStudents: [
      { id: 2, nama: 'Santri M', kelas: 'VII.A', nis: '54321', nisn: '0999888777', mutasiCatatan: 'Pindah ke luar kota', mutasiTanggal: '2026-10-12' }
    ],
    activities: [
      { user: 'Operator Rahasia 121233020009', level: 'Admin', activity: 'Update akun 0138811379' },
      { user: 'Guru 203021998877', level: 'Guru', activity: 'Simpan nilai' }
    ]
  };
  const safe = sanitizeStateForViewer(raw);
  // Original remains unmutated
  assert.equal(raw.pesantren.adminWhatsapp, '6281234567890');
  assert.equal(raw.students[0].nik, '3302011234560001');
  // Masked outputs
  assert.equal(safe.pesantren.adminWhatsapp, '');
  assert.equal(safe.pesantren.adminWhatsappMasked, true);
  assert.equal(safe.teachers[0].id, 't1');
  assert.equal(safe.teachers[0].nama, 'Ust. Ahmad');
  assert.equal(safe.teachers[0].waliKelas, 'VII.A');
  assert.ok(!safe.teachers[0].nuptk.includes('7890'));
  assert.ok(!safe.teachers[0].nip.includes('1001'));
  assert.equal(safe.teachers[0].ttl, 'Disamarkan, ••-••-••••');
  assert.equal(safe.students[0].nama, 'Santri A');
  assert.equal(safe.students[0].scores[1], 90);
  assert.ok(!safe.students[0].nis.includes('45'));
  assert.ok(!safe.students[0].nisn.includes('1379'));
  assert.ok(!safe.students[0].nik.includes('3302'));
  assert.equal(safe.students[0].tglLahir, '••-••-••••');
  assert.equal(safe.students[0].alamat, 'Alamat disamarkan (Mode Demo)');
  assert.ok(!safe.students[0].telp.includes('7890'));
  assert.ok(!safe.students[0].ayah.includes('Budi'));
  assert.ok(!safe.students[0].ibu.includes('Siti'));
  assert.ok(!safe.students[0].wali.includes('Santoso'));
  assert.equal(safe.mutatedStudents[0].mutasiCatatan, 'Catatan disamarkan (Mode Demo)');
  assert.equal(safe.mutatedStudents[0].mutasiTanggal, '••••-••-••');
  assert.equal(safe.activities[0].user, 'Admin / Operator');
  assert.ok(!safe.activities[0].activity.includes('0138811379'));
  assert.ok(!safe.activities[1].user.includes('203021998877'));
});
