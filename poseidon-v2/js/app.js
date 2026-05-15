/* ==================== CONFIGURATION & FIREBASE INITIALIZATION ==================== */
/* global APP_CONFIG, FIREBASE_CONFIG */

// Initialize Firebase with config from config.js
firebase.initializeApp(window.FIREBASE_CONFIG || FIREBASE_CONFIG);

const auth = firebase.auth();
const db = firebase.firestore();

// Pastikan auth hanya bertahan sampai tab/sesi browser (agar setelah browser ditutup harus login ulang)
try {
  auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
} catch (e) {
  console.warn('Firebase auth setPersistence failed:', e);
}

// Force Firebase to recheck auth state when page is restored from bfcache (back-forward cache)
// This prevents stale auth state from allowing access after logout
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    // Page was restored from bfcache — avoid showing any stale greeting until auth/profile is refreshed
    try {
      const greetingEl = document.getElementById('dashboard-greeting');
      if (greetingEl) {
        greetingEl.textContent = '';
        greetingEl.style.visibility = 'hidden';
      }
    } catch (e) {}

    // Page was restored from bfcache — force Firebase to reload user from storage
    auth.authStateReady().then(() => {
      // Just force a re-read of currentUser to ensure session is fresh
      const user = auth.currentUser;
      if (!user) {
        // Already signed out — ensure user is on a public page
        const hash = (window.location.hash || '').replace('#', '');
        if (hash === 'dashboard' || hash === 'admin') {
          window.location.hash = 'home';
          window.location.reload();
        }
      }
    });
  }
});

// Expose for other modules (utils/auth)
window.auth = auth;
window.db = db;

// Enable offline persistence for Firestore with multi-tab synchronization
db.enablePersistence({ synchronizeTabs: true }).catch(err => {
  if (err.code === 'failed-precondition') {
    // Multiple tabs open - this shouldn't happen with synchronizeTabs: true
    console.warn('Firestore persistence failed: Multiple tabs open');
  } else if (err.code === 'unimplemented') {
    console.warn('Firestore persistence not supported in this browser');
  } else {
    console.warn('Firestore persistence failed:', err);
  }
});

/* ==================== MODAL MANAGEMENT ==================== */

/**
 * Open help modal with accessibility features
 */
function openHelpModal() {
  const modal = getEl('helpModal');
  if (modal) {
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    
    // Focus management for accessibility
    const closeButton = modal.querySelector('.modal-close');
    if (closeButton) closeButton.focus();
    
    // Trap focus within modal
    trapFocus(modal);
  }
}

/**
 * Close help modal
 */
function closeHelpModal() {
  const modal = getEl('helpModal');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }
}

/**
 * Open auth modal
 */
function openAuthModal() {
  const modal = getEl('authModal');
  if (modal) {
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    
    // Focus management
    const firstInput = modal.querySelector('input');
    if (firstInput) firstInput.focus();
    
    // Trap focus
    trapFocus(modal);
  }
}

/**
 * Close auth modal
 */

function closeAuthModal() {
  const modal = getEl('authModal');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    
    // Reset form states
    const loginForm = getEl('form-login');
    const registerForm = getEl('form-register');
    if (loginForm) loginForm.reset();
    if (registerForm) registerForm.reset();
  }
}

/**
 * Open forgot password modal
 */
function openForgotPasswordModal() {
  const modal = getEl('forgotPasswordModal');
  if (!modal) return;

  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  // Focus email input
  const emailInput = getEl('forgot-email');
  if (emailInput) {
    emailInput.focus();
  }
}

/**
 * Close forgot password modal
 */
function closeForgotPasswordModal() {
  const modal = getEl('forgotPasswordModal');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  const form = getEl('form-forgot-password');
  if (form) form.reset();
}

/**
 * Switch between login and register tabs
 * @param {string} mode - 'masuk' or 'daftar'
 */
