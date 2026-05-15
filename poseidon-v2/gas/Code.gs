/**
 * POSEIDON v2.0 — Google Apps Script Backend (Dispatcher)
 *
 * Exam wiring is Spreadsheet-based (Google Sheets):
 * - Token & session registry: sheet "Token"
 * - User mapping: sheet "Users"
 * - Academic bank soal: sheet "Soal_Akademik"
 * - Activity log: sheet "Log_Aktivitas"
 *
 * Actions:
 * - sendOtp (auth)
 * - verifyOtp (auth)
 * - getTokenBalance (premium gate, MVP: premium umum)
 * - startExamSession (Akademik)
 * - submitExamSession (Akademik scoring)
 *
 * Notes:
 * - Frontend uses application/x-www-form-urlencoded with fields: action, email, code(optional)
 * - For submitExamSession, frontend sends JSON payload via `code` as a string.
 */
const SPREADSHEET_ID = '1bIcevJdEyP6j19EdqXD5aFMfuGZPX5bnXvLkuaG2q_0';

// --- KONFIGURASI MIDTRANS (SANDBOX MODE) ---
const MIDTRANS_IS_PRODUCTION = false; // Ubah ke true nanti jika sudah mau live (uang asli)
const MIDTRANS_SERVER_KEY = "Mid-server-hEHVqW-Z7clNky7FH6KPgd_Y"; // Cth: SB-Mid-server-xxx
// -------------------------------------------

function doPost(e) {
  try {
    // --- TAMBAHAN BARU: RADAR WEBHOOK MIDTRANS ---
    if (e.postData && e.postData.type === "application/json") {
      const payload = JSON.parse(e.postData.contents);
      // Jika yang datang adalah laporan dari Midtrans
      if (payload.order_id && payload.transaction_status) {
        return handleMidtransWebhook_(payload);
      }
    }
    const params = (e && e.parameter) ? e.parameter : {};
    const action = (params.action || '').toString().trim();
    const email = (params.email || '').toString().trim();
    const uid = (params.uid || '').toString().trim();
    const code = params.code != null ? params.code : null; // string or null

    if (!action) return json_({ success: false, message: 'Missing action' });

    // Pengecualian validasi email/uid untuk aksi tertentu (termasuk sinkronisasi baru)
    if (!email && !uid && !['sendOtp', 'verifyOtp', 'syncUserToSheet'].includes(action)) {
      return json_({ success: false, message: 'Missing email/uid' });
    }

    switch (action) {
      case 'sendOtp':
        return handleSendOtp_(email);
      case 'verifyOtp':
        return handleVerifyOtp_(email, code);
        
      // --- TAMBAHAN BARU: SINKRONISASI USER ---
      case 'syncUserToSheet':
        return handleSyncUserToSheet_(email, code); // 'code' berisi payload JSON dari frontend
      // ----------------------------------------

      // Real wiring: token & exam endpoints enabled
      case 'getTokenBalance':
        return handleGetTokenBalance_(email, uid);
      case 'startExamSession':
        return handleStartExamSession_(email, code, uid);
      case 'submitExamSession':
        return handleSubmitExamSession_(email, code, uid);
      case 'listAkademikLobbies':
        return handleListAkademikLobbies_(email, uid);
      case 'buyToken':
        return handleBuyToken_(email, code);
      case 'getPaketHarga':
        return handleGetPaketHarga_();
      default:
        return json_({ success: false, message: 'Unknown action: ' + action });
    }
  } catch (err) {
    return json_({ success: false, message: toErrMsg_(err) });
  }
}

/* ============================ JSON RESPONSE ============================ */

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function toErrMsg_(err) {
  try {
    return (err && err.message) ? String(err.message) : String(err);
  } catch (e) {
    return 'Unknown error';
  }
}

/* ============================ SHEET HELPERS ============================ */

function openSs_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function getSheet_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Sheet not found: ' + name);
  return sh;
}

function headerMap_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol <= 0) throw new Error('Sheet has no columns: ' + sheet.getName());

  const header = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const map = {};
  header.forEach((h, i) => {
    const key = h != null ? String(h).trim() : '';
    if (key) map[key] = i + 1; // 1-based col index
  });
  return map;
}

function getHeaderColCaseInsensitive_(map, desired) {
  const target = String(desired || '').trim().toLowerCase();
  if (!target) return null;

  const keys = Object.keys(map || {});
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (String(k || '').trim().toLowerCase() === target) return map[k];
  }
  return null;
}

function normalizeCode_(code) {
  return String(code || '')
    .trim()
    .toLowerCase()
    .replaceAll('_', ' ');
}

/* ============================ Deterministic RNG Helpers (seeded shuffle) ============================ */

function hashSeed_(str) {
  // FNV-1a 32-bit
  const s = String(str || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    // h = h * 16777619 (via imul not available in some runtimes)
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

function makePrng_(seed) {
  // xorshift32
  let x = Number(seed >>> 0);
  return function rand() {
    x ^= (x << 13); x >>>= 0;
    x ^= (x >> 17); x >>>= 0;
    x ^= (x << 5);  x >>>= 0;
    return x / 4294967296; // [0,1)
  };
}

function deterministicShuffleIndices_(n, rand) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push(i);

  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }

  return arr;
}

function seededShuffleRows_(rows, seedStr) {
  const rand = makePrng_(hashSeed_(seedStr));
  const idx = deterministicShuffleIndices_(rows.length, rand);
  const out = [];
  for (let i = 0; i < idx.length; i++) out.push(rows[idx[i]]);
  return out;
}

/* ============================ USERS & UID MAPPING ============================ */

function findUidByEmail_(usersSheet, usersMap, email) {
  const emailCol = getHeaderColCaseInsensitive_(usersMap, 'email');
  const uidCol = getHeaderColCaseInsensitive_(usersMap, 'uid');

  if (!emailCol || !uidCol) throw new Error('Users sheet must contain headers: email, uid');

  const lastRow = usersSheet.getLastRow();
  if (lastRow < 2) return null;

  const lastCol = usersSheet.getLastColumn();
  const values = usersSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  const targetEmail = String(email || '').trim().toLowerCase();

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const rowEmail = String(row[emailCol - 1] || '').trim().toLowerCase();
    if (rowEmail === targetEmail) {
      const uid = String(row[uidCol - 1] || '').trim();
      if (!uid) return null;
      return uid;
    }
  }
  return null;
}

/* ============================ TOKEN HELPERS (Premium umum) ============================ */

function resolveTokenCol_(tokenMap, desiredKeys) {
  for (let i = 0; i < desiredKeys.length; i++) {
    const k = desiredKeys[i];
    const colIdx = getHeaderColCaseInsensitive_(tokenMap, k);
    if (colIdx) return colIdx;
  }
  return null;
}

const TOKEN_CREATEDBY_ALIASES = ['createdBy', 'created_by', 'created by', 'createdby', 'uid', 'user', 'user_id'];

