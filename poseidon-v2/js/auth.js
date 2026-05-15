/* ==================== AUTHENTICATION MODULE ==================== */
/* global navigate, callGAS, icons, firebase */
/* global notify, getEl, setLoading, resetLoading, safeAddEventListener, bindSubmit */
/* global validateEmail, validateWA, validateOtp, validatePassword, sanitizeText, sanitizeHTML, getFriendlyError, logError */
/* global APP_CONFIG */

// Get auth and db instances from window (provided by app.js)
function getAuth() {
  return window.auth;
}

function getDb() {
  return window.db;
}

/* ==================== STATE MANAGEMENT ==================== */

let pendingRegistration = null;
let otpSendLock = false;
let otpVerifyLock = false;
let otpSendCooldown = false;

// Lock timeout IDs for cleanup
let otpSendLockTimeout = null;
let otpVerifyLockTimeout = null;
let otpCooldownTimeout = null;

/**
 * Clear all locks and timeouts
 */
function clearAllLocks() {
  otpSendLock = false;
  otpVerifyLock = false;
  otpSendCooldown = false;
  
  if (otpSendLockTimeout) {
    clearTimeout(otpSendLockTimeout);
    otpSendLockTimeout = null;
  }
  if (otpVerifyLockTimeout) {
    clearTimeout(otpVerifyLockTimeout);
    otpVerifyLockTimeout = null;
  }
  if (otpCooldownTimeout) {
    clearTimeout(otpCooldownTimeout);
    otpCooldownTimeout = null;
  }
}

// Auto-clear locks after timeout to prevent stuck state
function setLockTimeout(lockName, timeoutMs = 30000) {
  const timeoutId = setTimeout(() => {
    console.warn(`[${lockName}] Lock timeout cleared after ${timeoutMs}ms`);
    if (lockName === 'send') otpSendLock = false;
    if (lockName === 'verify') otpVerifyLock = false;
  }, timeoutMs);
  
  if (lockName === 'send') otpSendLockTimeout = timeoutId;
  if (lockName === 'verify') otpVerifyLockTimeout = timeoutId;
}

/* ==================== OTP MODAL MANAGEMENT ==================== */

function openOtpModal() {
  const modal = getEl('otpModal');
  if (!modal) return;
  
  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  clearAllLocks();

  const otpInput = getEl('otp-code');
  if (otpInput) {
    otpInput.value = '';
    otpInput.focus();
  }
  
  const resendLink = getEl('resend-otp-modal');
  if (resendLink) {
    resendLink.removeAttribute('aria-disabled');
    resendLink.style.pointerEvents = '';
    resendLink.style.opacity = '';
    resendLink.textContent = 'Kirim ulang';
  }
}

function closeOtpModal({ keepPending = false } = {}) {
  const modal = getEl('otpModal');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  if (!keepPending) {
    pendingRegistration = null;
  }

  clearAllLocks();
}

/* ==================== AUTHENTICATION ==================== */

async function performLogin(email, password) {
  if (!email || !password) throw new Error('Email dan password harus diisi.');
  if (!validateEmail(email)) throw new Error('Format email tidak valid.');
  
  try {
    return await getAuth().signInWithEmailAndPassword(email, password);
  } catch (error) {
    logError('login', error);
    throw error;
  }
}

async function getRoleSafelyFromFirestore() {
  const user = window.auth?.currentUser || null;
  if (!user) return null;
  try {
    const snap = await getDb().collection('users').doc(user.uid).get();
    if (!snap.exists) return null;
    return snap.data()?.role ?? null;
  } catch (e) {
    logError('getRoleSafelyFromFirestore', e);
    return null;
  }
}

function redirectByRole(role) {
  const normalizedRole = role || '';
  if (normalizedRole === 'super_admin' || normalizedRole === 'admin_soal') {
    navigate('admin');
    return;
  }
  navigate('dashboard');
}

async function handlePostAuthRedirect({ successMessage } = {}) {
  if (successMessage) notify(successMessage, 'success');
  const role = await getRoleSafelyFromFirestore();
  redirectByRole(role);
}

