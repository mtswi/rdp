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
  formatWibTimestamp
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