function requireTokenColumns_(tokenSheet, tokenMap, mode = 'premium') {
  // Accept several aliases to avoid runtime failure.
  const createdByCol = resolveTokenCol_(tokenMap, TOKEN_CREATEDBY_ALIASES);
  if (!createdByCol) throw new Error('Token sheet missing column "createdBy"');

  // Mode-based requirements:
  // - premium: needs kuota + terpakai (for balance & reserving a token)
  // - free: needs only columns to reserve a sessionId without consuming kuota
  // - submit: needs columns to validate & mark submission (still doesn't need kuota)
  const requiredExactByMode = {
    premium: ['kuota', 'terpakai', 'status', 'sesi', 'startAt', 'endAt'],
    free: ['status', 'sesi', 'startAt', 'endAt'],
    submit: ['status', 'sesi', 'endAt']
  };

  const requiredExact = requiredExactByMode[mode] || requiredExactByMode.premium;

  // Auto-create missing columns (so Free exam works even if Token sheet schema is old).
  let lastCol = tokenSheet.getLastColumn();

  function ensureCol_(k) {
    const existing = getHeaderColCaseInsensitive_(tokenMap, k);
    if (existing) return existing;

    lastCol += 1;
    tokenSheet.getRange(1, lastCol).setValue(k);
    tokenMap[k] = lastCol; // update in-memory map for this request
    return lastCol;
  }

  requiredExact.forEach((k) => ensureCol_(k));

  // Backfill kuota from jumlah_token when premium schema is missing kuota.
  // If you already have kuota, this will overwrite it to match jumlah_token (usually consistent).
  if (requiredExact.includes('kuota')) {
    const kuotaCol = getHeaderColCaseInsensitive_(tokenMap, 'kuota');
    const jumlahTokenCol = getHeaderColCaseInsensitive_(tokenMap, 'jumlah_token');
    if (kuotaCol && jumlahTokenCol && kuotaCol !== jumlahTokenCol) {
      const lastRow = tokenSheet.getLastRow();
      if (lastRow >= 2) {
        const jumlahVals = tokenSheet.getRange(2, jumlahTokenCol, lastRow - 1, 1).getValues();
        tokenSheet.getRange(2, kuotaCol, lastRow - 1, 1).setValues(jumlahVals);
      }
    }
  }
}

function sumAvailableTokenBalance_(tokenSheet, tokenMap, uid) {
  const createdByCol = resolveTokenCol_(tokenMap, TOKEN_CREATEDBY_ALIASES);
  const kuotaCol = getHeaderColCaseInsensitive_(tokenMap, 'kuota');
  const terpakaiCol = getHeaderColCaseInsensitive_(tokenMap, 'terpakai');

  const lastRow = tokenSheet.getLastRow();
  if (lastRow < 2) return 0;

  const lastCol = tokenSheet.getLastColumn();
  const values = tokenSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  let balance = 0;
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const rowUid = String(row[createdByCol - 1] || '').trim();
    if (rowUid !== String(uid || '').trim()) continue;

    const kuota = Number(row[kuotaCol - 1] || 0);
    const terpakai = Number(row[terpakaiCol - 1] || 0);
    balance += Math.max(0, kuota - terpakai);
  }
  return balance;
}

function findFirstAvailableTokenRow_(tokenSheet, tokenMap, uid) {
  const createdByCol = resolveTokenCol_(tokenMap, TOKEN_CREATEDBY_ALIASES);
  const kuotaCol = getHeaderColCaseInsensitive_(tokenMap, 'kuota');
  const terpakaiCol = getHeaderColCaseInsensitive_(tokenMap, 'terpakai');
  const statusCol = getHeaderColCaseInsensitive_(tokenMap, 'status');
  const sesiCol = getHeaderColCaseInsensitive_(tokenMap, 'sesi');
  const startAtCol = getHeaderColCaseInsensitive_(tokenMap, 'startAt');
  const endAtCol = getHeaderColCaseInsensitive_(tokenMap, 'endAt');

  const lastRow = tokenSheet.getLastRow();
  if (lastRow < 2) return null;

  const lastCol = tokenSheet.getLastColumn();
  const values = tokenSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const rowUid = String(row[createdByCol - 1] || '').trim();
    if (rowUid !== String(uid || '').trim()) continue;

    const kuota = Number(row[kuotaCol - 1] || 0);
    const terpakai = Number(row[terpakaiCol - 1] || 0);
    if (terpakai < kuota) {
      return {
        rowIndex: i + 2,
        rowValues: row,
        cols: { createdByCol, kuotaCol, terpakaiCol, statusCol, sesiCol, startAtCol, endAtCol }
      };
    }
  }

  return null;
}

// FREE helper: ambil token row pertama milik user (tidak peduli kuota/terpakai)
// Tujuan: untuk menulis sessionId + status agar submitExamSession bisa memvalidasi sesi.
function findFirstAnyTokenRowByUid_(tokenSheet, tokenMap, uid) {
  const createdByCol = resolveTokenCol_(tokenMap, TOKEN_CREATEDBY_ALIASES);
  const terpakaiCol = getHeaderColCaseInsensitive_(tokenMap, 'terpakai');
  const statusCol = getHeaderColCaseInsensitive_(tokenMap, 'status');
  const sesiCol = getHeaderColCaseInsensitive_(tokenMap, 'sesi');
  const startAtCol = getHeaderColCaseInsensitive_(tokenMap, 'startAt');
  const endAtCol = getHeaderColCaseInsensitive_(tokenMap, 'endAt');

  const lastRow = tokenSheet.getLastRow();
  if (lastRow < 2) return null;

  const lastCol = tokenSheet.getLastColumn();
  const values = tokenSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const rowUid = String(row[createdByCol - 1] || '').trim();
    if (rowUid !== String(uid || '').trim()) continue;

    return {
      rowIndex: i + 2,
      rowValues: row,
      cols: { createdByCol, terpakaiCol, statusCol, sesiCol, startAtCol, endAtCol }
    };
  }

  return null;
}

function findTokenRowBySessionId_(tokenSheet, tokenMap, uid, sessionId) {
  const createdByCol = resolveTokenCol_(tokenMap, TOKEN_CREATEDBY_ALIASES);
  const sesiCol = getHeaderColCaseInsensitive_(tokenMap, 'sesi');
  const statusCol = getHeaderColCaseInsensitive_(tokenMap, 'status');
  const endAtCol = getHeaderColCaseInsensitive_(tokenMap, 'endAt');

  const lastRow = tokenSheet.getLastRow();
  if (lastRow < 2) return null;

  const lastCol = tokenSheet.getLastColumn();
  const values = tokenSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  const sid = String(sessionId || '').trim();
  const uidStr = String(uid || '').trim();

  for (let i = 0; i < values.length; i++) {
    const row = values[i];

    const rowUid = String(row[createdByCol - 1] || '').trim();
    if (rowUid !== uidStr) continue;

    const rowSesi = String(row[sesiCol - 1] || '').trim();
    if (rowSesi !== sid) continue;

    const rowStatus = String(row[statusCol - 1] || '').trim().toLowerCase();
    return {
      rowIndex: i + 2,
      cols: { statusCol, endAtCol },
      status: rowStatus
    };
  }
  return null;
}

/* ============================ QUESTION BANK (Akademik) ============================ */

function requireSoalAkademikColumns_(soalMap) {
  const required = ['jenisTes', 'kategori', 'id', 'pertanyaan', 'opsiA', 'opsiB', 'opsiC', 'opsiD', 'opsiE', 'kunciSkor', 'pembahasan'];
  required.forEach((k) => {
    if (!soalMap[k]) throw new Error('Soal_Akademik sheet missing column "' + k + '"');
  });
}

