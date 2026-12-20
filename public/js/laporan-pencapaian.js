// ===================== LAPORAN PENCAPAIAN SANTRI (RAPAT AKHIR SEMESTER) =====================
(function (root) {
  function isScoreValueLocal(val) {
    return val !== undefined && val !== null && typeof val !== 'boolean' && String(val).trim() !== '' && Number.isFinite(Number(val));
  }

  function hasManualKkmOverrideLocal(sub) {
    if (!sub || typeof sub !== 'object') return false;
    const raw = sub.kkmOverride;
    return raw !== undefined && raw !== null && typeof raw !== 'boolean' && String(raw).trim() !== '' && Number.isFinite(Number(raw));
  }

  function resolveActiveKkmLocal(src) {
    if (!src && typeof getActiveKkm === 'function') return getActiveKkm();
    const raw = src && src.bobot && src.bobot.kkm !== undefined
      ? src.bobot.kkm
      : (src && src.pesantren && src.pesantren.kkmDefault !== undefined ? src.pesantren.kkmDefault : 75);
    return Number.isFinite(Number(raw)) ? Math.min(100, Math.max(0, Math.round(Number(raw)))) : 75;
  }

  function resolveSubjectKkmLocal(sub, defaultKkm) {
    if (hasManualKkmOverrideLocal(sub)) {
      return Math.min(100, Math.max(0, Math.round(Number(sub.kkmOverride))));
    }
    return defaultKkm;
  }

  function buildDefaultTiersFallback(kkmRaw, labelsOverride = null) {
    const defLabels = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];
    const keys = ['A', 'B', 'C', 'D', 'E'];
    const kkm = Math.min(100, Math.max(0, Math.round(Number.isFinite(Number(kkmRaw)) ? Number(kkmRaw) : 75)));
    const span = 100 - kkm;
    const min2 = Math.min(100, Math.max(kkm, Math.round(kkm + span * 0.25)));
    const min1 = Math.min(100, Math.max(min2, Math.round(kkm + span * 0.50)));
    const min0 = Math.min(100, Math.max(min1, Math.round(kkm + span * 0.75)));
    const mins = [min0, min1, min2, kkm, 0];
    return keys.map((key, idx) => ({
      key,
      min: mins[idx],
      label: (Array.isArray(labelsOverride) && labelsOverride[idx] ? String(labelsOverride[idx]).trim() : '') || defLabels[idx]
    }));
  }

  function resolvePredikatTiersLocal(src, defaultKkm) {
    if (!src && typeof getEffectivePredikatConfig === 'function') return getEffectivePredikatConfig();
    const cfg = src && src.pesantren && src.pesantren.predikatConfig;
    const keys = ['A', 'B', 'C', 'D', 'E'];
    const defLabels = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];
    if (Array.isArray(cfg) && cfg.length === 5 && cfg.every(x => x && typeof x === 'object')) {
      return cfg.map((item, idx) => ({
        key: keys[idx],
        min: idx === 4 ? 0 : (idx === 3 ? defaultKkm : (Number.isFinite(Number(item.min)) ? Math.min(100, Math.max(0, Math.round(Number(item.min)))) : 0)),
        label: String(item.label ?? '').trim() || defLabels[idx]
      }));
    }
    return buildDefaultTiersFallback(defaultKkm);
  }

  function classifyPredikatTierIndex(nilai, kkm, tiers) {
    if (!isScoreValueLocal(nilai)) return -1;
    const n = Number(nilai);
    if (n < kkm) return 4;
    if (n >= tiers[0].min) return 0;
    if (n >= tiers[1].min) return 1;
    if (n >= tiers[2].min) return 2;
    return 3;
  }

  function resolveEffectiveSubjectsLocal(kelasKode, src, classStudents) {
    if (!src && typeof getEffectiveSubjects === 'function') return getEffectiveSubjects(kelasKode);
    const allSubs = (src && src.subjects) || [];
    const assigns = (src && src.assignments) || [];
    const usedIds = new Set();
    for (const st of classStudents) {
      for (const [k, v] of Object.entries((st && st.scores) || {})) {
        if (isScoreValueLocal(v)) usedIds.add(Number(k));
      }
    }
    const usedNames = new Set(
      kelasKode ? assigns.filter(a => a.kode === kelasKode).map(a => a.mapel) : []
    );
    return allSubs.filter(sub => sub.active !== false || usedIds.has(Number(sub.id)) || usedNames.has(sub.namaArab));
  }

  function sortClassesLocal(arr) {
    if (typeof sortClasses === 'function') return sortClasses(arr);
    return [...arr].sort((a, b) => {
      const tA = Number(a.tingkat) || 99;
      const tB = Number(b.tingkat) || 99;
      if (tA !== tB) return tA - tB;
      return String(a.kode || '').localeCompare(String(b.kode || ''), 'id', { sensitivity: 'base', numeric: true });
    });
  }

  function computeClassAchievementReport(kelasKode, ctx = null) {
    const src = ctx || (typeof state !== 'undefined' ? state : {});
    const classes = src.classes || [];
    const teachers = src.teachers || [];
    const students = src.students || [];
    const pesantren = src.pesantren || {};

    const clsObj = classes.find(c => c.kode === kelasKode) || null;
    const wali = clsObj && clsObj.waliId
      ? teachers.find(t => t.id === clsObj.waliId)
      : teachers.find(t => t.waliKelas === kelasKode);

    const kkmDefault = resolveActiveKkmLocal(ctx);
    const predikatTiers = resolvePredikatTiersLocal(ctx, kkmDefault);
    const classStudents = students
      .filter(s => s.kelas === kelasKode)
      .sort((a, b) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' }));

    const effSubjects = resolveEffectiveSubjectsLocal(kelasKode, ctx, classStudents);

    const classScoredSubs = [];
    const unenteredSubs = [];
    for (const sub of effSubjects) {
      const hasAnyInClass = classStudents.some(st => isScoreValueLocal(st.scores && st.scores[sub.id]));
      if (hasAnyInClass) classScoredSubs.push(sub);
      else unenteredSubs.push(sub);
    }

    const classScoredJam = classScoredSubs.reduce((acc, sub) => acc + (Number(sub.jam) || 0), 0);
    const classScoredCount = classScoredSubs.length;

    const predikatCounts = predikatTiers.map(t => ({ key: t.key, label: t.label, count: 0 }));

    const studentRows = classStudents.map(st => {
      let totalWeighted = 0;
      let totalRawSum = 0;
      let scoredJam = 0;
      let scoredCount = 0;

      const belowKkmSubs = [];
      const studentScoredIds = new Set();

      for (const sub of effSubjects) {
        const raw = st.scores ? st.scores[sub.id] : undefined;
        if (!isScoreValueLocal(raw)) continue;
        const numScore = Number(raw);
        const jam = Number(sub.jam) || 0;
        studentScoredIds.add(Number(sub.id));
        totalWeighted += numScore * jam;
        totalRawSum += numScore;
        scoredJam += jam;
        scoredCount++;

        const subKkm = resolveSubjectKkmLocal(sub, kkmDefault);
        if (numScore < subKkm) {
          belowKkmSubs.push({
            subId: sub.id,
            namaId: sub.namaId || sub.namaArab,
            namaArab: sub.namaArab || '',
            score: numScore,
            kkm: subKkm,
            isManualKkm: hasManualKkmOverrideLocal(sub)
          });
        }
      }

      const hasAnyScore = scoredCount > 0;
      const denomJam = classScoredJam > 0 ? classScoredJam : scoredJam;
      const denomCount = classScoredCount > 0 ? classScoredCount : scoredCount;
      const avg = hasAnyScore
        ? (denomJam > 0 ? totalWeighted / denomJam : (denomCount > 0 ? totalRawSum / denomCount : 0))
        : 0;

      const missingScoredSubs = classScoredSubs
        .filter(sub => !studentScoredIds.has(Number(sub.id)))
        .map(sub => ({
          subId: sub.id,
          namaId: sub.namaId || sub.namaArab,
          namaArab: sub.namaArab || ''
        }));

      const isComplete = classScoredCount > 0 && missingScoredSubs.length === 0;
      const isSusulan = classScoredCount > 0 && missingScoredSubs.length > 0;
      const isAvgBelowKkm = hasAnyScore && avg < kkmDefault;
      const isFullyTuntas = isComplete && belowKkmSubs.length === 0;

      const tierIdx = hasAnyScore ? classifyPredikatTierIndex(avg, kkmDefault, predikatTiers) : -1;
      if (tierIdx >= 0 && predikatCounts[tierIdx]) {
        predikatCounts[tierIdx].count++;
      }
      const predikat = tierIdx >= 0 ? predikatTiers[tierIdx].label : '—';

      return {
        id: st.id,
        nis: st.nis || '',
        nisn: st.nisn || '',
        nama: st.nama || '-',
        kelas: st.kelas || kelasKode,
        hasAnyScore,
        avg,
        totalWeighted,
        scoredCount,
        predikat,
        tierIdx,
        isComplete,
        isSusulan,
        missingScoredSubs,
        belowKkmSubs,
        isAvgBelowKkm,
        isFullyTuntas,
        sakit: Number(st.sakit) || 0,
        izin: Number(st.izin) || 0,
        alpa: Number(st.alpa) || 0
      };
    });

    const susulanStudents = studentRows.filter(r => r.isSusulan);
    const avgBelowKkmStudents = studentRows
      .filter(r => r.isAvgBelowKkm)
      .sort((a, b) => a.avg - b.avg || a.nama.localeCompare(b.nama, 'id'));
    const subBelowKkmStudents = studentRows
      .filter(r => r.belowKkmSubs.length > 0)
      .sort((a, b) => b.belowKkmSubs.length - a.belowKkmSubs.length || a.nama.localeCompare(b.nama, 'id'));

    const scoredStudents = studentRows.filter(r => r.hasAnyScore);
    const classAvg = scoredStudents.length > 0
      ? scoredStudents.reduce((acc, r) => acc + r.avg, 0) / scoredStudents.length
      : null;
    const sortedByAvg = [...scoredStudents].sort((a, b) => b.avg - a.avg || a.nama.localeCompare(b.nama, 'id'));
    const highest = sortedByAvg.length > 0 ? { nama: sortedByAvg[0].nama, nisn: sortedByAvg[0].nisn, avg: sortedByAvg[0].avg } : null;
    const lowest = sortedByAvg.length > 0
      ? { nama: sortedByAvg[sortedByAvg.length - 1].nama, nisn: sortedByAvg[sortedByAvg.length - 1].nisn, avg: sortedByAvg[sortedByAvg.length - 1].avg }
      : null;

    const totalStudents = studentRows.length;
    const completedCount = studentRows.filter(r => r.isComplete).length;
    const susulanCount = susulanStudents.length;
    const avgBelowKkmCount = avgBelowKkmStudents.length;
    const anySubBelowKkmCount = subBelowKkmStudents.length;
    const fullyTuntasCount = studentRows.filter(r => r.isFullyTuntas).length;
    const tuntasPercent = totalStudents > 0 ? Math.round((fullyTuntasCount / totalStudents) * 100) : 0;

    const problemSubjects = classScoredSubs.map(sub => {
      const subKkm = resolveSubjectKkmLocal(sub, kkmDefault);
      let subScored = 0;
      let subBelow = 0;
      let subSum = 0;
      for (const st of classStudents) {
        const raw = st.scores ? st.scores[sub.id] : undefined;
        if (!isScoreValueLocal(raw)) continue;
        const n = Number(raw);
        subScored++;
        subSum += n;
        if (n < subKkm) subBelow++;
      }
      const subAvg = subScored > 0 ? subSum / subScored : 0;
      return {
        subId: sub.id,
        namaId: sub.namaId || sub.namaArab,
        namaArab: sub.namaArab || '',
        kkm: subKkm,
        isManualKkm: hasManualKkmOverrideLocal(sub),
        scoredCount: subScored,
        belowKkmCount: subBelow,
        belowKkmPct: subScored > 0 ? Math.round((subBelow / subScored) * 100) : 0,
        avg: subAvg
      };
    })
      .filter(item => item.belowKkmCount > 0)
      .sort((a, b) => b.belowKkmCount - a.belowKkmCount || a.avg - b.avg || a.namaId.localeCompare(b.namaId, 'id'));

    return {
      kelasKode,
      tingkat: clsObj ? String(clsObj.tingkat || '') : '',
      waliNama: wali ? wali.nama : '-',
      tahun: pesantren.tahun || '2026/2027',
      semester: pesantren.semester || 'Ganjil',
      kkmDefault,
      predikatTiers,
      predikatCounts,
      effSubjects,
      classScoredSubs,
      unenteredSubs,
      totalStudents,
      completedCount,
      susulanCount,
      avgBelowKkmCount,
      anySubBelowKkmCount,
      fullyTuntasCount,
      tuntasPercent,
      classAvg,
      highest,
      lowest,
      studentRows,
      susulanStudents,
      avgBelowKkmStudents,
      subBelowKkmStudents,
      problemSubjects
    };
  }

  function computeAllClassesAchievementReport(ctx = null) {
    const src = ctx || (typeof state !== 'undefined' ? state : {});
    const classes = sortClassesLocal(src.classes || []);
    const pesantren = src.pesantren || {};
    const kkmDefault = resolveActiveKkmLocal(ctx);
    const classReports = classes.map(c => computeClassAchievementReport(c.kode, ctx));

    let totalStudents = 0;
    let completedCount = 0;
    let susulanCount = 0;
    let avgBelowKkmCount = 0;
    let anySubBelowKkmCount = 0;
    let fullyTuntasCount = 0;
    let scoredStudentCount = 0;
    let sumStudentAvgs = 0;

    const problemMap = new Map();

    for (const rep of classReports) {
      totalStudents += rep.totalStudents;
      completedCount += rep.completedCount;
      susulanCount += rep.susulanCount;
      avgBelowKkmCount += rep.avgBelowKkmCount;
      anySubBelowKkmCount += rep.anySubBelowKkmCount;
      fullyTuntasCount += rep.fullyTuntasCount;
      for (const sr of rep.studentRows) {
        if (sr.hasAnyScore) {
          scoredStudentCount++;
          sumStudentAvgs += sr.avg;
        }
      }
      for (const sub of rep.effSubjects) {
        const subKkm = resolveSubjectKkmLocal(sub, kkmDefault);
        let scoredInSub = 0;
        let belowInSub = 0;
        let sumInSub = 0;
        const clsStudents = (src.students || []).filter(s => s.kelas === rep.kelasKode);
        for (const st of clsStudents) {
          const raw = st.scores ? st.scores[sub.id] : undefined;
          if (!isScoreValueLocal(raw)) continue;
          const n = Number(raw);
          scoredInSub++;
          sumInSub += n;
          if (n < subKkm) belowInSub++;
        }
        if (scoredInSub === 0) continue;
        if (!problemMap.has(sub.id)) {
          problemMap.set(sub.id, {
            subId: sub.id,
            namaId: sub.namaId || sub.namaArab,
            namaArab: sub.namaArab || '',
            kkm: subKkm,
            isManualKkm: hasManualKkmOverrideLocal(sub),
            scoredCount: 0,
            belowKkmCount: 0,
            sumScore: 0,
            classCodes: []
          });
        }
        const agg = problemMap.get(sub.id);
        agg.scoredCount += scoredInSub;
        agg.belowKkmCount += belowInSub;
        agg.sumScore += sumInSub;
        if (belowInSub > 0 && !agg.classCodes.includes(rep.kelasKode)) {
          agg.classCodes.push(rep.kelasKode);
        }
      }
    }

    const problemSubjects = [...problemMap.values()]
      .filter(p => p.belowKkmCount > 0)
      .map(p => ({
        subId: p.subId,
        namaId: p.namaId,
        namaArab: p.namaArab,
        kkm: p.kkm,
        isManualKkm: p.isManualKkm,
        scoredCount: p.scoredCount,
        belowKkmCount: p.belowKkmCount,
        belowKkmPct: p.scoredCount > 0 ? Math.round((p.belowKkmCount / p.scoredCount) * 100) : 0,
        avg: p.scoredCount > 0 ? p.sumScore / p.scoredCount : 0,
        classCodes: p.classCodes
      }))
      .sort((a, b) => b.belowKkmCount - a.belowKkmCount || a.avg - b.avg || a.namaId.localeCompare(b.namaId, 'id'));

    return {
      tahun: pesantren.tahun || '2026/2027',
      semester: pesantren.semester || 'Ganjil',
      kkmDefault,
      totalClasses: classReports.length,
      totalStudents,
      completedCount,
      susulanCount,
      avgBelowKkmCount,
      anySubBelowKkmCount,
      fullyTuntasCount,
      tuntasPercent: totalStudents > 0 ? Math.round((fullyTuntasCount / totalStudents) * 100) : 0,
      overallAvg: scoredStudentCount > 0 ? sumStudentAvgs / scoredStudentCount : null,
      classReports,
      problemSubjects
    };
  }

  // ===================== UI CONTROLS & RENDERERS =====================
  function getLaporanContext() {
    const waliKelas = typeof getWaliKelasKode === 'function' ? getWaliKelasKode() : null;
    const sortedClasses = sortClassesLocal(state.classes || []);
    if (waliKelas) {
      state.laporanPencapaianMode = 'kelas';
      state.selectedRaporKelas = waliKelas;
      state.selectedRaporTingkat = typeof getKelasTingkat === 'function' ? getKelasTingkat(waliKelas) : '';
    } else {
      if (!['kelas', 'semua'].includes(state.laporanPencapaianMode)) {
        state.laporanPencapaianMode = 'kelas';
      }
      if (!state.selectedRaporKelas && sortedClasses.length > 0) {
        const firstCls = sortedClasses[0];
        state.selectedRaporKelas = firstCls.kode;
        state.selectedRaporTingkat = firstCls.tingkat || '';
      }
      if (state.selectedRaporTingkat) {
        const inTk = sortClassesLocal((state.classes || []).filter(c => c.tingkat === state.selectedRaporTingkat));
        if (inTk.length > 0 && !inTk.some(c => c.kode === state.selectedRaporKelas)) {
          state.selectedRaporKelas = inTk[0].kode;
        }
      } else if (state.selectedRaporKelas) {
        const curCls = (state.classes || []).find(c => c.kode === state.selectedRaporKelas);
        if (curCls) state.selectedRaporTingkat = curCls.tingkat || '';
      }
    }
    const matchingClasses = state.selectedRaporTingkat
      ? sortClassesLocal((state.classes || []).filter(c => c.tingkat === state.selectedRaporTingkat))
      : sortedClasses;
    return { waliKelas, matchingClasses, sortedClasses };
  }

  function setLaporanPencapaianMode(mode) {
    if (typeof getWaliKelasKode === 'function' && getWaliKelasKode()) return;
    state.laporanPencapaianMode = mode === 'semua' ? 'semua' : 'kelas';
    renderPage();
  }

  function selectLaporanPencapaianTingkat(tk) {
    state.selectedRaporTingkat = tk || '';
    const matching = tk
      ? sortClassesLocal((state.classes || []).filter(c => c.tingkat === tk))
      : sortClassesLocal(state.classes || []);
    state.selectedRaporKelas = matching[0] ? matching[0].kode : '';
    renderPage();
  }

  function selectLaporanPencapaianKelas(kode) {
    state.selectedRaporKelas = kode || '';
    renderPage();
  }

  function openLaporanPencapaianClassDetail(kode) {
    if (!kode) return;
    const cls = (state.classes || []).find(c => c.kode === kode);
    state.laporanPencapaianMode = 'kelas';
    state.selectedRaporKelas = kode;
    if (cls && cls.tingkat) state.selectedRaporTingkat = cls.tingkat;
    renderPage();
  }

  function fmtStudentNameUpper(name) {
    return typeof formatStudentNameUpper === 'function'
      ? formatStudentNameUpper(name)
      : String(name ?? '').trim().toUpperCase();
  }

  function renderClassAchievementReportHtml(rep) {
    const avgLabel = rep.classAvg !== null ? rep.classAvg.toFixed(2) : '–';
    const scoredTotal = rep.predikatCounts.reduce((a, b) => a + b.count, 0);
    const totalEffSubs = rep.effSubjects.length;
    const enteredCount = rep.classScoredSubs.length;

    return `
      <!-- IDENTITAS & PROGRES MAPEL -->
      <div class="rdp-card p-5 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[#e7dcc3] pb-3">
          <div>
            <h2 class="text-base font-extrabold text-[#0f4c3a]">Identitas &amp; Progres Kelas ${escapeHtml(rep.kelasKode)}</h2>
            <p class="text-xs text-slate-600 mt-0.5">Rekap kesiapan dan ketuntasan nilai akhir semester untuk rapat dewan guru.</p>
          </div>
          <span class="px-3 py-1 rounded-full text-xs font-bold border ${rep.unenteredSubs.length === 0 && enteredCount > 0 ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-amber-100 text-amber-900 border-amber-300'} tabular-nums">
            Mapel Masuk: ${enteredCount} / ${totalEffSubs}
          </span>
        </div>

        <dl class="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div class="p-3 rounded-lg bg-[#fbf8f1] border border-[#e7dcc3]">
            <dt class="text-slate-500 font-semibold">Kelas</dt>
            <dd class="font-extrabold text-[#0f4c3a] mt-0.5">${escapeHtml(rep.kelasKode)}</dd>
          </div>
          <div class="p-3 rounded-lg bg-[#fbf8f1] border border-[#e7dcc3] sm:col-span-2">
            <dt class="text-slate-500 font-semibold">Wali Kelas</dt>
            <dd class="font-bold text-[#0f4c3a] mt-0.5 truncate">${escapeHtml(rep.waliNama)}</dd>
          </div>
          <div class="p-3 rounded-lg bg-[#fbf8f1] border border-[#e7dcc3]">
            <dt class="text-slate-500 font-semibold">Semester</dt>
            <dd class="font-bold text-[#0f4c3a] mt-0.5">${escapeHtml(rep.semester)}</dd>
          </div>
          <div class="p-3 rounded-lg bg-[#fbf8f1] border border-[#e7dcc3]">
            <dt class="text-slate-500 font-semibold">Tahun Pelajaran</dt>
            <dd class="font-bold text-[#0f4c3a] mt-0.5 tabular-nums">${escapeHtml(rep.tahun)} (KKM ${rep.kkmDefault})</dd>
          </div>
        </dl>

        ${rep.unenteredSubs.length > 0 ? `
          <div role="status" class="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
            <div class="font-bold">Catatan Guru Mapel (${rep.unenteredSubs.length} mapel belum ada nilai masuk sama sekali di kelas ini):</div>
            <div class="flex flex-wrap gap-1.5 pt-0.5">
              ${rep.unenteredSubs.map(sub => `<span class="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-900 font-semibold">${escapeHtml(sub.namaId || sub.namaArab)}</span>`).join('')}
            </div>
            <p class="text-[11px] text-amber-900/90">Mapel di atas tidak dihitung sebagai santri susulan hingga ada minimal 1 nilai dari guru pengampu.</p>
          </div>
        ` : ''}
      </div>

      <!-- KARTU RINGKASAN STATISTIK -->
      <div class="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Jumlah Santri</div>
          <div class="text-2xl font-extrabold text-[#0f4c3a] tabular-nums">${rep.totalStudents}</div>
          <div class="text-[11px] text-slate-500">Santri aktif kelas</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Selesai Ujian</div>
          <div class="text-2xl font-extrabold text-emerald-700 tabular-nums">${rep.completedCount}</div>
          <div class="text-[11px] text-slate-500">${enteredCount > 0 ? `Lengkap ${enteredCount} mapel` : 'Menunggu nilai'}</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Belum Selesai (Susulan)</div>
          <div class="text-2xl font-extrabold ${rep.susulanCount > 0 ? 'text-amber-600' : 'text-[#0f4c3a]'} tabular-nums">${rep.susulanCount}</div>
          <div class="text-[11px] text-slate-500">Ada nilai kosong</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Rata-rata &lt; KKM (${rep.kkmDefault})</div>
          <div class="text-2xl font-extrabold ${rep.avgBelowKkmCount > 0 ? 'text-rose-700' : 'text-[#0f4c3a]'} tabular-nums">${rep.avgBelowKkmCount}</div>
          <div class="text-[11px] text-slate-500">Santri perlu perhatian</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Punya Nilai &lt; KKM</div>
          <div class="text-2xl font-extrabold ${rep.anySubBelowKkmCount > 0 ? 'text-rose-700' : 'text-[#0f4c3a]'} tabular-nums">${rep.anySubBelowKkmCount}</div>
          <div class="text-[11px] text-slate-500">Santri remidi mapel</div>
        </div>
        <div class="rdp-card p-4 space-y-1 bg-[#fbf8f1]">
          <div class="text-slate-500 font-semibold">Rata-rata &amp; Tuntas</div>
          <div class="text-xl font-extrabold text-[#0f4c3a] tabular-nums">${avgLabel} <span class="text-xs font-bold text-emerald-700">(${rep.tuntasPercent}%)</span></div>
          <div class="text-[11px] text-slate-600 truncate">${rep.highest ? `Max ${rep.highest.avg.toFixed(1)} • Min ${rep.lowest.avg.toFixed(1)}` : 'Belum ada nilai'}</div>
        </div>
      </div>

      <!-- SEBARAN PREDIKAT -->
      <div class="rdp-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div class="font-bold text-[#0f4c3a]">Sebaran Predikat Rata-rata Kelas (${scoredTotal} santri ternilai):</div>
        <div class="flex flex-wrap gap-2">
          ${rep.predikatCounts.map((pc, idx) => {
            const pct = scoredTotal > 0 ? Math.round((pc.count / scoredTotal) * 100) : 0;
            const cls = idx === 4
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : (idx === 0 ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-[#fbf8f1] border-[#e7dcc3] text-[#0f4c3a]');
            return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold ${cls}"><span class="arabic-font text-sm">${escapeHtml(pc.label)}</span> <b class="tabular-nums">${pc.count}</b> <span class="opacity-75 tabular-nums">(${pct}%)</span></span>`;
          }).join('')}
        </div>
      </div>

      <!-- TABEL 1: BELUM SELESAI UJIAN (SUSULAN) -->
      <div class="rdp-card p-5 space-y-3">
        <div class="border-b border-[#e7dcc3] pb-2 flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-[#0f4c3a]">1. Santri Belum Selesai Ujian / Susulan</h3>
            <p class="text-xs text-slate-500">Santri yang masih memiliki nilai kosong pada mata pelajaran yang sudah masuk nilainya di kelas.</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${rep.susulanStudents.length > 0 ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'} tabular-nums">${rep.susulanStudents.length} santri</span>
        </div>
        <div class="rdp-table-wrap rounded-lg border border-[#e7dcc3]">
          <table class="w-full text-left border-collapse text-xs rdp-table-sticky">
            <thead>
              <tr class="bg-[#fbf8f1] border-b border-[#e7dcc3] font-bold text-[#0f4c3a]">
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-10">No</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] w-28">NISN</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3]">Nama Santri</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-24">Kosong</th>
                <th class="px-3 py-2">Detail Mapel Belum Terisi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#e7dcc3]">
              ${rep.susulanStudents.length === 0 ? `
                <tr><td colspan="5" class="px-4 py-4 text-center text-emerald-700 font-semibold">Semua santri telah menyelesaikan seluruh mapel yang masuk.</td></tr>
              ` : rep.susulanStudents.map((st, idx) => `
                <tr class="hover:bg-[#fbf8f1]">
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums">${idx + 1}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-mono">${escapeHtml(st.nisn || '-')}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-semibold text-slate-900">${escapeHtml(fmtStudentNameUpper(st.nama))}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold text-amber-800 tabular-nums">${st.missingScoredSubs.length} mapel</td>
                  <td class="px-3 py-2">
                    <div class="flex flex-wrap gap-1">
                      ${st.missingScoredSubs.map(m => `<span class="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">${escapeHtml(m.namaId)}</span>`).join('')}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- TABEL 2: RATA-RATA TOTAL < KKM DEFAULT -->
      <div class="rdp-card p-5 space-y-3">
        <div class="border-b border-[#e7dcc3] pb-2 flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-[#0f4c3a]">2. Santri dengan Nilai Rata-rata Total di Bawah KKM Default (${rep.kkmDefault})</h3>
            <p class="text-xs text-slate-500">Rata-rata terbobot jam pelajaran dibandingkan dengan KKM Default Lembaga.</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${rep.avgBelowKkmStudents.length > 0 ? 'bg-rose-100 text-rose-800 border border-rose-200' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'} tabular-nums">${rep.avgBelowKkmStudents.length} santri</span>
        </div>
        <div class="rdp-table-wrap rounded-lg border border-[#e7dcc3]">
          <table class="w-full text-left border-collapse text-xs rdp-table-sticky">
            <thead>
              <tr class="bg-[#fbf8f1] border-b border-[#e7dcc3] font-bold text-[#0f4c3a]">
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-10">No</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] w-28">NISN</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3]">Nama Santri</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-24">Rata-rata</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-24">Predikat</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-24">Selisih KKM</th>
                <th class="px-3 py-2 text-center w-32">Mapel &lt; KKM</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#e7dcc3]">
              ${rep.avgBelowKkmStudents.length === 0 ? `
                <tr><td colspan="7" class="px-4 py-4 text-center text-emerald-700 font-semibold">Tidak ada santri dengan rata-rata di bawah KKM Default (${rep.kkmDefault}).</td></tr>
              ` : rep.avgBelowKkmStudents.map((st, idx) => `
                <tr class="hover:bg-[#fbf8f1]">
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums">${idx + 1}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-mono">${escapeHtml(st.nisn || '-')}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-semibold text-slate-900">${escapeHtml(fmtStudentNameUpper(st.nama))}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold text-[#d90000] tabular-nums">${st.avg.toFixed(2)}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center arabic-font text-sm font-bold text-[#d90000]">${escapeHtml(st.predikat)}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-semibold text-rose-700 tabular-nums">${(st.avg - rep.kkmDefault).toFixed(2)}</td>
                  <td class="px-3 py-2 text-center tabular-nums font-semibold">${st.belowKkmSubs.length} mapel</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- TABEL 3: NILAI MAPEL < KKM (DETAIL NILAI & NAMA MAPEL) -->
      <div class="rdp-card p-5 space-y-3">
        <div class="border-b border-[#e7dcc3] pb-2 flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-[#0f4c3a]">3. Santri dengan Nilai Mata Pelajaran di Bawah KKM</h3>
            <p class="text-xs text-slate-500">Dievaluasi terhadap KKM efektif masing-masing mapel (KKM manual per mapel atau KKM Default ${rep.kkmDefault}).</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${rep.subBelowKkmStudents.length > 0 ? 'bg-rose-100 text-rose-800 border border-rose-200' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'} tabular-nums">${rep.subBelowKkmStudents.length} santri</span>
        </div>
        <div class="rdp-table-wrap rounded-lg border border-[#e7dcc3]">
          <table class="w-full text-left border-collapse text-xs rdp-table-sticky">
            <thead>
              <tr class="bg-[#fbf8f1] border-b border-[#e7dcc3] font-bold text-[#0f4c3a]">
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-10">No</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] w-28">NISN</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] w-56">Nama Santri</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-20">Jumlah</th>
                <th class="px-3 py-2">Detail Nilai &amp; Nama Mata Pelajaran (&lt; KKM)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#e7dcc3]">
              ${rep.subBelowKkmStudents.length === 0 ? `
                <tr><td colspan="5" class="px-4 py-4 text-center text-emerald-700 font-semibold">Seluruh nilai mata pelajaran santri telah mencapai KKM.</td></tr>
              ` : rep.subBelowKkmStudents.map((st, idx) => `
                <tr class="hover:bg-[#fbf8f1]">
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums">${idx + 1}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-mono">${escapeHtml(st.nisn || '-')}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-semibold text-slate-900">${escapeHtml(fmtStudentNameUpper(st.nama))}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold text-rose-700 tabular-nums">${st.belowKkmSubs.length} mapel</td>
                  <td class="px-3 py-2">
                    <div class="flex flex-wrap gap-1.5">
                      ${st.belowKkmSubs.map(b => `
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-900">
                          <span class="font-semibold">${escapeHtml(b.namaId)}:</span>
                          <b class="text-[#d90000] tabular-nums">${b.score}</b>
                          <span class="text-[10px] text-rose-700 tabular-nums">(KKM ${b.kkm})</span>
                        </span>
                      `).join('')}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- TABEL 4: RINGKASAN MAPEL BERMASALAH -->
      <div class="rdp-card p-5 space-y-3">
        <div class="border-b border-[#e7dcc3] pb-2 flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-[#0f4c3a]">4. Ringkasan Mata Pelajaran dengan Nilai &lt; KKM Terbanyak</h3>
            <p class="text-xs text-slate-500">Membantu pemetaan evaluasi pembelajaran per mata pelajaran pada rapat akhir semester.</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full bg-[#fbf8f1] border border-[#e7dcc3] text-xs font-semibold text-[#0f4c3a] tabular-nums">${rep.problemSubjects.length} mapel</span>
        </div>
        <div class="rdp-table-wrap rounded-lg border border-[#e7dcc3]">
          <table class="w-full text-left border-collapse text-xs rdp-table-sticky">
            <thead>
              <tr class="bg-[#fbf8f1] border-b border-[#e7dcc3] font-bold text-[#0f4c3a]">
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-10">No</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3]">Mata Pelajaran</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-28">KKM</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-36">Santri &lt; KKM</th>
                <th class="px-3 py-2 text-center w-28">Rata-rata Mapel</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#e7dcc3]">
              ${rep.problemSubjects.length === 0 ? `
                <tr><td colspan="5" class="px-4 py-4 text-center text-emerald-700 font-semibold">Tidak ada mata pelajaran dengan santri di bawah KKM.</td></tr>
              ` : rep.problemSubjects.map((ps, idx) => `
                <tr class="hover:bg-[#fbf8f1]">
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums">${idx + 1}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-semibold text-slate-900">
                    ${escapeHtml(ps.namaId)} <span class="arabic-font text-sm text-[#0f4c3a] ml-1">(${escapeHtml(ps.namaArab)})</span>
                  </td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums font-semibold">${ps.kkm}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold text-rose-700 tabular-nums">${ps.belowKkmCount} / ${ps.scoredCount} (${ps.belowKkmPct}%)</td>
                  <td class="px-3 py-2 text-center font-semibold tabular-nums">${ps.avg.toFixed(2)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAllClassesAchievementReportHtml(allRep) {
    const avgLabel = allRep.overallAvg !== null ? allRep.overallAvg.toFixed(2) : '–';
    return `
      <div class="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Total Kelas / Santri</div>
          <div class="text-2xl font-extrabold text-[#0f4c3a] tabular-nums">${allRep.totalClasses} <span class="text-sm font-bold text-slate-600">/ ${allRep.totalStudents}</span></div>
          <div class="text-[11px] text-slate-500">Semester ${escapeHtml(allRep.semester)}</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Selesai Ujian</div>
          <div class="text-2xl font-extrabold text-emerald-700 tabular-nums">${allRep.completedCount}</div>
          <div class="text-[11px] text-slate-500">Santri nilai lengkap</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Belum Selesai (Susulan)</div>
          <div class="text-2xl font-extrabold ${allRep.susulanCount > 0 ? 'text-amber-600' : 'text-[#0f4c3a]'} tabular-nums">${allRep.susulanCount}</div>
          <div class="text-[11px] text-slate-500">Ada nilai kosong</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Rata-rata &lt; KKM (${allRep.kkmDefault})</div>
          <div class="text-2xl font-extrabold ${allRep.avgBelowKkmCount > 0 ? 'text-rose-700' : 'text-[#0f4c3a]'} tabular-nums">${allRep.avgBelowKkmCount}</div>
          <div class="text-[11px] text-slate-500">Total se-madrasah</div>
        </div>
        <div class="rdp-card p-4 space-y-1">
          <div class="text-slate-500 font-semibold">Punya Nilai &lt; KKM</div>
          <div class="text-2xl font-extrabold ${allRep.anySubBelowKkmCount > 0 ? 'text-rose-700' : 'text-[#0f4c3a]'} tabular-nums">${allRep.anySubBelowKkmCount}</div>
          <div class="text-[11px] text-slate-500">Santri remidi mapel</div>
        </div>
        <div class="rdp-card p-4 space-y-1 bg-[#fbf8f1]">
          <div class="text-slate-500 font-semibold">Rata-rata &amp; Tuntas</div>
          <div class="text-xl font-extrabold text-[#0f4c3a] tabular-nums">${avgLabel} <span class="text-xs font-bold text-emerald-700">(${allRep.tuntasPercent}%)</span></div>
          <div class="text-[11px] text-slate-500">KKM Default ${allRep.kkmDefault}</div>
        </div>
      </div>

      <div class="rdp-card p-5 space-y-3">
        <div class="border-b border-[#e7dcc3] pb-2 flex items-center justify-between gap-2">
          <div>
            <h2 class="font-bold text-sm text-[#0f4c3a]">Rekap Pencapaian Per Kelas — ${escapeHtml(allRep.tahun)} (${escapeHtml(allRep.semester)})</h2>
            <p class="text-xs text-slate-500">Klik tombol <b>Detail</b> pada baris kelas untuk melihat daftar santri susulan &amp; rincian mapel di bawah KKM.</p>
          </div>
        </div>
        <div class="rdp-table-wrap rounded-lg border border-[#e7dcc3]">
          <table class="w-full text-left border-collapse text-xs rdp-table-sticky">
            <thead>
              <tr class="bg-[#fbf8f1] border-b border-[#e7dcc3] font-bold text-[#0f4c3a]">
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-10">No</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3]">Kelas</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3]">Wali Kelas</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">Mapel</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">Santri</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">Selesai</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">Susulan</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">Rata-rata</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">Avg &lt; KKM</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">Mapel &lt; KKM</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center">% Tuntas</th>
                <th class="px-3 py-2 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#e7dcc3]">
              ${allRep.classReports.length === 0 ? `
                <tr><td colspan="12" class="px-4 py-6 text-center text-slate-500 italic">Belum ada kelas terdaftar pada tahun pelajaran aktif.</td></tr>
              ` : allRep.classReports.map((rep, idx) => `
                <tr class="hover:bg-[#fbf8f1] cursor-pointer" onclick="openLaporanPencapaianClassDetail('${escapeHtml(rep.kelasKode)}')">
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums">${idx + 1}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-bold text-[#0f4c3a]">${escapeHtml(rep.kelasKode)}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3]">${escapeHtml(rep.waliNama)}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums">${rep.classScoredSubs.length}/${rep.effSubjects.length}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-semibold tabular-nums">${rep.totalStudents}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-semibold text-emerald-700 tabular-nums">${rep.completedCount}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold ${rep.susulanCount > 0 ? 'text-amber-700' : 'text-slate-600'} tabular-nums">${rep.susulanCount}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold tabular-nums">${rep.classAvg !== null ? rep.classAvg.toFixed(2) : '–'}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold ${rep.avgBelowKkmCount > 0 ? 'text-rose-700' : 'text-slate-600'} tabular-nums">${rep.avgBelowKkmCount}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold ${rep.anySubBelowKkmCount > 0 ? 'text-rose-700' : 'text-slate-600'} tabular-nums">${rep.anySubBelowKkmCount}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold text-[#0f4c3a] tabular-nums">${rep.tuntasPercent}%</td>
                  <td class="px-3 py-2 text-center">
                    <button type="button" onclick="event.stopPropagation(); openLaporanPencapaianClassDetail('${escapeHtml(rep.kelasKode)}')" class="px-2.5 py-1 rounded border border-[#136048] bg-white hover:bg-[#f0f7f4] text-[#0f4c3a] font-bold">Detail</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="rdp-card p-5 space-y-3">
        <div class="border-b border-[#e7dcc3] pb-2 flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-[#0f4c3a]">Ringkasan Mata Pelajaran dengan Nilai &lt; KKM Se-Madrasah</h3>
            <p class="text-xs text-slate-500">Urutan mapel dengan santri di bawah KKM terbanyak di seluruh kelas.</p>
          </div>
          <span class="px-2.5 py-0.5 rounded-full bg-[#fbf8f1] border border-[#e7dcc3] text-xs font-semibold text-[#0f4c3a] tabular-nums">${allRep.problemSubjects.length} mapel</span>
        </div>
        <div class="rdp-table-wrap rounded-lg border border-[#e7dcc3]">
          <table class="w-full text-left border-collapse text-xs rdp-table-sticky">
            <thead>
              <tr class="bg-[#fbf8f1] border-b border-[#e7dcc3] font-bold text-[#0f4c3a]">
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-10">No</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3]">Mata Pelajaran</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-28">KKM</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3]">Kelas Terdampak</th>
                <th class="px-3 py-2 border-r border-[#e7dcc3] text-center w-36">Santri &lt; KKM</th>
                <th class="px-3 py-2 text-center w-28">Rata-rata</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#e7dcc3]">
              ${allRep.problemSubjects.length === 0 ? `
                <tr><td colspan="6" class="px-4 py-4 text-center text-emerald-700 font-semibold">Seluruh nilai santri se-madrasah telah mencapai KKM.</td></tr>
              ` : allRep.problemSubjects.map((ps, idx) => `
                <tr class="hover:bg-[#fbf8f1]">
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums">${idx + 1}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] font-semibold text-slate-900">${escapeHtml(ps.namaId)} <span class="arabic-font text-sm text-[#0f4c3a] ml-1">(${escapeHtml(ps.namaArab)})</span></td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center tabular-nums font-semibold">${ps.kkm}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3]">${ps.classCodes.map(c => `<span class="inline-block mr-1 px-1.5 py-0.5 rounded bg-[#fbf8f1] border border-[#e7dcc3] font-semibold text-[#0f4c3a]">${escapeHtml(c)}</span>`).join('')}</td>
                  <td class="px-3 py-2 border-r border-[#e7dcc3] text-center font-bold text-rose-700 tabular-nums">${ps.belowKkmCount} / ${ps.scoredCount} (${ps.belowKkmPct}%)</td>
                  <td class="px-3 py-2 text-center font-semibold tabular-nums">${ps.avg.toFixed(2)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderLaporanPencapaianPage() {
    const { waliKelas, matchingClasses, sortedClasses } = getLaporanContext();
    const effectiveMode = waliKelas ? 'kelas' : (state.laporanPencapaianMode || 'kelas');
    const tingkats = Array.from(new Set((state.classes || []).map(c => String(c.tingkat || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

    const selectorHtml = `
      <div class="rdp-card p-4 bg-[#fbf8f1] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div class="flex flex-wrap items-center gap-3">
          ${waliKelas ? `
            <span class="px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f3e3b0] font-bold">Wali Kelas: ${escapeHtml(waliKelas)}</span>
          ` : `
            <div class="inline-flex rounded-lg border border-[#e7dcc3] bg-white p-0.5">
              <button id="btn-laporan-mode-kelas" type="button" aria-pressed="${effectiveMode === 'kelas' ? 'true' : 'false'}" onclick="setLaporanPencapaianMode('kelas')" class="px-3 py-1.5 rounded-md font-bold transition ${effectiveMode === 'kelas' ? 'bg-[#0f4c3a] text-[#f3e3b0]' : 'text-slate-600 hover:text-[#0f4c3a]'}">Per Kelas</button>
              <button id="btn-laporan-mode-semua" type="button" aria-pressed="${effectiveMode === 'semua' ? 'true' : 'false'}" onclick="setLaporanPencapaianMode('semua')" class="px-3 py-1.5 rounded-md font-bold transition ${effectiveMode === 'semua' ? 'bg-[#0f4c3a] text-[#f3e3b0]' : 'text-slate-600 hover:text-[#0f4c3a]'}">Rekap Semua Kelas</button>
            </div>
            ${effectiveMode === 'kelas' ? `
              <div class="flex flex-wrap items-center gap-2">
                <label for="sel-laporan-tingkat" class="font-semibold text-[#0f4c3a]">Tingkat:</label>
                <select id="sel-laporan-tingkat" onchange="selectLaporanPencapaianTingkat(this.value)" class="border border-[#e7dcc3] rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                  <option value="">Semua Tingkat</option>
                  ${tingkats.map(tk => `<option value="${escapeHtml(tk)}" ${state.selectedRaporTingkat === tk ? 'selected' : ''}>Kelas ${escapeHtml(tk)}</option>`).join('')}
                </select>
                <label for="sel-laporan-kelas" class="font-semibold text-[#0f4c3a] ml-1">Kelas:</label>
                <select id="sel-laporan-kelas" onchange="selectLaporanPencapaianKelas(this.value)" class="border border-[#e7dcc3] rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                  ${matchingClasses.length === 0 ? '<option value="">-- Tidak ada kelas --</option>' : matchingClasses.map(c => `<option value="${escapeHtml(c.kode)}" ${state.selectedRaporKelas === c.kode ? 'selected' : ''}>Kelas ${escapeHtml(c.kode)}</option>`).join('')}
                </select>
              </div>
            ` : ''}
          `}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="openLaporanPencapaianPrintTab(false)" class="px-3.5 py-2 rounded-lg border border-[#136048] bg-white hover:bg-emerald-50 text-[#0f4c3a] font-semibold">Pratinjau Laporan (Tab Baru)</button>
          <button type="button" ${(typeof isViewerRole === 'function' && isViewerRole()) ? 'disabled' : ''} onclick="openLaporanPencapaianPrintTab(true)" class="px-4 py-2 rounded-lg bg-[#0f4c3a] hover:bg-[#0b3b2e] text-[#f3e3b0] border-b-2 border-[#c9a227] font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">Cetak / Download PDF</button>
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (effectiveMode === 'semua' && !waliKelas) {
      const allRep = computeAllClassesAchievementReport();
      bodyHtml = renderAllClassesAchievementReportHtml(allRep);
    } else if (!state.selectedRaporKelas || sortedClasses.length === 0) {
      bodyHtml = `<div class="rdp-card p-6 text-xs text-slate-500 italic">Belum ada kelas aktif yang dapat ditampilkan pada tahun pelajaran ini.</div>`;
    } else {
      const rep = computeClassAchievementReport(state.selectedRaporKelas);
      bodyHtml = renderClassAchievementReportHtml(rep);
    }

    return `
      <div class="space-y-4">
        ${renderPageHeader(
          `Laporan Pencapaian Santri${waliKelas ? ` — Kelas ${waliKelas}` : ''}`,
          'Ringkasan ketuntasan nilai, santri susulan, dan evaluasi mapel untuk bahan rapat akhir semester.',
          `<button type="button" onclick="refreshStateFromServer(true).then(ok => { if (ok) showToast('Data laporan pencapaian diperbarui'); else if (state.authUser) showToast('Gagal memuat data dari server'); })" class="px-3 py-2 rounded-lg border border-[#136048] bg-white text-[#0f4c3a] hover:bg-emerald-50 text-xs font-semibold">Refresh Data</button>`
        )}
        ${selectorHtml}
        ${bodyHtml}
      </div>
    `;
  }

  function formatTanggalIndoLocal(isoStr) {
    if (typeof formatTanggalIndo === 'function') return formatTanggalIndo(isoStr);
    if (!isoStr) return '20 Desember 2025';
    const parts = String(isoStr).split('-');
    if (parts.length !== 3) return isoStr;
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
    return `${Number(parts[2])} ${months[mIdx]} ${parts[0]}`;
  }

  function openLaporanPencapaianPrintTab(autoPrint = false) {
    if (autoPrint && typeof guardViewerDownload === 'function' && guardViewerDownload('Cetak PDF Laporan Pencapaian')) {
      return;
    }
    const { waliKelas } = getLaporanContext();
    const effectiveMode = waliKelas ? 'kelas' : (state.laporanPencapaianMode || 'kelas');
    if (effectiveMode === 'kelas' && !state.selectedRaporKelas) {
      showToast('Pilih kelas terlebih dahulu untuk mencetak laporan.');
      return;
    }

    const win = window.open('', '_blank');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk membuka laporan pencapaian.');
      return;
    }

    const m = state.pesantren;
    const tglIndo = formatTanggalIndoLocal(m.tanggalIso);
    let titleStr = '';
    let contentHtml = '';

    if (effectiveMode === 'semua' && !waliKelas) {
      const allRep = computeAllClassesAchievementReport();
      titleStr = `Rekap_Laporan_Pencapaian_${m.tahun.replace('/', '_')}_${m.semester}`;
      contentHtml = `
        <div class="text-center mb-3">
          <h2 class="text-sm font-bold uppercase underline underline-offset-4">REKAPITULASI PENCAPAIAN SANTRI SEMUA KELAS</h2>
          <div class="text-xs font-semibold uppercase mt-0.5">RAPAT AKHIR SEMESTER ${escapeHtml(m.semester)} — TAHUN PELAJARAN ${escapeHtml(m.tahun)}</div>
        </div>

        <table class="lap-table w-full border-collapse text-[11px] mb-3">
          <tr class="bg-slate-100 font-bold text-center">
            <td>Total Kelas</td><td>Total Santri</td><td>Selesai Ujian</td><td>Susulan</td><td>Rata-rata &lt; KKM (${allRep.kkmDefault})</td><td>Punya Mapel &lt; KKM</td><td>Rata-rata Madrasah (% Tuntas)</td>
          </tr>
          <tr class="text-center font-bold">
            <td>${allRep.totalClasses}</td>
            <td>${allRep.totalStudents}</td>
            <td>${allRep.completedCount}</td>
            <td>${allRep.susulanCount}</td>
            <td>${allRep.avgBelowKkmCount}</td>
            <td>${allRep.anySubBelowKkmCount}</td>
            <td>${allRep.overallAvg !== null ? allRep.overallAvg.toFixed(2) : '–'} (${allRep.tuntasPercent}%)</td>
          </tr>
        </table>

        <div class="text-xs font-bold uppercase mb-1">A. Rekapitulasi Per Kelas</div>
        <table class="lap-table w-full border-collapse text-[11px] mb-3">
          <thead>
            <tr class="bg-slate-100 font-bold text-center">
              <th class="w-8">No</th><th class="text-left">Kelas</th><th class="text-left">Wali Kelas</th><th>Mapel</th><th>Santri</th><th>Selesai</th><th>Susulan</th><th>Rata-rata</th><th>Avg &lt; KKM</th><th>Mapel &lt; KKM</th><th>% Tuntas</th>
            </tr>
          </thead>
          <tbody>
            ${allRep.classReports.length === 0 ? '<tr><td colspan="11" class="text-center italic">Belum ada kelas terdaftar.</td></tr>' : allRep.classReports.map((r, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td class="font-bold">${escapeHtml(r.kelasKode)}</td>
                <td>${escapeHtml(r.waliNama)}</td>
                <td class="text-center">${r.classScoredSubs.length}/${r.effSubjects.length}</td>
                <td class="text-center">${r.totalStudents}</td>
                <td class="text-center">${r.completedCount}</td>
                <td class="text-center">${r.susulanCount}</td>
                <td class="text-center font-bold">${r.classAvg !== null ? r.classAvg.toFixed(2) : '–'}</td>
                <td class="text-center">${r.avgBelowKkmCount}</td>
                <td class="text-center">${r.anySubBelowKkmCount}</td>
                <td class="text-center font-bold">${r.tuntasPercent}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="text-xs font-bold uppercase mb-1">B. Ringkasan Mata Pelajaran dengan Nilai &lt; KKM Se-Madrasah</div>
        <table class="lap-table w-full border-collapse text-[11px] mb-4">
          <thead>
            <tr class="bg-slate-100 font-bold text-center">
              <th class="w-8">No</th><th class="text-left">Mata Pelajaran</th><th class="w-20">KKM</th><th class="text-left">Kelas Terdampak</th><th class="w-28">Santri &lt; KKM</th><th class="w-20">Rata-rata</th>
            </tr>
          </thead>
          <tbody>
            ${allRep.problemSubjects.length === 0 ? '<tr><td colspan="6" class="text-center italic">Seluruh nilai santri se-madrasah telah mencapai KKM.</td></tr>' : allRep.problemSubjects.map((ps, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td class="font-semibold">${escapeHtml(ps.namaId)}</td>
                <td class="text-center">${ps.kkm}</td>
                <td>${escapeHtml(ps.classCodes.join(', '))}</td>
                <td class="text-center font-bold">${ps.belowKkmCount}/${ps.scoredCount} (${ps.belowKkmPct}%)</td>
                <td class="text-center">${ps.avg.toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="mt-5 flex justify-end text-xs">
          <div class="w-64 text-left leading-snug">
            <div>Kebarongan, ${escapeHtml(tglIndo)}</div>
            <div class="font-bold mt-1">Kepala Madrasah,</div>
            <div class="h-14"></div>
            <div class="font-bold underline">${escapeHtml(m.kepala)}</div>
          </div>
        </div>
      `;
    } else {
      const rep = computeClassAchievementReport(state.selectedRaporKelas);
      titleStr = `Laporan_Pencapaian_${rep.kelasKode}_${m.tahun.replace('/', '_')}_${m.semester}`;
      contentHtml = `
        <div class="text-center mb-3">
          <h2 class="text-sm font-bold uppercase underline underline-offset-4">LAPORAN PENCAPAIAN SANTRI — RAPAT AKHIR SEMESTER</h2>
          <div class="text-xs font-semibold uppercase mt-0.5">SEMESTER ${escapeHtml(rep.semester)} — TAHUN PELAJARAN ${escapeHtml(rep.tahun)}</div>
        </div>

        <table class="text-[11px] w-full mb-2.5">
          <tr>
            <td class="font-semibold w-28">Kelas</td><td class="w-3">:</td><td class="font-bold w-48">${escapeHtml(rep.kelasKode)}</td>
            <td class="font-semibold w-32">Semester / Tahun</td><td class="w-3">:</td><td class="font-bold">${escapeHtml(rep.semester)} / ${escapeHtml(rep.tahun)}</td>
          </tr>
          <tr>
            <td class="font-semibold">Wali Kelas</td><td>:</td><td class="font-bold">${escapeHtml(rep.waliNama)}</td>
            <td class="font-semibold">KKM Default / Mapel</td><td>:</td><td class="font-bold">${rep.kkmDefault} (${rep.classScoredSubs.length}/${rep.effSubjects.length} mapel masuk)</td>
          </tr>
        </table>

        <table class="lap-table w-full border-collapse text-[11px] mb-3">
          <tr class="bg-slate-100 font-bold text-center">
            <td>Jumlah Santri</td><td>Selesai Ujian</td><td>Belum Selesai (Susulan)</td><td>Rata-rata &lt; KKM (${rep.kkmDefault})</td><td>Punya Mapel &lt; KKM</td><td>Rata-rata Kelas (% Tuntas)</td>
          </tr>
          <tr class="text-center font-bold">
            <td>${rep.totalStudents}</td>
            <td>${rep.completedCount}</td>
            <td>${rep.susulanCount}</td>
            <td>${rep.avgBelowKkmCount}</td>
            <td>${rep.anySubBelowKkmCount}</td>
            <td>${rep.classAvg !== null ? rep.classAvg.toFixed(2) : '–'} (${rep.tuntasPercent}%)</td>
          </tr>
        </table>

        <div class="text-xs font-bold uppercase mb-1">1. Santri Belum Selesai Ujian / Susulan (${rep.susulanStudents.length} santri)</div>
        <table class="lap-table w-full border-collapse text-[11px] mb-3">
          <thead>
            <tr class="bg-slate-100 font-bold text-center">
              <th class="w-8">No</th><th class="w-24">NISN</th><th class="text-left w-48">Nama Santri</th><th class="w-16">Kosong</th><th class="text-left">Detail Mapel Belum Terisi</th>
            </tr>
          </thead>
          <tbody>
            ${rep.susulanStudents.length === 0 ? '<tr><td colspan="5" class="text-center italic">Seluruh santri telah menyelesaikan seluruh mata pelajaran yang masuk.</td></tr>' : rep.susulanStudents.map((st, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td class="font-mono">${escapeHtml(st.nisn || '-')}</td>
                <td class="font-semibold">${escapeHtml(fmtStudentNameUpper(st.nama))}</td>
                <td class="text-center font-bold">${st.missingScoredSubs.length}</td>
                <td>${escapeHtml(st.missingScoredSubs.map(x => x.namaId).join(', '))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="text-xs font-bold uppercase mb-1">2. Santri dengan Nilai Rata-rata Total di Bawah KKM Default ${rep.kkmDefault} (${rep.avgBelowKkmStudents.length} santri)</div>
        <table class="lap-table w-full border-collapse text-[11px] mb-3">
          <thead>
            <tr class="bg-slate-100 font-bold text-center">
              <th class="w-8">No</th><th class="w-24">NISN</th><th class="text-left">Nama Santri</th><th class="w-20">Rata-rata</th><th class="w-20">Predikat</th><th class="w-20">Selisih</th><th class="w-24">Mapel &lt; KKM</th>
            </tr>
          </thead>
          <tbody>
            ${rep.avgBelowKkmStudents.length === 0 ? `<tr><td colspan="7" class="text-center italic">Tidak ada santri dengan rata-rata total di bawah KKM Default (${rep.kkmDefault}).</td></tr>` : rep.avgBelowKkmStudents.map((st, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td class="font-mono">${escapeHtml(st.nisn || '-')}</td>
                <td class="font-semibold">${escapeHtml(fmtStudentNameUpper(st.nama))}</td>
                <td class="text-center font-bold">${st.avg.toFixed(2)}</td>
                <td class="text-center arabic-font text-sm">${escapeHtml(st.predikat)}</td>
                <td class="text-center">${(st.avg - rep.kkmDefault).toFixed(2)}</td>
                <td class="text-center">${st.belowKkmSubs.length} mapel</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="text-xs font-bold uppercase mb-1">3. Santri dengan Nilai Mata Pelajaran di Bawah KKM (${rep.subBelowKkmStudents.length} santri)</div>
        <table class="lap-table w-full border-collapse text-[11px] mb-3">
          <thead>
            <tr class="bg-slate-100 font-bold text-center">
              <th class="w-8">No</th><th class="w-24">NISN</th><th class="text-left w-48">Nama Santri</th><th class="w-16">Jml</th><th class="text-left">Detail Nilai &amp; Nama Mapel (&lt; KKM)</th>
            </tr>
          </thead>
          <tbody>
            ${rep.subBelowKkmStudents.length === 0 ? '<tr><td colspan="5" class="text-center italic">Seluruh nilai mata pelajaran santri telah mencapai KKM.</td></tr>' : rep.subBelowKkmStudents.map((st, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td class="font-mono">${escapeHtml(st.nisn || '-')}</td>
                <td class="font-semibold">${escapeHtml(fmtStudentNameUpper(st.nama))}</td>
                <td class="text-center font-bold">${st.belowKkmSubs.length}</td>
                <td>${escapeHtml(st.belowKkmSubs.map(b => `${b.namaId}: ${b.score} (KKM ${b.kkm})`).join('; '))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="text-xs font-bold uppercase mb-1">4. Ringkasan Mata Pelajaran dengan Nilai &lt; KKM</div>
        <table class="lap-table w-full border-collapse text-[11px] mb-4">
          <thead>
            <tr class="bg-slate-100 font-bold text-center">
              <th class="w-8">No</th><th class="text-left">Mata Pelajaran</th><th class="w-24">KKM</th><th class="w-32">Santri &lt; KKM</th><th class="w-24">Rata-rata</th>
            </tr>
          </thead>
          <tbody>
            ${rep.problemSubjects.length === 0 ? '<tr><td colspan="5" class="text-center italic">Tidak ada mata pelajaran dengan nilai santri di bawah KKM.</td></tr>' : rep.problemSubjects.map((ps, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td class="font-semibold">${escapeHtml(ps.namaId)}</td>
                <td class="text-center">${ps.kkm}</td>
                <td class="text-center font-bold">${ps.belowKkmCount}/${ps.scoredCount} (${ps.belowKkmPct}%)</td>
                <td class="text-center">${ps.avg.toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="mt-5 grid grid-cols-2 gap-6 text-xs">
          <div class="text-center leading-snug">
            <div>Mengetahui,</div>
            <div class="font-bold">Kepala Madrasah</div>
            <div class="h-14"></div>
            <div class="font-bold underline">${escapeHtml(m.kepala)}</div>
          </div>
          <div class="text-center leading-snug">
            <div>Kebarongan, ${escapeHtml(tglIndo)}</div>
            <div class="font-bold">Wali Kelas ${escapeHtml(rep.kelasKode)}</div>
            <div class="h-14"></div>
            <div class="font-bold underline">${escapeHtml(rep.waliNama)}</div>
          </div>
        </div>
      `;
    }

    const docHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  ${buildPrintHeadHtml(titleStr)}
  <style>
    @page { size: A4 portrait; margin: 1cm 1.4cm; }
    @media print {
      .no-print { display: none !important; }
      html, body { background: #fff !important; color: #000 !important; margin: 0 !important; padding: 0 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      #laporan-sheet { border: none !important; box-shadow: none !important; max-width: 100% !important; width: 100% !important; padding: 0 !important; margin: 0 !important; }
    }
    .lap-table, .lap-table th, .lap-table td { border: 1pt solid #000 !important; padding: 4px 7px; line-height: 1.3; }
    .arabic-font { font-family: "Amiri", "Noto Naskh Arabic", "Traditional Arabic", "Scheherazade New", serif; }
  </style>
</head>
<body class="bg-[#f7f3ea] text-slate-900 min-h-screen py-4">
  <div class="no-print max-w-[210mm] mx-auto mb-4 bg-white border border-[#e7dcc3] rounded-lg shadow-sm px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
    <div class="font-bold text-[#0f4c3a]">Laporan Pencapaian Santri — Rapat Akhir Semester</div>
    <div class="flex items-center gap-2">
      ${(typeof isViewerRole === 'function' && isViewerRole())
        ? `<span class="px-3 py-1.5 rounded bg-sky-100 text-sky-900 border border-sky-300 font-bold">Mode Demo Publik — Cetak PDF Nonaktif</span>`
        : `<button onclick="window.print()" class="px-4 py-1.5 rounded bg-[#136048] hover:bg-[#0b3b2e] text-white font-semibold shadow-sm">Download / Cetak PDF</button>`}
      <button onclick="window.close()" class="px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold">Tutup Tab</button>
    </div>
  </div>
  <div id="laporan-sheet" class="relative overflow-hidden bg-white rounded border border-slate-300 shadow-sm p-6 max-w-[210mm] mx-auto text-slate-900">
    ${renderWatermarkOverlay(m)}
    <div class="relative z-10">
      <div class="border-b-4 border-double border-slate-900 pb-2.5 mb-3 flex items-center justify-between gap-4">
        <div class="w-16 h-16 flex items-center justify-center flex-shrink-0">
          ${isSafeImageDataUrl(m.logoDataUrl) ? `<img src="${escapeHtml(m.logoDataUrl)}" alt="Logo Pesantren" class="max-h-16 max-w-16 object-contain" />` : `<div class="w-14 h-14 rounded-full border-2 border-emerald-800 flex items-center justify-center font-bold text-xs text-emerald-800">RDP</div>`}
        </div>
        <div class="text-center flex-1">
          <div class="arabic-font text-2xl font-bold leading-none" dir="rtl">${escapeHtml(m.namaArab)}</div>
          <div class="text-sm font-bold uppercase tracking-wider text-slate-900 mt-1">${escapeHtml(m.nama)}</div>
          <div class="text-[11px] text-slate-600">${escapeHtml(m.alamat)} • NSPP: ${escapeHtml(m.nspp)} • NPSN: ${escapeHtml(m.npsn)}</div>
        </div>
        <div class="w-16"></div>
      </div>
      ${contentHtml}
    </div>
  </div>
  ${autoPrint ? `<script>window.addEventListener('load', () => { const ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve(); Promise.race([ready, new Promise(r => setTimeout(r, 1200))]).then(() => setTimeout(() => { try { window.focus(); window.print(); } catch (_) {} }, 150)); });<\/script>` : ''}
</body>
</html>`;

    win.document.open();
    win.document.write(docHtml);
    win.document.close();
  }

  root.computeClassAchievementReport = computeClassAchievementReport;
  root.computeAllClassesAchievementReport = computeAllClassesAchievementReport;
  root.setLaporanPencapaianMode = setLaporanPencapaianMode;
  root.selectLaporanPencapaianTingkat = selectLaporanPencapaianTingkat;
  root.selectLaporanPencapaianKelas = selectLaporanPencapaianKelas;
  root.openLaporanPencapaianClassDetail = openLaporanPencapaianClassDetail;
  root.renderLaporanPencapaianPage = renderLaporanPencapaianPage;
  root.openLaporanPencapaianPrintTab = openLaporanPencapaianPrintTab;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      computeClassAchievementReport,
      computeAllClassesAchievementReport
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