async function handleRegister(namaDepan, namaBelakang, email, password, wa, gender, btnElement) {
  const btn = btnElement || null;
  // Nama disimpan sebagai plain text. Jangan pakai sanitizeHTML (akan mengubah karakter menjadi entity seperti &).
  const namaLengkap = sanitizeText((sanitizeText(namaDepan) + ' ' + sanitizeText(namaBelakang)).trim());

  if (!namaLengkap || !namaDepan.trim()) { notify('Nama depan harus diisi.', 'error'); return; }
  if (!gender) { notify('Pilih jenis kelamin.', 'error'); return; }
  if (!validateEmail(email)) { notify('Format email tidak valid.', 'error'); return; }
  if (!validateWA(wa)) { notify('Format nomor WA tidak valid.', 'error'); return; }
  
  const passwordValidation = validatePassword(password);
  if (!passwordValidation.isValid) { notify(passwordValidation.message, 'error'); return; }

  if (otpSendLock) { notify('Sedang memproses, harap tunggu.', 'warning'); return; }
  
  otpSendLock = true;
  setLockTimeout('send');

  pendingRegistration = { 
    nama: namaLengkap, 
    email: sanitizeText(email).toLowerCase(), 
    password, 
    wa: sanitizeText(wa), 
    gender 
  };

  try {
    if (btn) setLoading(btn, '<span class="spinner"></span> Mengirim OTP...');
    const result = await callGAS('sendOtp', pendingRegistration.email);

    if (result.success) {
      if (typeof closeAuthModal === 'function') closeAuthModal();
      openOtpModal();
      notify('OTP dikirim. Silakan cek email Anda.', 'success');
    } else {
      notify('Gagal mengirim OTP: ' + (result.message || 'Coba lagi.'), 'error');
      pendingRegistration = null;
    }
  } catch (error) {
    logError('register-send-otp', error);
    notify('Gagal mengirim OTP.', 'error');
    pendingRegistration = null;
  } finally {
    otpSendLock = false;
    if (otpSendLockTimeout) { clearTimeout(otpSendLockTimeout); otpSendLockTimeout = null; }
    if (btn) resetLoading(btn);
  }
}

function buildRegisterPayload(selectors) {
  return {
    namaDepan: getEl(selectors.namaDepanId)?.value?.trim() || '',
    namaBelakang: getEl(selectors.namaBelakangId)?.value?.trim() || '',
    email: getEl(selectors.emailId)?.value?.trim() || '',
    password: getEl(selectors.passwordId)?.value || '',
    wa: getEl(selectors.waId)?.value?.trim() || '',
    gender: getEl(selectors.genderId)?.value || ''
  };
}

function attachRegisterHandler({ formId, selectors, getBtn }) {
  const form = getEl(formId);
  if (!form) return;
  safeAddEventListener(form, 'submit', async function (e) {
    e.preventDefault();
    const btn = getBtn ? getBtn() : null;
    const payload = buildRegisterPayload(selectors);
    await handleRegister(payload.namaDepan, payload.namaBelakang, payload.email, payload.password, payload.wa, payload.gender, btn);
  });
}

/* ==================== FORM LISTENERS (LOGIN WITH LAZY SYNC) ==================== */

// Login modal form
bindSubmit(
  getEl('form-login'),
  () => ({
    email: getEl('login-email')?.value?.trim() || '',
    password: getEl('login-password')?.value || '',
    mode: 'modal'
  }),
  async (payload) => {
    notify('Memproses login...', 'info', 2500);
    try {
      const userCredential = await performLogin(payload.email, payload.password);
      const user = userCredential.user;

      // --- KODE SYNC UNTUK USER EKSISTING (LAZY SYNC) ---
      try {
        const userSnap = await getDb().collection('users').doc(user.uid).get();
        if (userSnap.exists) {
          const u = userSnap.data();
          await callGAS('syncUserToSheet', user.email, JSON.stringify({
            uid: user.uid,
            nama: u.nama || '',
            noWa: u.noWa || '',
            gender: u.gender || '',
            role: u.role || 'user',
            isVerified: u.isVerified !== false,
            createdAt: u.createdAt?.toDate ? u.createdAt.toDate().toISOString() : u.createdAt
          }));
        }
      } catch (syncErr) {
        console.warn('Sync ke Sheets saat login tertunda:', syncErr);
      }
      // --------------------------------------------------

      if (typeof closeAuthModal === 'function') closeAuthModal();
      notify('Login berhasil! Memuat dashboard...', 'success');
      setTimeout(() => {
        handlePostAuthRedirect({ successMessage: null }).catch(() => navigate('dashboard'));
      }, APP_CONFIG?.timeouts?.navigationDelay || 250);
    } catch (error) {
      throw error;
    }
  }
);