function filterAkademikQuestions_(soalSheet, soalMap, codeNormalized) {
  const colJenisTes = soalMap['jenisTes'];
  const colKategori = soalMap['kategori'];
  const colId = soalMap['id'];
  const colPertanyaan = soalMap['pertanyaan'];
  const colOpsiA = soalMap['opsiA'];
  const colOpsiB = soalMap['opsiB'];
  const colOpsiC = soalMap['opsiC'];
  const colOpsiD = soalMap['opsiD'];
  const colOpsiE = soalMap['opsiE'];
  const colKunciSkor = soalMap['kunciSkor'];
  const colPembahasan = soalMap['pembahasan'];

  const lastRow = soalSheet.getLastRow();
  const lastCol = soalSheet.getLastColumn();
  const values = lastRow >= 2 ? soalSheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];

  const filteredBoth = values.filter(r => {
    const jenisTes = String(r[colJenisTes - 1] || '')
      .trim()
      .toLowerCase()
      .replaceAll('_', ' ');
    const kategori = String(r[colKategori - 1] || '')
      .trim()
      .toLowerCase()
      .replaceAll('_', ' ');

    // contains rule (rule #3):
    // - jenisTes contains codeNormalized
    // - kategori contains codeNormalized
    return jenisTes.includes(codeNormalized) && kategori.includes(codeNormalized);
  });

  // Fallback yang lebih toleran:
  // Kadang data sheet hanya memenuhi salah satu (jenisTes ATAU kategori).
  const filtered = filteredBoth.length
    ? filteredBoth
    : values.filter(r => {
        const jenisTes = String(r[colJenisTes - 1] || '')
          .trim()
          .toLowerCase()
          .replaceAll('_', ' ');
        const kategori = String(r[colKategori - 1] || '')
          .trim()
          .toLowerCase()
          .replaceAll('_', ' ');
        return jenisTes.includes(codeNormalized) || kategori.includes(codeNormalized);
      });

  return {
    colId,
    colPertanyaan,
    colOpsiA,
    colOpsiB,
    colOpsiC,
    colOpsiD,
    colOpsiE,
    colKunciSkor,
    colPembahasan,
    filtered
  };
}

function buildQuestionsResponse_(selectedRows, cols) {
  return selectedRows.map(r => {
    const qid = String(r[cols.colId - 1] || '');
    const text = String(r[cols.colPertanyaan - 1] || '');
    return {
      id: qid,
      text: text,
      options: [
        { id: 'A', text: String(r[cols.colOpsiA - 1] || '') },
        { id: 'B', text: String(r[cols.colOpsiB - 1] || '') },
        { id: 'C', text: String(r[cols.colOpsiC - 1] || '') },
        { id: 'D', text: String(r[cols.colOpsiD - 1] || '') },
        { id: 'E', text: String(r[cols.colOpsiE - 1] || '') }
      ]
    };
  });
}

/* ============================ LIST LOBBIES (Akademik) ============================ */
/**
 * Mengambil daftar kartu lobby untuk Tab Akademik berdasarkan Soal_Akademik.
 * Guard: jika baris data (>=2) kosong/invalid => kembalikan lobbies: []
 */
function handleListAkademikLobbies_(email, reqUid) {
  const ss = openSs_();
  const soalSheet = getSheet_(ss, 'Soal_Akademik');
  const soalMap = headerMap_(soalSheet);
  requireSoalAkademikColumns_(soalMap);

  const colJenisTes = soalMap['jenisTes'];
  const colKategori = soalMap['kategori'];

  const lastRow = soalSheet.getLastRow();
  const lastCol = soalSheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    return json_({ success: true, lobbies: [], debug: { lastRow } });
  }

  const values = soalSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  // Helper: ubah string ke code underscore yang cocok untuk frontend->backend.
  function makeCodeFromValue_(raw) {
    // backend normalize: lower + trim + replace '_' -> ' '
    const normalized = normalizeCode_(raw); // menghasilkan spasi
    return String(normalized || '').trim().replaceAll(' ', '_'); // spasi -> underscore
  }

  const seen = {};
  const lobbies = [];

  for (let i = 0; i < values.length; i++) {
    const row = values[i];

    const jenisTesRaw = String(row[colJenisTes - 1] || '').trim();
    const kategoriRaw = String(row[colKategori - 1] || '').trim();

    if (!jenisTesRaw && !kategoriRaw) continue;

    const jenisTesNorm = normalizeCode_(jenisTesRaw);   // lower + '_'->' ' (spasi)
    const kategoriNorm = normalizeCode_(kategoriRaw);

    // Untuk daftar kartu, cukup jadikan salah satu nilai (utamanya jenisTes)
    // sebagai "category code" yang akan dikirim ke frontend/backend.
    // Backend saat startExam akan memfilter lagi menggunakan rule:
    // - jenisTes includes codeNormalized
    // - kategori includes codeNormalized
    // Jadi jika tidak cocok, kartu tetap bisa muncul, tetapi startExam akan gagal/no-questions.
    // (Guard permintaan kamu: jika sheet kosong => kartu tidak muncul).
    // Penting:
    // backend startExamSession memfilter dengan:
    // - jenisTes contains codeNormalized
    // - kategori contains codeNormalized
    // Jadi agar kartu "kategori beda" benar-benar memilih subset soal kategori beda,
    // maka codeNormalized yang dikirim ke startExam harus merepresentasikan kategori (primary).
    const codeUnderscore =
      makeCodeFromValue_(jenisTesRaw) ||
      makeCodeFromValue_(kategoriRaw);

    if (!codeUnderscore) continue;

    // Dedup harus memperhitungkan jenis & kategori juga.
    // (Tujuan: jenisTes sama, kategori beda => kartu tetap terpisah)
    const dedupKey = codeUnderscore + '|' + (jenisTesNorm || '') + '|' + (kategoriNorm || '');
    if (!seen[dedupKey]) {
      seen[dedupKey] = true;

      lobbies.push({
        code: codeUnderscore,      // dipakai untuk startExam(category) => basis codeNormalized
        jenisTes: jenisTesRaw,
        kategori: kategoriRaw,
      });
    }
  }

  // urutkan stabil
  lobbies.sort((a, b) => String(a.code).localeCompare(String(b.code)));

  // debug preview baris pertama data (baris 2 di sheet)
  let previewJenisTes = '';
  let previewKategori = '';
  let previewId = '';
  if (values && values.length > 0) {
    try {
      previewJenisTes = String(values[0][colJenisTes - 1] || '').trim();
      previewKategori = String(values[0][colKategori - 1] || '').trim();
      previewId = String(values[0][soalMap['id'] - 1] || '').trim();
    } catch (e) {}
  }

  const BACKEND_VERSION = 'akademik-lobbies:' + '2026-05-15T20:59Z';
  return json_({
    success: true,
    lobbies,
    debug: {
      backendVersion: BACKEND_VERSION,
      lastRow,
      totalRows: values.length,
      previewRow2: { jenisTes: previewJenisTes, kategori: previewKategori, id: previewId }
    }
  });
}

/* ============================ OTP HELPERS ============================ */

