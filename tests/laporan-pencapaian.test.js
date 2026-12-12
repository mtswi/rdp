'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  computeClassAchievementReport,
  computeAllClassesAchievementReport
} = require('../public/js/laporan-pencapaian');

function makeFixtureCtx() {
  return {
    pesantren: {
      tahun: '2026/2027',
      semester: 'Ganjil',
      kkmDefault: 75
    },
    bobot: { harian: 60, pas: 40, kkm: 75 },
    classes: [
      { id: 1, kode: 'VII.A', tingkat: '7', waliId: 't1' },
      { id: 2, kode: 'VII.B', tingkat: '7', waliId: 't2' }
    ],
    teachers: [
      { id: 't1', nama: 'Ust. Ahmad', waliKelas: 'VII.A' },
      { id: 't2', nama: 'Ust. Budi', waliKelas: 'VII.B' }
    ],
    subjects: [
      { id: 1, kelompok: 'umum', namaId: 'Bahasa Indonesia', namaArab: 'اللغة الإندونيسية', jam: 2, kkmOverride: null, active: true },
      { id: 2, kelompok: 'syari', namaId: "Al-Qur'an", namaArab: 'القرآن الكريم', jam: 2, kkmOverride: 85, active: true },
      { id: 3, kelompok: 'syari', namaId: 'Fikih', namaArab: 'الفقه', jam: 2, kkmOverride: null, active: true } // Unentered in VII.A
    ],
    assignments: [],
    students: [
      // VII.A:
      // s1: 90, 88 (avg 89 -> complete & fully tuntas)
      { id: 1, nis: '101', nisn: '0001', nama: 'Andi', kelas: 'VII.A', scores: { 1: 90, 2: 88 } },
      // s2: 80, 80 (avg 80 >= 75, complete, but subject 2 score 80 < manual KKM 85)
      { id: 2, nis: '102', nisn: '0002', nama: 'Budi', kelas: 'VII.A', scores: { 1: 80, 2: 80 } },
      // s3: 70, missing sub 2 -> susulan (weighted: 70*2 / 4 = 35.00 < 75 -> also avg < 75 and sub 1 < 75)
      { id: 3, nis: '103', nisn: '0003', nama: 'Candra', kelas: 'VII.A', scores: { 1: 70 } },
      // VII.B: Fikih IS entered here!
      { id: 4, nis: '201', nisn: '0004', nama: 'Dodi', kelas: 'VII.B', scores: { 1: 85, 2: 90, 3: 65 } }, // 65 < 75 Fikih
      { id: 5, nis: '202', nisn: '0005', nama: 'Eko', kelas: 'VII.B', scores: { 1: 60, 2: 70, 3: 60 } } // avg 63.33 < 75, all 3 below KKM
    ]
  };
}

test('computeClassAchievementReport separates unentered teacher subjects from student susulan and uses manual KKM override', () => {
  const ctx = makeFixtureCtx();
  const rep = computeClassAchievementReport('VII.A', ctx);

  assert.equal(rep.kelasKode, 'VII.A');
  assert.equal(rep.waliNama, 'Ust. Ahmad');
  assert.equal(rep.kkmDefault, 75);
  assert.equal(rep.totalStudents, 3);
  assert.equal(rep.completedCount, 2); // Andi, Budi (Fikih excluded because unentered in VII.A)
  assert.equal(rep.susulanCount, 1); // Candra
  assert.equal(rep.unenteredSubs.length, 1);
  assert.equal(rep.unenteredSubs[0].namaId, 'Fikih');

  assert.equal(rep.susulanStudents.length, 1);
  assert.equal(rep.susulanStudents[0].nama, 'Candra');
  assert.deepEqual(rep.susulanStudents[0].missingScoredSubs.map(x => x.namaId), ["Al-Qur'an"]);

  // Avg < 75: only Candra (35.00)
  assert.equal(rep.avgBelowKkmCount, 1);
  assert.equal(rep.avgBelowKkmStudents[0].nama, 'Candra');

  // Subject < KKM: Budi (Al-Qur'an 80 < 85 manual) & Candra (Bahasa Indonesia 70 < 75)
  assert.equal(rep.anySubBelowKkmCount, 2);
  const budiRow = rep.subBelowKkmStudents.find(s => s.nama === 'Budi');
  assert.ok(budiRow);
  assert.equal(budiRow.belowKkmSubs.length, 1);
  assert.equal(budiRow.belowKkmSubs[0].kkm, 85);
  assert.equal(budiRow.belowKkmSubs[0].isManualKkm, true);

  assert.equal(rep.fullyTuntasCount, 1); // Only Andi
  assert.equal(rep.tuntasPercent, 33);
  assert.equal(rep.highest.nama, 'Andi');
  assert.equal(rep.highest.avg, 89);
  assert.equal(rep.lowest.nama, 'Candra');

  const predTotal = rep.predikatCounts.reduce((acc, p) => acc + p.count, 0);
  assert.equal(predTotal, 3);
  assert.equal(rep.problemSubjects.length, 2);
});

test('computeAllClassesAchievementReport rolls up totals and cross-class problem subjects cleanly', () => {
  const ctx = makeFixtureCtx();
  const all = computeAllClassesAchievementReport(ctx);

  assert.equal(all.totalClasses, 2);
  assert.equal(all.totalStudents, 5);
  assert.equal(all.completedCount, 4); // Andi, Budi, Dodi, Eko
  assert.equal(all.susulanCount, 1); // Candra
  assert.equal(all.avgBelowKkmCount, 2); // Candra, Eko
  assert.equal(all.anySubBelowKkmCount, 4); // Budi, Candra, Dodi, Eko
  assert.equal(all.fullyTuntasCount, 1); // Andi
  assert.equal(all.tuntasPercent, 20);

  // Subject 1 (<75): Candra (70), Eko (60) -> 2 in VII.A & VII.B
  // Subject 2 (<85): Budi (80), Eko (70) -> 2 in VII.A & VII.B
  // Subject 3 (<75): Dodi (65), Eko (60) -> 2 in VII.B only
  assert.equal(all.problemSubjects.length, 3);
  const fikih = all.problemSubjects.find(p => p.namaId === 'Fikih');
  assert.ok(fikih);
  assert.deepEqual(fikih.classCodes, ['VII.B']);
  assert.equal(fikih.belowKkmCount, 2);
  assert.equal(fikih.scoredCount, 2);
  assert.equal(fikih.belowKkmPct, 100);
});