// Login page form
bindSubmit(
  getEl('form-login-page'),
  () => ({
    email: getEl('login-email-page')?.value?.trim() || '',
    password: getEl('login-password-page')?.value || '',
    mode: 'page'
  }),
  async (payload) => {
    notify('Memproses login...', 'info', 2500);
    try {
      const userCredential = await performLogin(payload.email, payload.password);
      const user = userCredential.user;

      // --- KODE SYNC UNTUK USER EKSISTING (LAZY SYNC) ---
      try {
        const userSnap = await getDb().collection('users').doc(user.uid).get();
        if (userSnap.exists) {
          const u = userSnap.data();
          await callGAS('syncUserToSheet', user.email, JSON.stringify({
            uid: user.uid,
            nama: u.nama || '',
            noWa: u.noWa || '',
            gender: u.gender || '',
            role: u.role || 'user',
            isVerified: u.isVerified !== false,
            createdAt: u.createdAt?.toDate ? u.createdAt.toDate().toISOString() : u.createdAt
          }));
        }
      } catch (syncErr) {
        console.warn('Sync ke Sheets saat login tertunda:', syncErr);
      }
      // --------------------------------------------------

      notify('Login berhasil! Memuat dashboard...', 'success');
      setTimeout(() => {
        handlePostAuthRedirect({ successMessage: null }).catch(() => navigate('dashboard'));
      }, 200);
    } catch (error) {
      throw error;
    }
  }
);

// Register modal form
attachRegisterHandler({
  formId: 'form-register',
  selectors: {
    namaDepanId: 'reg-nama-depan',
    namaBelakangId: 'reg-nama-belakang',
    emailId: 'reg-email',
    passwordId: 'reg-password',
    waId: 'reg-wa',
    genderId: 'reg-gender'
  },
  getBtn: () => getEl('btn-register-modal')
});

// Register page form
attachRegisterHandler({
  formId: 'form-register-page',
  selectors: {
    namaDepanId: 'reg-nama-depan-page',
    namaBelakangId: 'reg-nama-belakang-page',
    emailId: 'reg-email-page',
    passwordId: 'reg-password-page',
    waId: 'reg-wa-page',
    genderId: 'reg-gender-page'
  },
  getBtn: () => getEl('btn-register-page')
});

/* ==================== OTP VERIFICATION & SYNC ==================== */

const otpVerifyForm = getEl('form-otp-verify');
const otpInput = getEl('otp-code');

safeAddEventListener(otpVerifyForm, 'submit', async function (e) {
  e.preventDefault();
  if (otpVerifyLock) { notify('Sedang memproses.', 'warning'); return; }

  const code = otpInput?.value?.trim() || '';
  if (!code) { notify('Masukkan kode OTP.', 'warning'); otpInput?.focus(); return; }
  if (!pendingRegistration) { notify('Sesi kadaluarsa.', 'error'); closeOtpModal(); return; }
  if (!validateOtp(code)) { notify('OTP harus 6 digit.', 'error'); return; }

  otpVerifyLock = true;
  setLockTimeout('verify');
  const otpBtn = getEl('btn-otp-verify');
  const resendLink = getEl('resend-otp-modal');

  if (resendLink) {
    resendLink.setAttribute('aria-disabled', 'true');
    resendLink.style.pointerEvents = 'none';
    resendLink.style.opacity = '0.7';
  }

  try {
    if (otpBtn) setLoading(otpBtn, '<span class="spinner"></span> Verifikasi...');
    const result = await callGAS('verifyOtp', pendingRegistration.email, code);

    if (!result.success) {
      notify('Verifikasi gagal: ' + (result?.message || ''), 'error');
      return;
    }

    notify('OTP valid. Membuat akun...', 'success');
    if (otpBtn) setLoading(otpBtn, '<span class="spinner"></span> Membuat akun...');

    let userCredential;
    try {
      userCredential = await getAuth().createUserWithEmailAndPassword(
        pendingRegistration.email,
        pendingRegistration.password
      );
    } catch (authError) {
      notify(`Gagal membuat akun: ${authError?.message || 'Error tidak dikenal'}`, 'error');
      return;
    }

    const user = userCredential.user;

    // 1. Simpan ke Firestore
    try {
      await getDb().collection('users').doc(user.uid).set({
        nama: pendingRegistration.nama,
        email: pendingRegistration.email,
        gender: pendingRegistration.gender,
        noWa: pendingRegistration.wa,
        role: 'user',
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        isVerified: true,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });

      // 2. --- KODE SYNC PENDAFTARAN BARU KE SHEETS ---
      await callGAS('syncUserToSheet', pendingRegistration.email, JSON.stringify({
        uid: user.uid,
        nama: pendingRegistration.nama,
        noWa: pendingRegistration.wa,
        gender: pendingRegistration.gender,
        role: 'user',
        isVerified: true,
        createdAt: new Date().toISOString() // Berikan timestamp fallback dari frontend
      }));
      // ----------------------------------------------

    } catch (firestoreError) {
      logError('otp-verify-firestore', firestoreError);
      notify('Akun dibuat tetapi ada kendala sinkronisasi. Hubungi admin.', 'warning');
    }

    pendingRegistration = null;
    if (otpInput) otpInput.value = '';
    closeOtpModal();
    
    setTimeout(() => {
      handlePostAuthRedirect({ successMessage: 'Akun berhasil dibuat! Memuat...' }).catch(() => navigate('dashboard'));
    }, APP_CONFIG?.timeouts?.navigationDelay || 250);

  } catch (error) {
    logError('otp-verify', error);
    notify('Terjadi kesalahan tak terduga.', 'error');
  } finally {
    otpVerifyLock = false;
    if (otpVerifyLockTimeout) { clearTimeout(otpVerifyLockTimeout); otpVerifyLockTimeout = null; }
    if (otpBtn) resetLoading(otpBtn);
    if (resendLink) {
      resendLink.removeAttribute('aria-disabled');
      resendLink.style.pointerEvents = '';
      resendLink.style.opacity = '';
    }
  }
});