function switchAuthTab(mode) {
  const tabs = document.querySelectorAll('.auth-tab');
  tabs.forEach((btn, i) => {
    const isActive = (mode === 'masuk' && i === 0) || (mode === 'daftar' && i === 1);
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive);
  });

  const loginForm = getEl('form-login');
  const registerForm = getEl('form-register');

  if (loginForm) {
    loginForm.style.display = mode === 'masuk' ? 'flex' : 'none';
    loginForm.setAttribute('aria-hidden', mode !== 'masuk');
  }
  if (registerForm) {
    registerForm.style.display = mode === 'daftar' ? 'flex' : 'none';
    registerForm.setAttribute('aria-hidden', mode !== 'daftar');
  }
}

/**
 * Toggle password visibility
 * @param {string} inputId - Input element ID
 * @param {HTMLElement} btn - Toggle button element
 */
function togglePass(inputId, btn) {
  const input = getEl(inputId);
  if (!input || !btn) return;

  const isCurrentlyHidden = input.type === 'password';
  input.type = isCurrentlyHidden ? 'text' : 'password';

  // Sesuai kebutuhan kamu:
  // - Saat input masih tersembunyi (••••) => tombol harus tampilkan icons.eyeOff
  // - Saat input sudah terlihat ("text") => tombol harus tampilkan icons.eye
  const iconSpan = btn.querySelector('.icon-sm');

  const nextIcon = isCurrentlyHidden ? icons.eyeOff : icons.eye;
  if (iconSpan) iconSpan.innerHTML = nextIcon;
  else btn.innerHTML = nextIcon; // fallback kalau markup tombol tidak sesuai

  btn.setAttribute(
    'aria-label',
    isCurrentlyHidden ? 'Sembunyikan password' : 'Tampilkan password'
  );
}

/* ==================== NAVIGATION ==================== */

let __poseidonRenderUnlocked = false;
function unlockPoseidonRender_() {
  if (__poseidonRenderUnlocked) return;
  __poseidonRenderUnlocked = true;
  try {
    document.documentElement.setAttribute('data-poseidon-render-ready', '1');
  } catch (e) {}
}

/**
 * Navigate to a page
 * @param {string} page - Page name
 */
function navigate(page) {
  // Hide all pages
  document.querySelectorAll('.page').forEach(el => {
    el.classList.remove('active');
    el.setAttribute('aria-hidden', 'true');
  });
  
  // Show target page
  const target = getEl(`page-${page}`);
  if (target) {
    target.classList.add('active');
    target.setAttribute('aria-hidden', 'false');
  }

  const currentHash = (window.location.hash || '').replace('#', '');
  const targetHash = String(page || '');

  // Update URL hash (guard to avoid re-entrant hashchange -> navigate())
  const shouldSetHash = currentHash !== targetHash;
  if (shouldSetHash) {
    window.location.hash = page;
  }
  
  // Scroll to top
  window.scrollTo(0, 0);
  
  // Update active nav link
  updateNavState(page);

  // Unhide UI only after routing finished (prevents landing flicker on refresh)
  unlockPoseidonRender_();
}

/**
 * Update navigation state based on current page
 * @param {string} page - Current page name
 */
function updateNavState(page) {
  const authBtn = document.querySelector('.nav-btn-masuk');
  if (authBtn) {
    if (page === 'dashboard') {
      authBtn.textContent = 'DASHBOARD';
      authBtn.onclick = () => navigate('dashboard');
    } else {
      authBtn.textContent = 'MASUK / DAFTAR';
      authBtn.onclick = () => openAuthModal();
    }
  }
}

/**
 * Close mobile menu
 */
function closeMobileMenu() {
  const menu = getEl('mobileMenu');
  if (menu) {
    menu.classList.remove('active');
    menu.setAttribute('aria-hidden', 'true');
  }
}

/**
 * Toggle mobile menu
 */
function toggleMobileMenu() {
  const menu = getEl('mobileMenu');
  if (menu) {
    const isOpen = menu.classList.toggle('active');
    menu.setAttribute('aria-expanded', isOpen);
    menu.setAttribute('aria-hidden', !isOpen);
  }
}