function ensureOtpSheet_() {
  const ss = openSs_();
  const sh = ss.getSheetByName('OTP');
  if (sh) return sh;

  const newSh = ss.insertSheet('OTP');
  // Headers:
  // email, otp, expiresAt, createdAt, usedAt, attempts, lastIp
  newSh.getRange(1, 1, 1, 7).setValues([[
    'email',
    'otp',
    'expiresAt',
    'createdAt',
    'usedAt',
    'attempts',
    'lastIp'
  ]]);
  return newSh;
}

function sanitizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function generateOtp6_() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function getClientIp_() {
  return '';
}

function findLatestUnusedValidOtpRow_(otpSheet, otpMap, email, otpCode, now) {
  const emailCol = otpMap['email'];
  const otpCol = otpMap['otp'];
  const expiresAtCol = otpMap['expiresAt'];
  const createdAtCol = otpMap['createdAt'];
  const usedAtCol = otpMap['usedAt'];

  if (!emailCol || !otpCol || !expiresAtCol || !createdAtCol || !usedAtCol) {
    throw new Error('OTP sheet missing required columns');
  }

  const lastRow = otpSheet.getLastRow();
  if (lastRow < 2) return null;

  const lastCol = otpSheet.getLastColumn();
  const values = otpSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  let best = null;

  for (let i = 0; i < values.length; i++) {
    const row = values[i];

    const rowEmail = String(row[emailCol - 1] || '').trim().toLowerCase();
    if (rowEmail !== String(email).trim().toLowerCase()) continue;

    const rowOtp = String(row[otpCol - 1] || '').trim();
    if (rowOtp !== String(otpCode).trim()) continue;

    const usedAtVal = row[usedAtCol - 1];
    const isUsed = usedAtVal != null && String(usedAtVal).trim() !== '';
    if (isUsed) continue;

    const expiresAtVal = row[expiresAtCol - 1];
    const expiresAt = (expiresAtVal instanceof Date) ? expiresAtVal : new Date(expiresAtVal);
    if (isNaN(expiresAt.getTime())) continue;
    if (expiresAt.getTime() < now.getTime()) continue;

    const createdAtVal = row[createdAtCol - 1];
    const createdAt = (createdAtVal instanceof Date) ? createdAtVal : new Date(createdAtVal);
    if (isNaN(createdAt.getTime())) continue;

    if (!best || createdAt.getTime() > best.createdAt.getTime()) {
      best = { rowIndex: i + 2, createdAt };
    }
  }

  return best;
}

/* ============================ OTP ACTIONS ============================ */

function handleSendOtp_(email) {
  const targetEmail = sanitizeEmail_(email);
  if (!targetEmail) return json_({ success: false, message: 'Missing email' });

  const otpSheet = ensureOtpSheet_();
  const otpMap = headerMap_(otpSheet);

  const now = new Date();
  const cooldownMs = 20000;

  // Basic cooldown: if last createdAt within cooldown for this email, reject.
  try {
    const lastRow = otpSheet.getLastRow();
    if (lastRow >= 2 && otpMap['createdAt']) {
      const lastCol = otpSheet.getLastColumn();
      const values = otpSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

      let mostRecent = null;
      const emailCol = otpMap['email'];
      const createdAtCol = otpMap['createdAt'];

      values.forEach((row) => {
        const rowEmail = String(row[emailCol - 1] || '').trim().toLowerCase();
        if (rowEmail !== targetEmail) return;

        const createdAtVal = row[createdAtCol - 1];
        const createdAt = (createdAtVal instanceof Date) ? createdAtVal : new Date(createdAtVal);
        if (isNaN(createdAt.getTime())) return;

        if (!mostRecent || createdAt.getTime() > mostRecent.getTime()) mostRecent = createdAt;
      });

      if (mostRecent && (now.getTime() - mostRecent.getTime()) < cooldownMs) {
        return json_({ success: false, message: 'Terlalu cepat. Silakan tunggu beberapa detik.' });
      }
    }
  } catch (e) {}

  const otpCode = generateOtp6_();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);

  const createdAtCol = otpMap['createdAt'];
  const expiresAtCol = otpMap['expiresAt'];
  const usedAtCol = otpMap['usedAt'];
  const attemptsCol = otpMap['attempts'];
  const lastIpCol = otpMap['lastIp'];
  const otpCol = otpMap['otp'];

  // Ensure all required columns exist
  ['createdAt', 'expiresAt', 'usedAt', 'attempts', 'lastIp', 'otp', 'email'].forEach((k) => {
    if (!otpMap[k]) throw new Error('OTP sheet missing column "' + k + '"');
  });

  otpSheet.appendRow([
    targetEmail,
    otpCode,
    expiresAt,
    now,
    '',          // usedAt
    0,           // attempts
    getClientIp_()
  ]);

  // Send email
  const subject = 'POSEIDON — Kode OTP Verifikasi';
  const htmlBody =
    'Halo!<br><br>' +
    'Kode OTP Anda untuk verifikasi akun adalah: <b style="font-size:20px;">' + otpCode + '</b><br>' +
    'Kode ini berlaku selama 5 menit.<br><br>' +
    'Jika Anda tidak meminta OTP ini, abaikan pesan ini.';

  try {
    MailApp.sendEmail({ to: targetEmail, subject: subject, htmlBody: htmlBody });
  } catch (err) {
    // rollback: delete last row
    try {
      const r = otpSheet.getLastRow();
      otpSheet.deleteRow(r);
    } catch (e) {}
    return json_({ success: false, message: 'Gagal mengirim OTP. ' + toErrMsg_(err) });
  }

  return json_({ success: true });
}

function handleVerifyOtp_(email, code) {
  const targetEmail = sanitizeEmail_(email);
  const otpCode = String(code || '').trim();

  if (!targetEmail) return json_({ success: false, message: 'Missing email' });
  if (!/^\d{6}$/.test(otpCode)) return json_({ success: false, message: 'OTP harus 6 digit angka.' });

  const otpSheet = ensureOtpSheet_();
  const otpMap = headerMap_(otpSheet);

  const now = new Date();

  const hit = findLatestUnusedValidOtpRow_(otpSheet, otpMap, targetEmail, otpCode, now);
  if (!hit) return json_({ success: false, message: 'OTP tidak valid atau sudah kedaluwarsa.' });

  // Mark usedAt + increment attempts.
  const usedAtCol = otpMap['usedAt'];
  const attemptsCol = otpMap['attempts'];

  if (usedAtCol) otpSheet.getRange(hit.rowIndex, usedAtCol).setValue(now);
  if (attemptsCol) {
    const cur = Number(otpSheet.getRange(hit.rowIndex, attemptsCol).getValue() || 0);
    otpSheet.getRange(hit.rowIndex, attemptsCol).setValue(cur + 1);
  }

  return json_({ success: true });
}

/* ============================ ACTIONS: TOKENS ============================ */

