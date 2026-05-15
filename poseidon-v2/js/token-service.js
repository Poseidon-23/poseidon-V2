/* ==================== TOKEN SERVICE (Manual via Admin) ==================== */
/* global APP_CONFIG, getAuth, notify, callGAS */

/**
 * MVP: Pembayaran manual via admin.
 * - token balance dibaca dari Spreadsheet (melalui GAS)
 * - jika tidak cukup, UI akan menampilkan instruksi beli token via WA (yang sudah ada di index.html)
 *
 * NOTE: Action GAS belum dibuat di backend, jadi fungsi ini siap dipanggil
 * dengan kontrak action:
 *   - action: 'getTokenBalance' (uid, email) -> { success, balance, tokenByType? }
 */
(function () {
  'use strict';

  // Get auth + email
  function getCurrentEmail() {
    return window.auth?.currentUser?.email || '';
  }

  function getCurrentUid() {
    return window.auth?.currentUser?.uid || '';
  }

  async function fetchTokenBalance() {
    const uid = getCurrentUid();
    const email = getCurrentEmail();

    if (!uid) throw new Error('User belum login.');
    if (!email) throw new Error('Email user tidak ditemukan.');

    // callGAS sudah ada di app.js
    // Kontrak: callGAS(action, email, code?) -- tapi untuk action tanpa OTP,
    // di app.js callGAS signature: (action, email, code=null) dan mengirim body: action,email,(code)
    // Jadi untuk payload tambahan, kita pakai 'email' sebagai identifier + category lewat 'code' tidak cocok.
    // Solusi sementara: kita hanya kirim email sebagai parameter utama.
    // Nanti saat GAS siap menerima payload JSON/x-www-form-urlencoded lainnya,
    // signature callGAS bisa diperluas.
    //
    // Kirim uid supaya backend tidak bergantung pada mapping email->uid di sheet Users.
    // callGAS(action, email, codeOrNull, uidOrNull)
    const result = await window.callGAS('getTokenBalance', email, null, uid);

    if (!result || !result.success) {
      const msg = result?.message ? String(result.message) : 'Gagal memuat token.';
      throw new Error(msg);
    }

    return {
      balance: Number(result.balance ?? 0),
      tokenByType: result.tokenByType || null,
      debug: {
        request: { uid, email },
        response: {
          effectiveUid: result?.debug?.effectiveUid ?? null
        }
      }
    };
  }

  async function hasTokenForKecermatan(required = 1) {
    const { balance } = await fetchTokenBalance();
    return balance >= required;
  }

  window.tokenService = {
    fetchTokenBalance,
    hasTokenForKecermatan
  };

  console.log('🪙 tokenService loaded');
})();