/**
 * Scroll to panduan section
 */
function scrollToPanduan() {
  closeMobileMenu();
  const el = getEl('panduan');
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ==================== FOCUS TRAP FOR ACCESSIBILITY ==================== */

/**
 * Trap focus within a modal for accessibility
 * @param {HTMLElement} modal - Modal element
 */
function trapFocus(modal) {
  if (!modal) return;

  const focusableElements = modal.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );

  // Guard: kalau tidak ada elemen fokusable, jangan pasang trap
  if (!focusableElements || focusableElements.length === 0) return;

  const firstElement = focusableElements[0];
  const lastElement = focusableElements[focusableElements.length - 1];

  // Guard ekstra
  if (!firstElement || !lastElement) return;

  const handleKeyDown = (e) => {
    if (e.key !== 'Tab') return;

    if (e.shiftKey && document.activeElement === firstElement) {
      e.preventDefault();
      lastElement.focus();
    } else if (!e.shiftKey && document.activeElement === lastElement) {
      e.preventDefault();
      firstElement.focus();
    }
  };

  modal.addEventListener('keydown', handleKeyDown, { once: false });
}

/* ==================== INITIALIZATION ==================== */

function isActiveExamInSessionStorage_() {
  try {
    const raw = sessionStorage.getItem('poseidon_exam_state_v1');
    if (!raw) return false;

    const data = JSON.parse(String(raw));
    if (!data || typeof data !== 'object') return false;
    if (!data.isActive) return false;
    if (data.hasSubmitted) return false;
    if (!data.sessionId || !data.category) return false;

    return true;
  } catch (e) {
    return false;
  }
}

// Handle page load and hash changes
window.addEventListener('load', () => {
  // If an exam session is active, force user to stay on the exam view (prevents flicker/bounce to dashboard)
  if (isActiveExamInSessionStorage_()) {
    navigate('exam');
    return;
  }

  const hash = (window.location.hash || '').substring(1) || 'home';
  navigate(hash);
});

window.addEventListener('hashchange', () => {
  // If an exam session is active, ignore hash changes that would bounce to dashboard/tab panels
  if (isActiveExamInSessionStorage_()) {
    const currentHash = (window.location.hash || '').replace('#', '');
    if (currentHash !== 'exam') navigate('exam');
    return;
  }

  const hash = (window.location.hash || '').substring(1) || 'home';
  navigate(hash);
});

/* ==================== MODAL EVENT HANDLERS ==================== */

// Close modals when clicking overlay
const modalOverlays = ['helpModal', 'authModal', 'otpModal', 'forgotPasswordModal'];
modalOverlays.forEach(modalId => {
  const modal = getEl(modalId);
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        switch (modalId) {
          case 'helpModal':
            closeHelpModal();
            break;
          case 'authModal':
            closeAuthModal();
            break;
          case 'otpModal':
            if (typeof closeOtpModal === 'function') closeOtpModal();
            break;
          case 'forgotPasswordModal':
            closeForgotPasswordModal();
            break;
        }
      }
    });
  }
});

// Close modals with ESC key
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;

  // Check modals in reverse order (topmost first)
  if (getEl('otpModal')?.classList.contains('active')) {
    if (typeof closeOtpModal === 'function') closeOtpModal();
    return;
  }

  if (getEl('authModal')?.classList.contains('active')) {
    closeAuthModal();
    return;
  }

  if (getEl('helpModal')?.classList.contains('active')) {
    closeHelpModal();
    return;
  }

  if (getEl('forgotPasswordModal')?.classList.contains('active')) {
    closeForgotPasswordModal();
    return;
  }
});

/* ==================== FORGOT PASSWORD (RESET) ==================== */

const forgotPasswordForm = getEl('form-forgot-password');