function handleGetTokenBalance_(email, uid) {
  const ss = openSs_();

  const tokenSheet = getSheet_(ss, 'Token');
  const tokenMap = headerMap_(tokenSheet);
  requireTokenColumns_(tokenSheet, tokenMap, 'premium');

  // Token.createdBy di sheet kamu berisi format uid_001, sementara request.uid adalah uid Firebase.
  // Jadi kita perlu fallback: coba uid request dulu, kalau balance nol baru coba email->uid dari sheet Users.
  const primaryUid = uid || '';
  let mappedUid = '';

  if (email) {
    try {
      const usersSheet = getSheet_(ss, 'Users');
      const usersMap = headerMap_(usersSheet);
      mappedUid = findUidByEmail_(usersSheet, usersMap, email) || '';
    } catch (e) {
      mappedUid = '';
    }
  }

  let effectiveUid = primaryUid || mappedUid;
  if (!effectiveUid) {
    return json_({ success: true, balance: 0, tokenByType: { premium: 0 }, debug: { primaryUid, mappedUid, effectiveUid: null } });
  }

  let balance = sumAvailableTokenBalance_(tokenSheet, tokenMap, effectiveUid);

  // Fallback kalau uid request tidak match format Token.createdBy
  if ((!balance || balance < 1) && mappedUid && mappedUid !== primaryUid) {
    effectiveUid = mappedUid;
    balance = sumAvailableTokenBalance_(tokenSheet, tokenMap, effectiveUid);
  }

  return json_({
    success: true,
    balance: balance,
    tokenByType: { premium: balance },
    debug: { primaryUid, mappedUid, effectiveUid }
  });
}

/* ============================ ACTIONS: START EXAM (Akademik) ============================ */

function handleStartExamSession_(email, code, reqUid) {
  const ss = openSs_();

  const usersSheet = getSheet_(ss, 'Users');
  const usersMap = headerMap_(usersSheet);

  const tokenSheet = getSheet_(ss, 'Token');
  const tokenMap = headerMap_(tokenSheet);

  const soalSheet = getSheet_(ss, 'Soal_Akademik');
  const soalMap = headerMap_(soalSheet);
  requireSoalAkademikColumns_(soalMap);

  // Token.createdBy kamu pakai uid_001 (bukan uid Firebase), jadi fallback seperti getTokenBalance perlu dipakai juga.
  const primaryUid = reqUid || '';
  let mappedUid = '';
  if (email) {
    try {
      mappedUid = findUidByEmail_(usersSheet, usersMap, email) || '';
    } catch (e) {
      mappedUid = '';
    }
  }

  // Hardening: jika email->uid dari sheet ada dan tidak cocok dengan uid request, tolak.
  // (Frontend seharusnya mengirim uid & email konsisten.)
  if (email && primaryUid && mappedUid && mappedUid !== primaryUid) {
    return json_({ success: false, message: 'Email/uid mismatch' });
  }

  let effectiveUid = primaryUid || mappedUid;
  if (!effectiveUid) return json_({ success: false, message: 'User not found (uid/email mapping)' });

  // code saat ini dikirim frontend sebagai JSON string: { category, accessLabel }
  let codeObj = null;
  try {
    let rawStr = (code == null) ? '' : String(code).trim();
    if (rawStr) {
      try {
        rawStr = decodeURIComponent(rawStr);
      } catch (e) {}
      rawStr = String(rawStr).trim();
    }
    if (rawStr && rawStr.startsWith('{')) {
      codeObj = JSON.parse(rawStr);
    }
  } catch (err) {
    codeObj = null;
  }

  const categoryRaw = (codeObj && (codeObj.category || codeObj.categoryCode)) ? (codeObj.category || codeObj.categoryCode) : code;
  const accessLabel = (codeObj && codeObj.accessLabel) ? codeObj.accessLabel : null;

  const codeNormalized = normalizeCode_(categoryRaw);
  if (!codeNormalized) return json_({ success: false, message: 'Missing exam category' });

  // Premium harus tetap gated oleh token berdasarkan kategori, bukan hanya `accessLabel` dari client.
  const premiumCategory = [
    'inggris',
    'numerik',
    'umum',
    'wawasan',
    'komputer',
    'mental ideologi'
  ].includes(codeNormalized);

  const isFree = String(accessLabel || '').toLowerCase().includes('free') && !premiumCategory;

  // Mode-based token schema validation:
  // - FREE tidak butuh kolom kuota/terpakai untuk reserve sessionId.
  // - PREMIUM butuh kuota/terpakai untuk mengurangi/cek saldo.
  requireTokenColumns_(tokenSheet, tokenMap, isFree ? 'free' : 'premium');

  const sessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const now = new Date();
  const durationSeconds = 90 * 60;

  let tokenRow = null;

  if (isFree) {
    // FREE: bypass gate token, tapi tetap reserve sessionId di sheet Token (tanpa mengurangi/terpakai).
    tokenRow = findFirstAnyTokenRowByUid_(tokenSheet, tokenMap, effectiveUid);

    // FREE branch sebelumnya tidak punya fallback uid_001. Jika reqUid adalah uid Firebase,
    // token.createdBy kemungkinan memakai format uid_001 sehingga pencarian gagal.
    if (!tokenRow && mappedUid && mappedUid !== primaryUid) {
      effectiveUid = mappedUid;
      tokenRow = findFirstAnyTokenRowByUid_(tokenSheet, tokenMap, effectiveUid);
    }

    if (!tokenRow) return json_({ success: false, message: 'No token registry row for FREE' });

    const sesiCol = tokenRow.cols.sesiCol;
    const startAtCol = tokenRow.cols.startAtCol;
    const statusCol = tokenRow.cols.statusCol;

    // reserve session id only
    tokenSheet.getRange(tokenRow.rowIndex, sesiCol).setValue(sessionId);
    tokenSheet.getRange(tokenRow.rowIndex, startAtCol).setValue(now);
    tokenSheet.getRange(tokenRow.rowIndex, statusCol).setValue('reserved');
  } else {
    // PREMIUM (default): Gate by premium token (premium umum)
    let balance = sumAvailableTokenBalance_(tokenSheet, tokenMap, effectiveUid);
    if (balance < 1 && mappedUid && mappedUid !== primaryUid) {
      effectiveUid = mappedUid;
      balance = sumAvailableTokenBalance_(tokenSheet, tokenMap, effectiveUid);
    }

    if (balance < 1) {
      return json_({
        success: false,
        message: 'Insufficient premium token',
        debug: { primaryUid, mappedUid, effectiveUid, balance }
      });
    }

    // Reserve 1 token for this session
    tokenRow = findFirstAvailableTokenRow_(tokenSheet, tokenMap, effectiveUid);
    if (!tokenRow) return json_({ success: false, message: 'No available token row' });

    const terpakaiCol = tokenRow.cols.terpakaiCol;
    const sesiCol = tokenRow.cols.sesiCol;
    const startAtCol = tokenRow.cols.startAtCol;
    const statusCol = tokenRow.cols.statusCol;

    const currentTerpakai = Number(tokenRow.rowValues[terpakaiCol - 1] || 0);
    tokenSheet.getRange(tokenRow.rowIndex, terpakaiCol).setValue(currentTerpakai + 1);
    tokenSheet.getRange(tokenRow.rowIndex, sesiCol).setValue(sessionId);
    tokenSheet.getRange(tokenRow.rowIndex, startAtCol).setValue(now);
    tokenSheet.getRange(tokenRow.rowIndex, statusCol).setValue('reserved');
  }

  // Filter questions based on rule #3 (contains):
  // jenisTes contains codeNormalized
  // kategori contains codeNormalized
  const {
    filtered,
    colId,
    colPertanyaan,
    colOpsiA,
    colOpsiB,
    colOpsiC,
    colOpsiD,
    colOpsiE,
    colKunciSkor
  } = filterAkademikQuestions_(soalSheet, soalMap, codeNormalized);

  if (!filtered.length) {
    return json_({ success: false, message: 'No questions found for this category' });
  }

  const N = Math.min(10, filtered.length);

  // seeded shuffle of question rows by sessionId
  const shuffled = seededShuffleRows_(filtered, sessionId);
  const selected = shuffled.slice(0, N);

  const labels = ['A', 'B', 'C', 'D', 'E'];

  // For each question, deterministically shuffle which option text goes to UI labels A..E.
  const questions = selected.map(r => {
    const qid = String(r[colId - 1] || '');
    const text = String(r[colPertanyaan - 1] || '');

    const originalOptionTexts = [
      String(r[colOpsiA - 1] || ''),
      String(r[colOpsiB - 1] || ''),
      String(r[colOpsiC - 1] || ''),
      String(r[colOpsiD - 1] || ''),
      String(r[colOpsiE - 1] || '')
    ];

    const rand = makePrng_(hashSeed_(sessionId + '|' + qid));
    const perm = deterministicShuffleIndices_(5, rand); // perm maps UI labelIndex -> original option index

    const options = labels.map((label, labelIndex) => ({
      id: label,
      text: String(originalOptionTexts[perm[labelIndex]] || '')
    }));

    return { id: qid, text, options };
  });

  // Return without answer key (kunciSkor)
  return json_({
    success: true,
    sessionId,
    durationSeconds,
    questions,
    debug: {
      backend: '2026-05-11-filterOR',
      tokenMode: isFree ? 'free' : 'premium',
      hasKuotaCol: Boolean(getHeaderColCaseInsensitive_(tokenMap, 'kuota'))
    }
  });
}

