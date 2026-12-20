'use strict';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const STATIC_ASSET_CACHE = 'public, max-age=604800, stale-while-revalidate=86400';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdn.sheetjs.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
};

const WIB_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatWibTimestamp(date = new Date()) {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const mmm = WIB_MONTHS[wib.getUTCMonth()] || 'Jan';
  const yyyy = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mi = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${dd} ${mmm} ${yyyy}, ${hh}:${mi} WIB`;
}

const VALID_USER_ROLES = Object.freeze(['admin', 'guru', 'siswa', 'viewer']);

function isValidUserRole(role) {
  return VALID_USER_ROLES.includes(String(role || ''));
}

function roleToActivityLevel(role) {
  if (role === 'admin') return 'Admin';
  if (role === 'viewer') return 'Viewer';
  if (role === 'siswa') return 'Siswa';
  return 'Guru';
}

function isValidImageDataUrl(val) {
  return typeof val === 'string' && val.length <= 750 * 1024 &&
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+=*$/i.test(val);
}

function parseBoundedInt(raw, min, max) {
  if (raw === null || raw === undefined || typeof raw === 'boolean' || typeof raw === 'object') return null;
  const s = String(raw).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  if (r < min || r > max) return null;
  return r;
}

function parseBoundedNumber(raw, min, max) {
  if (raw === null || raw === undefined || typeof raw === 'boolean' || typeof raw === 'object') return null;
  const s = String(raw).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function isValidNuptk(val) {
  const s = String(val || '').trim();
  return /^\d{6,30}$/.test(s) && !/^0+$/.test(s);
}

function isValidNisn(val) {
  const s = String(val || '').trim();
  return s.length >= 4 && s.length <= 30 && s !== '-' && !/^0+$/.test(s) && /^[A-Za-z0-9._-]+$/.test(s);
}

function normalizeWhatsAppNumber(raw) {
  let s = String(raw ?? '').trim().replace(/[^\d+]/g, '');
  if (!s) return '';
  if (s.startsWith('+')) s = s.slice(1);
  s = s.replace(/\D/g, '');
  if (!s) return '';
  if (s.startsWith('0')) s = '62' + s.slice(1);
  return s;
}

function parseScoreValue(raw) {
  if (raw === null || raw === undefined || raw === '') return { empty: true };
  if (typeof raw === 'boolean' || typeof raw === 'object') return { invalid: true };
  if (typeof raw === 'string' && raw.trim() === '') return { empty: true };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { invalid: true };
  return { value: Math.min(100, Math.max(0, Math.round(n))) };
}

function parseAttendanceCount(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.round(n));
}

const DEFAULT_PREDIKAT_LABELS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];
const PREDIKAT_KEYS = ['A', 'B', 'C', 'D', 'E'];

function buildDefaultPredikatConfig(kkmRaw, labelsOverride = null) {
  const kkm = Math.min(100, Math.max(0, Math.round(Number.isFinite(Number(kkmRaw)) ? Number(kkmRaw) : 75)));
  const span = 100 - kkm;
  const min2 = Math.min(100, Math.max(kkm, Math.round(kkm + span * 0.25)));
  const min1 = Math.min(100, Math.max(min2, Math.round(kkm + span * 0.50)));
  const min0 = Math.min(100, Math.max(min1, Math.round(kkm + span * 0.75)));
  const mins = [min0, min1, min2, kkm, 0];
  return PREDIKAT_KEYS.map((key, idx) => {
    const customLabel = Array.isArray(labelsOverride) && labelsOverride[idx] ? String(labelsOverride[idx]).trim() : '';
    return { key, min: mins[idx], label: customLabel || DEFAULT_PREDIKAT_LABELS[idx] };
  });
}

function parseAndValidatePredikatConfig(raw, effectiveKkm) {
  if (raw === null || raw === undefined || raw === '') return { ok: true, value: null };
  let arr = raw;
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr); } catch (_) { return { ok: false, error: 'Format predikatConfig JSON tidak valid' }; }
  }
  if (!Array.isArray(arr) || arr.length !== 5) {
    return { ok: false, error: 'Konfigurasi predikat harus terdiri dari 5 tingkat (A–E)' };
  }
  const kkm = Math.min(100, Math.max(0, Math.round(Number.isFinite(Number(effectiveKkm)) ? Number(effectiveKkm) : 75)));
  const out = [];
  for (let i = 0; i < 5; i++) {
    const item = arr[i];
    if (!item || typeof item !== 'object') return { ok: false, error: 'Item predikat tidak valid' };
    const label = String(item.label ?? '').trim();
    if (!label || label.length > 40) {
      return { ok: false, error: `Nama predikat tingkat ${PREDIKAT_KEYS[i]} wajib diisi (maks 40 karakter)` };
    }
    let minVal;
    if (i === 4) minVal = 0;
    else if (i === 3) minVal = kkm;
    else {
      const n = Number(item.min);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        return { ok: false, error: `Batas minimal predikat tingkat ${PREDIKAT_KEYS[i]} harus angka 0–100` };
      }
      minVal = Math.round(n);
    }
    out.push({ key: PREDIKAT_KEYS[i], min: minVal, label });
  }
  const strictOrder = (100 - kkm) >= 3;
  if (strictOrder) {
    if (!(100 >= out[0].min && out[0].min > out[1].min && out[1].min > out[2].min && out[2].min > out[3].min)) {
      return { ok: false, error: 'Batas minimal predikat A > B > C > KKM harus terurut menurun tanpa tumpang tindih' };
    }
  } else {
    if (!(100 >= out[0].min && out[0].min >= out[1].min && out[1].min >= out[2].min && out[2].min >= out[3].min)) {
      return { ok: false, error: 'Batas minimal predikat tidak valid terhadap KKM' };
    }
  }
  return { ok: true, value: out };
}

const DEFAULT_IMPORT_PASSWORDS = new Set(['mtswihebat', 'guru123', 'admin123']);

function isDefaultImportPassword(pw) {
  return DEFAULT_IMPORT_PASSWORDS.has(String(pw ?? ''));
}

function buildBackupFilename(tahun, semester, ext = 'db') {
  const safeTahun = String(tahun || '2026/2027')
    .trim()
    .replace(/[^0-9A-Za-z]+/g, '-')
    .replace(/^-+|-+$/g, '') || '2026-2027';
  const safeSemester = String(semester || 'Ganjil')
    .trim()
    .replace(/[^0-9A-Za-z]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'Ganjil';
  const safeExt = String(ext || 'db').replace(/[^0-9A-Za-z]/g, '').toLowerCase() || 'db';
  return `rdp_backup_${safeTahun}_${safeSemester}.${safeExt}`;
}

function maskCodePrefix(val, keepPrefix = 4) {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s) return '';
  if (s === '-') return '-';
  if (keepPrefix <= 0 || s.length <= 1) {
    return '•'.repeat(Math.max(6, Math.min(16, s.length)));
  }
  const keep = Math.min(keepPrefix, Math.max(1, Math.floor(s.length / 2)));
  const maskedLen = Math.max(4, s.length - keep);
  return s.slice(0, keep) + '•'.repeat(maskedLen);
}

function maskWordsInitial(val) {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s) return '';
  if (s === '-') return '-';
  return s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => Array.from(w)[0] + '••••')
    .join(' ');
}

function maskLongDigitRuns(val) {
  return String(val ?? '').replace(/\d{5,}/g, (m) => m.slice(0, 2) + '••••••');
}

function sanitizeStateForViewer(rawState) {
  if (!rawState || typeof rawState !== 'object') return rawState;
  const rawPes = rawState.pesantren && typeof rawState.pesantren === 'object' ? rawState.pesantren : {};
  const rawWa = String(rawPes.adminWhatsapp || '').trim();
  const pesantren = {
    ...rawPes,
    adminWhatsapp: '',
    adminWhatsappMasked: Boolean(rawWa)
  };
  const teachers = Array.isArray(rawState.teachers)
    ? rawState.teachers.map((t) => ({
        ...t,
        nuptk: (t.nuptk && t.nuptk !== '-') ? maskCodePrefix(t.nuptk, 4) : (t.nuptk || '-'),
        nip: (t.nip && t.nip !== '-') ? maskCodePrefix(t.nip, 4) : '-',
        ttl: (t.ttl && t.ttl !== '-') ? 'Disamarkan, ••-••-••••' : '-'
      }))
    : [];
  const students = Array.isArray(rawState.students)
    ? rawState.students.map((st) => ({
        ...st,
        nis: maskCodePrefix(st.nis, 2),
        nisn: maskCodePrefix(st.nisn, 4),
        nik: maskCodePrefix(st.nik, 0),
        tempatLahir: maskWordsInitial(st.tempatLahir),
        tglLahir: (st.tglLahir && String(st.tglLahir).trim() && String(st.tglLahir).trim() !== '-') ? '••-••-••••' : (st.tglLahir || ''),
        alamat: (st.alamat && String(st.alamat).trim() && String(st.alamat).trim() !== '-') ? 'Alamat disamarkan (Mode Demo)' : (st.alamat || ''),
        telp: maskCodePrefix(st.telp, 4),
        ayah: maskWordsInitial(st.ayah),
        ibu: maskWordsInitial(st.ibu),
        wali: maskWordsInitial(st.wali)
      }))
    : [];
  const mutatedStudents = Array.isArray(rawState.mutatedStudents)
    ? rawState.mutatedStudents.map((st) => ({
        ...st,
        nis: maskCodePrefix(st.nis, 2),
        nisn: maskCodePrefix(st.nisn, 4),
        mutasiCatatan: st.mutasiCatatan ? 'Catatan disamarkan (Mode Demo)' : '',
        mutasiTanggal: st.mutasiTanggal ? '••••-••-••' : ''
      }))
    : [];
  const activities = Array.isArray(rawState.activities)
    ? rawState.activities.map((a) => ({
        ...a,
        user: a.level === 'Admin' ? 'Admin / Operator' : maskLongDigitRuns(a.user),
        activity: maskLongDigitRuns(a.activity)
      }))
    : [];
  return {
    ...rawState,
    pesantren,
    teachers,
    students,
    mutatedStudents,
    activities
  };
}

module.exports = {
  SESSION_TTL_MS,
  SESSION_TTL_SEC,
  STATIC_ASSET_CACHE,
  SECURITY_HEADERS,
  WIB_MONTHS,
  formatWibTimestamp,
  roleToActivityLevel,
  VALID_USER_ROLES,
  isValidUserRole,
  isValidImageDataUrl,
  parseBoundedInt,
  parseBoundedNumber,
  isValidNuptk,
  isValidNisn,
  normalizeWhatsAppNumber,
  parseScoreValue,
  parseAttendanceCount,
  DEFAULT_PREDIKAT_LABELS,
  PREDIKAT_KEYS,
  buildDefaultPredikatConfig,
  parseAndValidatePredikatConfig,
  DEFAULT_IMPORT_PASSWORDS,
  isDefaultImportPassword,
  buildBackupFilename,
  maskCodePrefix,
  maskWordsInitial,
  sanitizeStateForViewer
};
