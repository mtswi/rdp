// ===================== DAFTAR PENGAMBILAN RAPOR =====================
(function (root) {
  function escLocal(val) {
    if (typeof escapeHtml === 'function') return escapeHtml(val);
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtUpperLocal(name) {
    if (typeof formatStudentNameUpper === 'function') return formatStudentNameUpper(name);
    return String(name ?? '').trim().toUpperCase();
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

  function formatTanggalIndoLocal(isoStr) {
    if (typeof formatTanggalIndo === 'function') return formatTanggalIndo(isoStr);
    if (!isoStr) return '20 Desember 2025';
    const parts = String(isoStr).split('-');
    if (parts.length !== 3) return isoStr;
    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
    return `${Number(parts[2])} ${months[mIdx]} ${parts[0]}`;
  }

  function safeLogoUrlLocal(url) {
    if (typeof isSafeImageDataUrl === 'function') return isSafeImageDataUrl(url);
    return typeof url === 'string' && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(url);
  }

  function watermarkHtmlLocal(m, bakedWm) {
    if (typeof renderWatermarkOverlay === 'function') return renderWatermarkOverlay(m, 1, bakedWm);
    return '';
  }

  function getPengambilanClassContext() {
    const waliKelas = typeof getWaliKelasKode === 'function' ? getWaliKelasKode() : null;
    const sortedClasses = sortClassesLocal(state.classes || []);
    if (waliKelas) {
      state.selectedRaporKelas = waliKelas;
      state.selectedRaporTingkat = typeof getKelasTingkat === 'function' ? getKelasTingkat(waliKelas) : '';
    } else {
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

  function selectPengambilanTingkat(tk) {
    state.selectedRaporTingkat = tk || '';
    const matching = tk
      ? sortClassesLocal((state.classes || []).filter(c => c.tingkat === tk))
      : sortClassesLocal(state.classes || []);
    state.selectedRaporKelas = matching[0] ? matching[0].kode : '';
    renderPage();
  }

  function selectPengambilanKelas(kode) {
    state.selectedRaporKelas = kode || '';
    renderPage();
  }

  function buildDaftarPengambilanSheetHtml(kelasKode, ctx = null, printAssets = null, isLastSheet = true) {
    const src = ctx || (typeof state !== 'undefined' ? state : {});
    const m = src.pesantren || {};
    const classes = src.classes || [];
    const teachers = src.teachers || [];
    const students = src.students || [];

    const clsObj = classes.find(c => c.kode === kelasKode) || null;
    const wali = clsObj && clsObj.waliId
      ? teachers.find(t => t.id === clsObj.waliId)
      : teachers.find(t => t.waliKelas === kelasKode);
    const waliNama = wali ? (wali.nama || wali.namaArab || '-') : '-';
    const classStudents = students
      .filter(s => s.kelas === kelasKode)
      .sort((a, b) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' }));

    const tglIndo = formatTanggalIndoLocal(m.tanggalIso);
    const logoSrc = (printAssets && printAssets.bakedLogoUrl)
      ? printAssets.bakedLogoUrl
      : (safeLogoUrlLocal(m.logoDataUrl) ? m.logoDataUrl : null);
    const bakedWm = printAssets ? printAssets.bakedWatermarkUrl : null;
    const semesterLabel = m.semester || 'Ganjil';
    const tahunLabel = m.tahun || '2026/2027';

    const rowsHtml = classStudents.length === 0
      ? `<tr><td colspan="6" class="text-center italic py-4 text-slate-500">Belum ada data santri di kelas ${escLocal(kelasKode)}.</td></tr>`
      : classStudents.map((st, idx) => {
          const no = idx + 1;
          const isEven = no % 2 === 0;
          const sigCell = `<td class="pengambilan-sig-cell align-top text-[10.5px] text-slate-500 ${isEven ? 'text-left pl-16' : 'text-left pl-2'}">${no}.</td>`;
          return `
            <tr class="pengambilan-row">
              <td class="text-center tabular-nums">${no}</td>
              <td class="text-left font-semibold text-slate-900">${escLocal(fmtUpperLocal(st.nama))}</td>
              <td></td>
              ${sigCell}
              <td></td>
              ${sigCell}
            </tr>
          `;
        }).join('');

    return `
      <div class="pengambilan-sheet relative overflow-hidden bg-white rounded border border-slate-300 shadow-sm p-6 max-w-[210mm] mx-auto text-slate-900${isLastSheet ? '' : ' mb-6 pengambilan-page-break'}">
        ${watermarkHtmlLocal(m, bakedWm)}
        <div class="pengambilan-sheet-inner relative z-10">
          <!-- KOP SURAT RESMI -->
          <div class="border-b-2 border-slate-900 pb-2 mb-3 flex items-center justify-between gap-3">
            <div class="w-20 h-20 flex items-center justify-center flex-shrink-0">
              ${logoSrc
                ? `<img src="${escLocal(logoSrc)}" alt="Logo Pesantren" class="max-h-20 max-w-20 object-contain" />`
                : `<div class="w-16 h-16 rounded-full border-2 border-emerald-800 flex items-center justify-center font-bold text-xs text-emerald-800">RDP</div>`}
            </div>
            <div class="text-center flex-1">
              <div class="arabic-font text-[25px] font-bold leading-none" dir="rtl">${escLocal(m.namaArab || '')}</div>
              <div class="text-[12.5px] font-sans font-bold uppercase tracking-wider text-slate-800 mt-0.5">${escLocal(m.nama || '')}</div>
              <div class="text-[11px] font-sans text-slate-600 leading-tight">${escLocal(m.alamat || '')}${m.nspp ? ` • NSPP: ${escLocal(m.nspp)}` : ''}${m.npsn ? ` • NPSN: ${escLocal(m.npsn)}` : ''}</div>
            </div>
            <div class="w-20 flex-shrink-0"></div>
          </div>

          <div class="text-center mb-3">
            <h2 class="text-base font-bold uppercase tracking-wide underline underline-offset-4">DAFTAR PENGAMBILAN RAPOR</h2>
            <div class="text-xs font-semibold uppercase mt-0.5">SEMESTER ${escLocal(semesterLabel)} — TAHUN PELAJARAN ${escLocal(tahunLabel)}</div>
          </div>

          <!-- IDENTITAS KELAS -->
          <div class="mb-3 px-3 py-2 rounded border border-slate-800 text-xs bg-slate-50/70">
            <table class="pengambilan-meta-table w-full border-collapse">
              <tr>
                <td class="py-0.5 pr-2 font-semibold w-24 whitespace-nowrap">Kelas</td>
                <td class="py-0.5 pr-2 w-3">:</td>
                <td class="py-0.5 pr-4 font-bold">Kelas ${escLocal(kelasKode)}</td>
                <td class="py-0.5 pr-2 font-semibold w-28 whitespace-nowrap">Tahun Pelajaran</td>
                <td class="py-0.5 pr-2 w-3">:</td>
                <td class="py-0.5 font-bold">${escLocal(tahunLabel)}</td>
              </tr>
              <tr>
                <td class="py-0.5 pr-2 font-semibold whitespace-nowrap">Wali Kelas</td>
                <td class="py-0.5 pr-2">:</td>
                <td class="py-0.5 pr-4 font-bold">${escLocal(waliNama)}</td>
                <td class="py-0.5 pr-2 font-semibold whitespace-nowrap">Semester</td>
                <td class="py-0.5 pr-2">:</td>
                <td class="py-0.5 font-bold">${escLocal(semesterLabel)} (${classStudents.length} santri)</td>
              </tr>
            </table>
          </div>

          <!-- TABEL PENGAMBILAN & PENGEMBALIAN RAPOR -->
          <table class="pengambilan-table w-full border-collapse text-[11.5px]">
            <colgroup>
              <col style="width: 6%;" />
              <col style="width: 32%;" />
              <col style="width: 15%;" />
              <col style="width: 16%;" />
              <col style="width: 15%;" />
              <col style="width: 16%;" />
            </colgroup>
            <thead>
              <tr class="bg-slate-100 font-bold text-center">
                <th class="border border-slate-800 px-1.5 py-2">No</th>
                <th class="border border-slate-800 px-2 py-2 text-left">Nama</th>
                <th class="border border-slate-800 px-1.5 py-2 leading-tight">Tanggal Pengambilan</th>
                <th class="border border-slate-800 px-1.5 py-2">Tanda Tangan</th>
                <th class="border border-slate-800 px-1.5 py-2 leading-tight">Tanggal Pengembalian</th>
                <th class="border border-slate-800 px-1.5 py-2">Tanda Tangan</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <!-- TANDA TANGAN WALI KELAS -->
          <div class="pengambilan-sign-block mt-6 flex justify-end text-xs">
            <div class="w-64 text-center leading-snug">
              <div>Kebarongan, ${escLocal(tglIndo)}</div>
              <div class="font-bold mt-0.5">Wali Kelas ${escLocal(kelasKode)},</div>
              <div class="pengambilan-sign-space h-14"></div>
              ${wali && (wali.nama || wali.namaArab)
                ? `<div class="font-bold underline">${escLocal(waliNama)}</div>`
                : `<div class="font-semibold">( ................................ )</div>`}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderPengambilanRaporPage() {
    const { waliKelas, matchingClasses, sortedClasses } = getPengambilanClassContext();
    const tingkats = Array.from(new Set((state.classes || []).map(c => String(c.tingkat || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
    const selectedKode = state.selectedRaporKelas || '';
    const hasSelected = Boolean(selectedKode) && sortedClasses.length > 0;
    const semLabel = (state.pesantren && state.pesantren.semester) || 'Ganjil';
    const thnLabel = (state.pesantren && state.pesantren.tahun) || '2026/2027';
    const isViewer = typeof isViewerRole === 'function' && isViewerRole();

    return `
      <div class="space-y-4">
        ${renderPageHeader(
          `Daftar Pengambilan Rapor${waliKelas ? ` — Kelas ${waliKelas}` : ''}`,
          `Formulir cetak serah-terima pengambilan dan pengembalian rapor untuk Semester ${escapeHtml(semLabel)} (${escapeHtml(thnLabel)}).`,
          `<button type="button" onclick="refreshStateFromServer(true).then(ok => { if (ok) showToast('Data daftar pengambilan rapor diperbarui'); else if (state.authUser) showToast('Gagal memuat data dari server'); })" class="px-3 py-2 rounded-lg border border-[#136048] bg-white text-[#0f4c3a] hover:bg-emerald-50 text-xs font-semibold">Refresh Data</button>`
        )}

        <div class="no-print rdp-card p-4 bg-[#fbf8f1] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            ${waliKelas ? `
              <span class="px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f3e3b0] font-bold">Wali Kelas: Kelas ${escapeHtml(waliKelas)}</span>
            ` : `
              <label for="sel-pengambilan-tingkat" class="font-semibold text-[#0f4c3a]">Tingkat:</label>
              <select id="sel-pengambilan-tingkat" onchange="selectPengambilanTingkat(this.value)" class="border border-[#e7dcc3] rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                <option value="">Semua Tingkat</option>
                ${tingkats.map(tk => `<option value="${escapeHtml(tk)}" ${state.selectedRaporTingkat === tk ? 'selected' : ''}>Kelas ${escapeHtml(tk)}</option>`).join('')}
              </select>
              <label for="sel-pengambilan-kelas" class="font-semibold text-[#0f4c3a] ml-1">Kelas:</label>
              <select id="sel-pengambilan-kelas" onchange="selectPengambilanKelas(this.value)" class="border border-[#e7dcc3] rounded-lg px-2.5 py-1.5 bg-white font-semibold">
                ${matchingClasses.length === 0 ? '<option value="">-- Tidak ada kelas --</option>' : matchingClasses.map(c => `<option value="${escapeHtml(c.kode)}" ${selectedKode === c.kode ? 'selected' : ''}>Kelas ${escapeHtml(c.kode)}</option>`).join('')}
              </select>
            `}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${!waliKelas && sortedClasses.length > 0 ? `
              <button id="btn-pengambilan-print-all" type="button" ${isViewer ? 'disabled' : ''} onclick="openDaftarPengambilanRaporTab(false, true)" class="px-3.5 py-2 rounded-lg border border-[#a07d18] bg-white hover:bg-[#fbf8f1] text-[#0f4c3a] font-semibold disabled:opacity-40 disabled:cursor-not-allowed">
                Pratinjau Semua Kelas (${sortedClasses.length})
              </button>
            ` : ''}
            <button id="btn-pengambilan-preview" type="button" ${hasSelected ? '' : 'disabled'} onclick="openDaftarPengambilanRaporTab(false, false)" class="px-3.5 py-2 rounded-lg border border-[#136048] bg-white hover:bg-emerald-50 text-[#0f4c3a] font-semibold disabled:opacity-40">
              Pratinjau Cetak (Tab Baru)
            </button>
            <button id="btn-pengambilan-print" type="button" ${hasSelected && !isViewer ? '' : 'disabled'} onclick="openDaftarPengambilanRaporTab(true, false)" class="px-4 py-2 rounded-lg bg-[#0f4c3a] hover:bg-[#0b3b2e] text-[#f3e3b0] border-b-2 border-[#c9a227] font-bold shadow-sm disabled:opacity-40 disabled:cursor-not-allowed">
              Cetak / Download PDF
            </button>
          </div>
        </div>

        <div class="p-4 bg-[#f7f3ea]/60 rounded-xl border border-[#e7dcc3] overflow-x-auto">
          ${!hasSelected
            ? `<div role="status" class="rdp-card p-8 text-center text-xs text-slate-500 italic">Silakan pilih Tingkat dan Kelas terlebih dahulu untuk menampilkan Daftar Pengambilan Rapor.</div>`
            : `<style>
                .pengambilan-table th, .pengambilan-table td { border: 1px solid #1e293b; padding: 6px 8px; }
                .pengambilan-row td { height: 32px; vertical-align: middle; }
                .pengambilan-row td.pengambilan-sig-cell { vertical-align: top; padding-top: 4px; }
              </style>
              ${buildDaftarPengambilanSheetHtml(selectedKode, null, null, true)}`}
        </div>
      </div>
    `;
  }

  async function openDaftarPengambilanRaporTab(autoPrint = false, printAllClasses = false) {
    if ((autoPrint || printAllClasses) && typeof guardViewerDownload === 'function' && guardViewerDownload('Cetak / Pratinjau Massal Pengambilan Rapor')) {
      return;
    }
    const { waliKelas, sortedClasses } = getPengambilanClassContext();
    const isAll = Boolean(printAllClasses) && !waliKelas;
    const targetClasses = isAll
      ? sortedClasses.map(c => c.kode)
      : (state.selectedRaporKelas ? [state.selectedRaporKelas] : []);

    if (targetClasses.length === 0) {
      showToast('Pilih kelas terlebih dahulu untuk mencetak Daftar Pengambilan Rapor.');
      return;
    }

    const win = window.open('', '_blank');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk membuka Daftar Pengambilan Rapor.');
      return;
    }

    const m = state.pesantren || {};
    const printAssets = { bakedLogoUrl: null, bakedWatermarkUrl: null };
    try {
      if (typeof compressImageDataUrl === 'function' && safeLogoUrlLocal(m.logoDataUrl)) {
        printAssets.bakedLogoUrl = await compressImageDataUrl(m.logoDataUrl, { maxDim: 240, quality: 0.88, flattenWhite: true });
      }
      const wmType = m.watermarkType || 'logo';
      if (wmType === 'logo' && safeLogoUrlLocal(m.logoDataUrl) && typeof compressImageDataUrl === 'function') {
        printAssets.bakedWatermarkUrl = await compressImageDataUrl(m.logoDataUrl, {
          maxDim: 420,
          quality: 0.72,
          grayscale: (m.watermarkColor || 'color') === 'grayscale',
          opacity: Number(m.watermarkOpacity ?? 0.08),
          flattenWhite: true
        });
      } else if (wmType === 'image' && safeLogoUrlLocal(m.watermarkDataUrl) && typeof compressImageDataUrl === 'function') {
        printAssets.bakedWatermarkUrl = await compressImageDataUrl(m.watermarkDataUrl, {
          maxDim: 420,
          quality: 0.72,
          grayscale: (m.watermarkColor || 'color') === 'grayscale',
          opacity: Number(m.watermarkOpacity ?? 0.08),
          flattenWhite: true
        });
      } else if (wmType === 'text' && typeof bakeTextWatermarkDataUrl === 'function') {
        printAssets.bakedWatermarkUrl = await bakeTextWatermarkDataUrl(m);
      }
    } catch (_) { /* fallback ke aset mentah */ }

    if (targetClasses.length > 1 && typeof createPrintBlobUrlIfPossible === 'function') {
      if (printAssets.bakedLogoUrl) printAssets.bakedLogoUrl = createPrintBlobUrlIfPossible(printAssets.bakedLogoUrl);
      if (printAssets.bakedWatermarkUrl) printAssets.bakedWatermarkUrl = createPrintBlobUrlIfPossible(printAssets.bakedWatermarkUrl);
    }

    const sheetsHtml = targetClasses.map((kode, idx) =>
      buildDaftarPengambilanSheetHtml(kode, null, printAssets, idx === targetClasses.length - 1)
    ).join('\n');

    const safeTahun = String(m.tahun || '2026_2027').replace(/[^0-9A-Za-z]/g, '_');
    const safeSem = String(m.semester || 'Ganjil').replace(/[^0-9A-Za-z]/g, '_');
    const titleStr = isAll
      ? `Daftar_Pengambilan_Rapor_Semua_Kelas_${safeTahun}_${safeSem}`
      : `Daftar_Pengambilan_Rapor_${String(targetClasses[0]).replace(/\s+/g, '_')}_${safeTahun}_${safeSem}`;

    const docHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  ${buildPrintHeadHtml(titleStr)}
  <style>
    @page { size: A4 portrait; margin: 0.8cm 1.2cm; }
    @media print {
      .no-print { display: none !important; }
      html, body { background: #fff !important; color: #000 !important; margin: 0 !important; padding: 0 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .pengambilan-sheet { border: none !important; box-shadow: none !important; max-width: 100% !important; width: 100% !important; padding: 0 !important; margin: 0 !important; }
      .pengambilan-page-break { page-break-after: always; break-after: page; }
    }
    .pengambilan-table, .pengambilan-table th, .pengambilan-table td { border: 1pt solid #000 !important; padding: 5px 7px; line-height: 1.25; }
    .pengambilan-row td { height: 32px; vertical-align: middle; }
    .pengambilan-row td.pengambilan-sig-cell { vertical-align: top; padding-top: 4px; }
    .arabic-font { font-family: "Amiri", "Noto Naskh Arabic", "Traditional Arabic", "Scheherazade New", serif; }
  </style>
</head>
<body class="bg-[#f7f3ea] text-slate-900 min-h-screen py-4">
  <div class="no-print max-w-[210mm] mx-auto mb-4 bg-white border border-[#e7dcc3] rounded-lg shadow-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
    <div class="font-bold text-[#0f4c3a]">
      Daftar Pengambilan Rapor • ${isAll ? `Semua Kelas (${targetClasses.length} kelas)` : `Kelas ${escLocal(targetClasses[0])}`} • Semester ${escLocal(m.semester || 'Ganjil')} (${escLocal(m.tahun || '2026/2027')})
    </div>
    <div class="flex items-center gap-2">
      ${(typeof isViewerRole === 'function' && isViewerRole())
        ? `<span class="px-3 py-1.5 rounded bg-sky-100 text-sky-900 border border-sky-300 font-bold">Mode Demo Publik — Cetak PDF Nonaktif</span>`
        : `<button onclick="window.print()" class="px-4 py-1.5 rounded bg-[#136048] hover:bg-[#0b3b2e] text-white font-semibold shadow-sm">Download / Cetak PDF</button>`}
      <button onclick="window.close()" class="px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold">Tutup Tab</button>
    </div>
  </div>
  ${sheetsHtml}
  ${autoPrint ? `<script>window.addEventListener('load', () => { const ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve(); Promise.race([ready, new Promise(r => setTimeout(r, 1200))]).then(() => setTimeout(() => { try { window.focus(); window.print(); } catch (_) {} }, 150)); });<\/script>` : ''}
</body>
</html>`;

    win.document.open();
    win.document.write(docHtml);
    win.document.close();
  }

  root.selectPengambilanTingkat = selectPengambilanTingkat;
  root.selectPengambilanKelas = selectPengambilanKelas;
  root.buildDaftarPengambilanSheetHtml = buildDaftarPengambilanSheetHtml;
  root.renderPengambilanRaporPage = renderPengambilanRaporPage;
  root.openDaftarPengambilanRaporTab = openDaftarPengambilanRaporTab;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      buildDaftarPengambilanSheetHtml
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