/* ============================ ACTIONS: SUBMIT EXAM (Akademik) ============================ */

function handleSubmitExamSession_(email, payloadStr, reqUid) {
  const ss = openSs_();

  const tokenSheet = getSheet_(ss, 'Token');
  const tokenMap = headerMap_(tokenSheet);
  // Saat submit kita tidak butuh kuota/terpakai, hanya status/sesi/endAt untuk validasi + update.
  requireTokenColumns_(tokenSheet, tokenMap, 'submit');

  const usersSheet = getSheet_(ss, 'Users');
  const usersMap = headerMap_(usersSheet);

  const soalSheet = getSheet_(ss, 'Soal_Akademik');
  const soalMap = headerMap_(soalSheet);
  requireSoalAkademikColumns_(soalMap);

  const logSheet = getSheet_(ss, 'Log_Aktivitas');
  const logMap = headerMap_(logSheet);

  // Parse payload
  let payload = {};
  try {
    payload = JSON.parse(String(payloadStr || '{}'));
  } catch (err) {
    return json_({ success: false, message: 'payloadStr JSON parse failed: ' + toErrMsg_(err) });
  }

  const sessionId = payload.sessionId ? String(payload.sessionId) : '';
  const answers = payload.answers || {}; // expected: { "0":"A", "1":"B", ... }
  const doubtFlags = payload.doubtFlags || payload.doubts || {}; // accept either

  if (!sessionId) return json_({ success: false, message: 'Missing sessionId' });

  // uid mapping
  const primaryUid = reqUid || '';
  let mappedUid = '';
  if (email) {
    try {
      mappedUid = findUidByEmail_(usersSheet, usersMap, email) || '';
    } catch (e) {
      mappedUid = '';
    }
  }

  let effectiveUid = primaryUid || mappedUid;
  if (!effectiveUid) return json_({ success: false, message: 'User not found (uid/email mapping)' });

  // session validation (token.createdBy kamu pakai uid_001, jadi bisa perlu retry)
  let tokenRow = findTokenRowBySessionId_(tokenSheet, tokenMap, effectiveUid, sessionId);
  if (!tokenRow && mappedUid && mappedUid !== primaryUid) {
    effectiveUid = mappedUid;
    tokenRow = findTokenRowBySessionId_(tokenSheet, tokenMap, effectiveUid, sessionId);
  }
  if (!tokenRow) return json_({ success: false, message: 'Invalid sessionId for this user' });

  if (tokenRow.status === 'submitted' || tokenRow.status === 'completed') {
    return json_({ success: false, message: 'Session already submitted' });
  }

  if (tokenRow.status && tokenRow.status !== 'reserved' && tokenRow.status !== 'in_progress') {
    return json_({ success: false, message: 'Session not in a valid state for submit' });
  }

  // Re-derive selected questions deterministically.
  // We must know which exam category was used; current frontend does not send `code`.
  // For MVP we infer by matching session against token row? (Not stored).
  // So we require the frontend to send `code` too in payload.
  // If `code` missing, we can't reliably rebuild the same set.
  // Frontend mengirim payload.code sebagai JSON string: { category, accessLabel }
  let codeFromPayload = payload.code ? String(payload.code) : '';
  let codeObj = null;
  try {
    const rawStr = codeFromPayload ? String(codeFromPayload).trim() : '';
    if (rawStr && rawStr.startsWith('{')) {
      codeObj = JSON.parse(rawStr);
    }
  } catch (e) {
    codeObj = null;
  }

  const categoryRaw =
    codeObj && (codeObj.category || codeObj.categoryCode)
      ? (codeObj.category || codeObj.categoryCode)
      : codeFromPayload;

  const codeNormalized = normalizeCode_(categoryRaw);

  if (!codeNormalized) {
    return json_({ success: false, message: 'Missing code in payload (needed to re-derive question set)' });
  }

  const {
    filtered,
    colId,
    colKunciSkor,
    colOpsiA,
    colOpsiB,
    colOpsiC,
    colOpsiD,
    colOpsiE,
    colPembahasan
  } = filterAkademikQuestions_(soalSheet, soalMap, codeNormalized);

  const N = Math.min(10, filtered.length);
  const shuffled = seededShuffleRows_(filtered, sessionId);
  const selected = shuffled.slice(0, N);

  const labels = ['A', 'B', 'C', 'D', 'E'];

  const perQuestion = [];
  let score = 0;

  function letterToIndex_(letter) {
    const idx = labels.indexOf(String(letter || '').trim().toUpperCase());
    return idx >= 0 ? idx : -1;
  }

  // scoring di ruang UI (A–E labels tetap A..E, tapi teks opsi diacak)
  for (let i = 0; i < selected.length; i++) {
    const r = selected[i];
    const questionId = String(r[colId - 1] || '');

    const correctKeyRaw = String(r[colKunciSkor - 1] || '').trim().toUpperCase();
    const correctOriginalUiLetter = (labels.includes(correctKeyRaw)) ? correctKeyRaw : '';

    const chosenRaw = answers[String(i)] != null ? String(answers[String(i)]).trim().toUpperCase() : '';
    const chosenUiLetter = (labels.includes(chosenRaw)) ? chosenRaw : (chosenRaw ? chosenRaw : '');

    // compute UI->Original perm for option texts, same as start
    const originalOptionTexts = [
      String(r[colOpsiA - 1] || ''),
      String(r[colOpsiB - 1] || ''),
      String(r[colOpsiC - 1] || ''),
      String(r[colOpsiD - 1] || ''),
      String(r[colOpsiE - 1] || '')
    ];

    const rand = makePrng_(hashSeed_(sessionId + '|' + questionId));
    const perm = deterministicShuffleIndices_(5, rand); // uiLabelIndex -> originalOptionIndex

    // Determine which UI label corresponds to the correct original option
    const correctOriginalIndex = letterToIndex_(correctOriginalUiLetter);
    let correctUiLetter = '';
    if (correctOriginalIndex >= 0) {
      for (let uiLabelIndex = 0; uiLabelIndex < 5; uiLabelIndex++) {
        if (perm[uiLabelIndex] === correctOriginalIndex) {
          correctUiLetter = labels[uiLabelIndex];
          break;
        }
      }
    }

    const isCorrect = correctUiLetter && chosenUiLetter && chosenUiLetter === correctUiLetter;

    if (isCorrect) score++;

    const explanation = colPembahasan ? String(r[colPembahasan - 1] || '') : '';

    perQuestion.push({
      questionId: questionId,
      correct: isCorrect,
      chosen: chosenUiLetter || null,
      correctKey: correctUiLetter || null,
      explanation: explanation || null,
      doubt: Boolean(doubtFlags[String(i)] || false)
    });
  }

  // commit session status
  const submittedAt = new Date();
  tokenSheet.getRange(tokenRow.rowIndex, tokenRow.cols.statusCol).setValue('submitted');
  tokenSheet.getRange(tokenRow.rowIndex, tokenRow.cols.endAtCol).setValue(submittedAt);

  // log
  // required minimal: uid,email,action,detail,createdAt (if headers exist)
  const rowValues = new Array(logSheet.getLastColumn()).fill('');
  if (logMap['uid']) rowValues[logMap['uid'] - 1] = effectiveUid;
  if (logMap['email']) rowValues[logMap['email'] - 1] = email;
  if (logMap['action']) rowValues[logMap['action'] - 1] = 'submitExamSession';
  if (logMap['detail']) {
    rowValues[logMap['detail'] - 1] = JSON.stringify({
      sessionId: sessionId,
      code: codeFromPayload,
      score: score
    });
  }
  if (logMap['createdAt']) rowValues[logMap['createdAt'] - 1] = new Date();
  logSheet.appendRow(rowValues);

  return json_({
    success: true,
    score: score,
    perQuestion: perQuestion,
    violations: []
  });
}