/* ==================== RESEND OTP ==================== */

const resendOtpLink = getEl('resend-otp-modal');

safeAddEventListener(resendOtpLink, 'click', async (e) => {
  e.preventDefault();
  if (otpSendCooldown) { notify('Harap tunggu.', 'warning'); return; }
  if (!pendingRegistration || !pendingRegistration.email) {
    notify('Sesi kadaluarsa.', 'error'); closeOtpModal(); return;
  }
  if (otpSendLock) { notify('Sedang memproses.', 'warning'); return; }

  otpSendLock = true;
  setLockTimeout('send');
  otpSendCooldown = true;

  otpCooldownTimeout = setTimeout(() => {
    otpSendCooldown = false;
    if (resendOtpLink) {
      resendOtpLink.textContent = 'Kirim ulang';
      resendOtpLink.removeAttribute('aria-disabled');
      resendOtpLink.style.pointerEvents = '';
      resendOtpLink.style.opacity = '';
    }
  }, APP_CONFIG?.timeouts?.otpResend || 60000);

  if (resendOtpLink) {
    resendOtpLink.textContent = 'Mengirim...';
    resendOtpLink.setAttribute('aria-disabled', 'true');
    resendOtpLink.style.pointerEvents = 'none';
    resendOtpLink.style.opacity = '0.7';
  }

  try {
    const result = await callGAS('sendOtp', pendingRegistration.email);
    notify(result.success ? 'Kode OTP baru dikirim.' : ('Gagal: ' + result.message), result.success ? 'success' : 'error');
    if (otpInput) { otpInput.value = ''; otpInput.focus(); }
  } catch (error) {
    logError('resend-otp', error);
    notify('Gagal mengirim OTP.', 'error');
  } finally {
    otpSendLock = false;
    if (otpSendLockTimeout) { clearTimeout(otpSendLockTimeout); otpSendLockTimeout = null; }
  }
});

/* ==================== LOGOUT ==================== */

safeAddEventListener(getEl('btn-logout'), 'click', async () => {
  try {
    await getAuth().signOut();
    notify('Anda telah keluar.', 'info', 3000);
    window.location.replace(window.location.href.split('#')[0] + '#home');
    window.location.reload(true);
  } catch (error) {
    logError('logout', error);
    notify('Gagal keluar.', 'error');
  }
});

/* ==================== AUTH STATE OBSERVER ==================== */

function initAuthObserver() {
  if (!window.auth) { setTimeout(initAuthObserver, 100); return; }
  getAuth().onAuthStateChanged(user => {
    const currentHash = (window.location.hash || '').replace('#', '');
    const authBtn = document.querySelector('.nav-btn-masuk');

    if (authBtn) {
      if (user) {
        authBtn.textContent = 'DASHBOARD';
        authBtn.onclick = () => navigate('dashboard');
      } else {
        authBtn.textContent = 'MASUK / DAFTAR';
        authBtn.onclick = () => openAuthModal();
      }
    }

    if (user && (currentHash === 'login' || currentHash === 'register')) {
      handlePostAuthRedirect({ successMessage: null }).catch(() => navigate('dashboard'));
      return;
    }

    if (!user && (currentHash === 'admin' || currentHash === 'page-admin' || currentHash === 'page-admin-dashboard' || currentHash === 'admin-dashboard')) {
      notify('Silakan masuk terlebih dahulu.', 'warning');
      navigate('home');
      return;
    }
  });
}

initAuthObserver();
window.addEventListener('beforeunload', () => clearAllLocks());

console.log('🔐 POSEIDON Auth Module (Full + Login Sync) Loaded');