if (forgotPasswordForm) {
  safeAddEventListener(forgotPasswordForm, 'submit', async (e) => {
    e.preventDefault();

    const email = getEl('forgot-email')?.value?.trim() || '';
    if (!email) {
      notify('Email harus diisi.', 'warning');
      return;
    }

    try {
      // Use Firebase built-in reset email
      // Important: include actionCodeSettings.url so generated reset link has a valid Authorized domain.
      // For local testing via file://, window.location.origin can be "null" => fallback to Firebase Hosting default.
      const projectId =
        window.FIREBASE_CONFIG?.projectId || FIREBASE_CONFIG?.projectId || '';
      const firebaseDefaultResetUrl = projectId
        ? `https://${projectId}.web.app/`
        : '';

      const origin = window.location.origin;
      const safeOrigin = origin && origin !== 'null' ? origin : '';
      const resetUrl = safeOrigin || firebaseDefaultResetUrl;

      const actionCodeSettings = resetUrl
        ? { url: resetUrl }
        : undefined;

      if (actionCodeSettings) {
        await getAuth().sendPasswordResetEmail(email, actionCodeSettings);
      } else {
        // fallback: if we cannot build a safe URL, still try basic reset email
        await getAuth().sendPasswordResetEmail(email);
      }

      notify('Tautan reset password sudah dikirim ke email Anda.', 'success');

      // Close + reset
      closeForgotPasswordModal();
    } catch (error) {
      logError('forgot-password', error);

      // Give a clearer message if reset link domain is misconfigured
      const msg = error?.message ? String(error.message) : 'Gagal mengirim tautan reset.';
      notify(msg, 'error');
    }
  });
}

/* ==================== API COMMUNICATION ==================== */

/**
 * Call Google Apps Script backend
 * @param {string} action - Action to perform
 * @param {string} email - User email
 * @param {string|null} code - OTP code (optional)
 * @returns {Promise<Object>} - API response
 */
async function callGAS(action, email, code = null, uid = null) {
  const gasUrl = APP_CONFIG?.gasEndpoint || 'https://script.google.com/macros/s/AKfycbxUcf-PLFZHMcJeDk_Y0cyGWAjZLIrz1r9u8EOagD3hzkbjoyLArUo29UsPxDK5GWzz/exec';
  
  try {
    const body = new URLSearchParams();
    body.append('action', action);
    body.append('email', email);
    if (code !== null) body.append('code', code);
    if (uid) body.append('uid', uid);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), APP_CONFIG?.timeouts?.api || 15000);

    const response = await fetch(gasUrl, { 
      method: 'POST', 
      body, 
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });
    
    clearTimeout(timeout);
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    return await response.json();
  } catch (error) {
    logError('GAS-call', error);
    if (error.name === 'AbortError') {
      return { success: false, message: 'Server tidak merespons. Coba lagi.' };
    }
    return { success: false, message: 'Gagal menghubungi server. Periksa koneksi Anda.' };
  }
}

/* ==================== NAVBAR SCROLL EFFECT ==================== */

const navbar = document.getElementById('navbar');

if (navbar) {
  const handleScroll = throttle(() => {
    const currentScrollY = window.scrollY;
    
    if (currentScrollY > 50) {
      navbar.style.boxShadow = '0 4px 30px rgba(0, 0, 0, 0.5)';
    } else {
      navbar.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.3)';
    }
    
  }, 100);

  window.addEventListener('scroll', handleScroll, { passive: true });
}

/* ==================== PERFORMANCE OPTIMIZATIONS ==================== */

// Lazy load non-critical elements
function lazyLoadImages() {
  const images = document.querySelectorAll('img[data-src]');
  const imageObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const img = entry.target;
        img.src = img.dataset.src;
        img.removeAttribute('data-src');
        observer.unobserve(img);
      }
    });
  });
  
  images.forEach(img => imageObserver.observe(img));
}

// Initialize lazy loading when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', lazyLoadImages);
} else {
  lazyLoadImages();
}

console.log('🔥 POSEIDON v2.0 Initialized');