/* ============================ ACTIONS: ADVANCED SYNC USERS ============================ */

function handleSyncUserToSheet_(email, dataJson) {
  try {
    const ss = openSs_();
    const sheet = getSheet_(ss, 'Users');
    const map = headerMap_(sheet);
    const data = JSON.parse(dataJson || '{}');
    const now = new Date(); // Timestamp untuk aktivitas sekarang

    // Pemetaan 10 kolom sesuai header Kapten (Case-Insensitive)
    const h = {
      email: getHeaderColCaseInsensitive_(map, 'email'),
      uid: getHeaderColCaseInsensitive_(map, 'uid'),
      nama: getHeaderColCaseInsensitive_(map, 'nama'),
      noWa: getHeaderColCaseInsensitive_(map, 'noWa'),
      gender: getHeaderColCaseInsensitive_(map, 'gender'),
      role: getHeaderColCaseInsensitive_(map, 'role'),
      isVerified: getHeaderColCaseInsensitive_(map, 'isVerified'),
      createdAt: getHeaderColCaseInsensitive_(map, 'createdAt'),
      updatedAt: getHeaderColCaseInsensitive_(map, 'updatedAt'),
      lastLoginAt: getHeaderColCaseInsensitive_(map, 'lastLoginAt')
    };

    // Cari apakah email sudah ada di sheet
    const dataValues = sheet.getDataRange().getValues();
    let rowIndex = -1;
    for (let i = 1; i < dataValues.length; i++) {
      if (dataValues[i][h.email - 1] === email) {
        rowIndex = i + 1; // Baris ditemukan
        break;
      }
    }

    if (rowIndex > 0) {
      // --- KONDISI: USER LAMA LOGIN ---
      // Update waktu login terakhir dan updatedAt
      if (h.lastLoginAt) sheet.getRange(rowIndex, h.lastLoginAt).setValue(now);
      if (h.updatedAt) sheet.getRange(rowIndex, h.updatedAt).setValue(now);
      return json_({ success: true, message: 'Existing user activity updated' });
      
    } else {
      // --- KONDISI: USER BARU DAFTAR ---
      const lastCol = sheet.getLastColumn();
      const newRow = new Array(lastCol).fill('');
      
      if (h.email) newRow[h.email - 1] = email;
      if (h.uid) newRow[h.uid - 1] = data.uid || '';
      if (h.nama) newRow[h.nama - 1] = data.nama || '';
      if (h.noWa) newRow[h.noWa - 1] = data.noWa || '';
      if (h.gender) newRow[h.gender - 1] = data.gender || '';
      if (h.role) newRow[h.role - 1] = data.role || 'user';
      if (h.isVerified) newRow[h.isVerified - 1] = data.isVerified ?? true;
      
      // Konversi timestamp dari Firestore jika ada, jika tidak pakai waktu sekarang
      const createdTime = data.createdAt ? new Date(data.createdAt) : now;
      if (h.createdAt) newRow[h.createdAt - 1] = createdTime;
      if (h.updatedAt) newRow[h.updatedAt - 1] = now;
      if (h.lastLoginAt) newRow[h.lastLoginAt - 1] = now;
      
      sheet.appendRow(newRow);
      return json_({ success: true, message: 'New user synced' });
    }
  } catch (err) {
    return json_({ success: false, message: toErrMsg_(err) });
  }
}

/* ============================ ACTIONS: BUY TOKEN (MIDTRANS) ============================ */
function handleBuyToken_(email, dataJson) {
  try {
    const data = JSON.parse(dataJson || '{}');
    const kodePaket = data.kode_paket;
    const uid = data.uid;
    
    if (!kodePaket || !uid) return json_({ success: false, message: 'Data pesanan tidak lengkap.' });

    const ss = openSs_();
    
    // 1. CEK HARGA RESMI DARI TAB "Paket_Harga" (Single Source of Truth)
    const sheetHarga = getSheet_(ss, 'Paket_Harga');
    const dataHarga = sheetHarga.getDataRange().getValues();
    let namaPaket = '', hargaRp = 0, jumlahToken = 0, paketFound = false;

    for (let i = 1; i < dataHarga.length; i++) {
      // Asumsi Header: kode_paket | nama_paket | jumlah_token | harga_rp | status
      if (dataHarga[i][0] === kodePaket && dataHarga[i][4] === 'AKTIF') { 
        namaPaket = dataHarga[i][1];
        jumlahToken = parseInt(dataHarga[i][2]) || 0;
        hargaRp = parseInt(dataHarga[i][3]) || 0;
        paketFound = true;
        break;
      }
    }

    if (!paketFound) return json_({ success: false, message: 'Paket tidak ditemukan atau sedang tidak aktif.' });

    // 2. BUAT ORDER ID UNIK
    const orderId = 'INV-POS-' + new Date().getTime(); 

    // 3. MINTA SNAP TOKEN KE SERVER MIDTRANS
    const midtransApiUrl = MIDTRANS_IS_PRODUCTION 
      ? "https://app.midtrans.com/snap/v1/transactions" 
      : "https://app.sandbox.midtrans.com/snap/v1/transactions";

    // Encode Server Key ke Base64 (Syarat wajib Midtrans)
    const authHeader = "Basic " + Utilities.base64Encode(MIDTRANS_SERVER_KEY + ":");

    const payloadMidtrans = {
      "transaction_details": {
        "order_id": orderId,
        "gross_amount": hargaRp
      },
      "customer_details": {
        "email": email,
        "first_name": data.nama_user || 'Ksatria'
      }
    };

    const options = {
      "method": "post",
      "headers": {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": authHeader
      },
      "payload": JSON.stringify(payloadMidtrans),
      "muteHttpExceptions": true
    };

    const response = UrlFetchApp.fetch(midtransApiUrl, options);
    const resultMidtrans = JSON.parse(response.getContentText());

    if (!resultMidtrans.token) {
      throw new Error('Midtrans Error: ' + (resultMidtrans.error_messages || JSON.stringify(resultMidtrans)));
    }

    // 4. SIMPAN DRAFT TRANSAKSI KE TAB "Token"
    const sheetToken = getSheet_(ss, 'Token');
    // Sesuai 10 kolom: order_id | waktu | uid | email | nama | paket | jumlah_token | total_harga | metode_pembayaran | status
    sheetToken.appendRow([
      orderId, 
      new Date(), 
      uid, 
      email, 
      data.nama_user || 'Ksatria', 
      namaPaket, 
      jumlahToken, 
      hargaRp, 
      '-', 
      'Pending'
    ]);

    // 5. KEMBALIKAN TOKEN SNAP KE FRONTEND
    return json_({ 
      success: true, 
      snapToken: resultMidtrans.token,
      orderId: orderId 
    });

  } catch (err) {
    console.error('BuyToken Error:', err);
    return json_({ success: false, message: toErrMsg_(err) });
  }
}

function pancinganIzin() {
  UrlFetchApp.fetch("https://www.google.com");
}

function handleGetPaketHarga_() {
  try {
    const ss = openSs_();
    const sheet = getSheet_(ss, 'Paket_Harga');
    const values = sheet.getDataRange().getValues();
    const map = headerMap_(sheet);
    
    const data = [];
    // Skip header (i=0), ambil baris yang statusnya 'AKTIF'
    for (let i = 1; i < values.length; i++) {
      const status = values[i][getHeaderColCaseInsensitive_(map, 'status') - 1];
      if (status === 'AKTIF') {
        data.push({
          kode_paket: values[i][getHeaderColCaseInsensitive_(map, 'kode_paket') - 1],
          nama_paket: values[i][getHeaderColCaseInsensitive_(map, 'nama_paket') - 1],
          jumlah_token: values[i][getHeaderColCaseInsensitive_(map, 'jumlah_token') - 1],
          harga_rp: values[i][getHeaderColCaseInsensitive_(map, 'harga_rp') - 1]
        });
      }
    }
    
    return json_({ success: true, data: data });
  } catch (err) {
    return json_({ success: false, message: toErrMsg_(err) });
  }
}

/* ============================ ACTIONS: WEBHOOK MIDTRANS (AUTO TOP-UP) ============================ */
function handleMidtransWebhook_(payload) {
  try {
    const orderId = payload.order_id;
    const statusCode = payload.status_code;
    const grossAmount = payload.gross_amount;
    const signatureKey = payload.signature_key;
    const transactionStatus = payload.transaction_status;
    const paymentType = payload.payment_type || '-';

    // 1. VERIFIKASI KEAMANAN (ANTI HACKER)
    // Mencocokkan tanda tangan digital Midtrans agar tidak ada yang bisa memalsukan pembayaran
    const hashTarget = orderId + statusCode + grossAmount + MIDTRANS_SERVER_KEY;
    const rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_512, hashTarget);
    let generatedSignature = '';
    for (let i = 0; i < rawHash.length; i++) {
      let hashVal = rawHash[i];
      if (hashVal < 0) hashVal += 256;
      let hexStr = hashVal.toString(16);
      if (hexStr.length == 1) hexStr = '0' + hexStr;
      generatedSignature += hexStr;
    }

    // Jika tanda tangan palsu, tolak!
    if (generatedSignature !== signatureKey) {
      return ContentService.createTextOutput("Invalid Signature").setMimeType(ContentService.MimeType.TEXT);
    }

    const ss = openSs_();
    const sheetToken = getSheet_(ss, 'Token');
    const mapToken = headerMap_(sheetToken);
    const dataToken = sheetToken.getDataRange().getValues();

    // 2. PROSES TRANSAKSI
    let uid = '';
    let jumlahToken = 0;
    let rowIndexToken = -1;

    // Cari pesanan berdasarkan Order ID
    for (let i = 1; i < dataToken.length; i++) {
      if (dataToken[i][getHeaderColCaseInsensitive_(mapToken, 'order_id') - 1] === orderId) {
        // Cegah pengisian ganda jika webhook terkirim dua kali
        if (dataToken[i][getHeaderColCaseInsensitive_(mapToken, 'status') - 1] === 'Lunas') {
          return ContentService.createTextOutput("OK").setMimeType(ContentService.MimeType.TEXT);
        }
        rowIndexToken = i + 1;
        uid = dataToken[i][getHeaderColCaseInsensitive_(mapToken, 'uid') - 1];
        jumlahToken = parseInt(dataToken[i][getHeaderColCaseInsensitive_(mapToken, 'jumlah_token') - 1]) || 0;
        break;
      }
    }

    if (rowIndexToken > 0) {
      if (transactionStatus === 'settlement' || transactionStatus === 'capture') {
        // --- TRANSAKSI LUNAS ---
        sheetToken.getRange(rowIndexToken, getHeaderColCaseInsensitive_(mapToken, 'status')).setValue('Lunas');
        sheetToken.getRange(rowIndexToken, getHeaderColCaseInsensitive_(mapToken, 'metode_pembayaran')).setValue(paymentType);

        // TAMBAHKAN TOKEN KE TAB USERS
        const sheetUsers = getSheet_(ss, 'Users');
        const mapUsers = headerMap_(sheetUsers);
        const dataUsers = sheetUsers.getDataRange().getValues();
        const tokenColUser = getHeaderColCaseInsensitive_(mapUsers, 'token');

        if (tokenColUser) {
          for (let j = 1; j < dataUsers.length; j++) {
            if (dataUsers[j][getHeaderColCaseInsensitive_(mapUsers, 'uid') - 1] === uid) {
              const currentSaldo = parseInt(dataUsers[j][tokenColUser - 1]) || 0;
              sheetUsers.getRange(j + 1, tokenColUser).setValue(currentSaldo + jumlahToken);
              break;
            }
          }
        }
      } 
      else if (transactionStatus === 'cancel' || transactionStatus === 'expire' || transactionStatus === 'deny') {
        // --- TRANSAKSI BATAL/KADALUARSA ---
        sheetToken.getRange(rowIndexToken, getHeaderColCaseInsensitive_(mapToken, 'status')).setValue('Batal');
      }
    }

    // Balas Midtrans bahwa laporan sudah diterima
    return ContentService.createTextOutput("OK").setMimeType(ContentService.MimeType.TEXT);

  } catch (err) {
    return ContentService.createTextOutput("Error").setMimeType(ContentService.MimeType.TEXT);
  }
}
