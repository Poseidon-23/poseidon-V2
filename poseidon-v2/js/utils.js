/* ==================== SANITIZATION & SECURITY ==================== */

/**
 * Sanitize HTML to prevent XSS attacks
 * @param {string} str - Input string to sanitize
 * @returns {string} - Sanitized string safe for HTML insertion
 */
function sanitizeHTML(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/**
 * Sanitize text input (trim and clean)
 * @param {string} str - Input string
 * @returns {string} - Trimmed and cleaned string
 */
function sanitizeText(str) {
  return String(str || '').trim().replace(/\s+/g, ' ');
}

/* (removed unused helper: escapeRegExp) */

/* ==================== ERROR HANDLING ==================== */

const firebaseErrors = {
  // requirement: kalau email tidak terdaftar, berikan petunjuk pendaftaran
  'auth/user-not-found': 'Email tidak terdaftar. Silakan daftar terlebih dahulu.',
  // requirement: salah password tetap dapat peringatan yang jelas
  'auth/wrong-password': 'Password salah. Coba lagi.',
  'auth/email-already-in-use': 'Email sudah terdaftar. Silakan masuk.',
  'auth/weak-password': 'Password terlalu lemah. Gunakan min. 8 karakter.',
  'auth/too-many-requests': 'Terlalu banyak percobaan. Coba lagi nanti.',
  'auth/network-request-failed': 'Koneksi internet bermasalah.',
  'auth/invalid-email': 'Format email tidak valid.',
  // seringnya Firebase mengembalikan invalid-credential untuk skenario email/password salah
  'auth/invalid-credential': 'Email atau password salah. Periksa kembali atau daftar jika belum punya akun.',
  // beberapa versi/endpoint Firebase mengembalikan ini untuk email/password yang tidak cocok
  'auth/invalid-login-credentials': 'Email atau password salah. Periksa kembali atau daftar jika belum punya akun.',
  'auth/operation-not-allowed': 'Pembuatan akun saat ini tidak diaktifkan.',
  'auth/popup-closed-by-user': 'Popup ditutup sebelum proses selesai.',
  'auth/popup-blocked': 'Popup diblokir oleh browser. Izinkan popup untuk situs ini.',
};

/**
 * Get user-friendly error message from Firebase error
 * @param {Error} error - Firebase error object
 * @returns {string} - Friendly error message
 */
function getFriendlyError(error) {
  if (!error) return 'Terjadi kesalahan. Silakan coba lagi.';
  const code = error.code || '';
  const message = error.message || '';

  // Case: code spesifik dulu
  if (firebaseErrors[code]) {
    return firebaseErrors[code];
  }

  // Heuristic untuk Firebase yang kadang mengembalikan invalid-credential
  // padahal harusnya bisa dibedakan user-not-found vs wrong-password.
  if (code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials') {
    const msg = message || '';

    const looksUserNotFound = /user[-\s]?not[-\s]?found|no user|tidak terdaftar/i.test(msg);
    const looksWrongPassword = /wrong password|bad password|password salah/i.test(msg);

    if (looksUserNotFound) return 'Email tidak terdaftar. Silakan daftar terlebih dahulu.';
    if (looksWrongPassword) return 'Password salah. Coba lagi.';

    // fallback tetap kalau tidak bisa dipastikan
    return 'Email atau password salah. Periksa kembali atau daftar jika belum punya akun.';
  }

  // extra guard: beberapa kondisi tidak pakai kode standar,
  // tapi mengandung teks "user-not-found" / "no user".
  if (/user[-\s]?not[-\s]?found|no user|tidak terdaftar/i.test(message)) {
    return 'Email tidak terdaftar. Silakan daftar terlebih dahulu.';
  }

  // Check for network-related errors
  if (/network|koneksi|Failed to fetch|timeout|abort/i.test(message)) {
    return 'Koneksi internet bermasalah. Silakan periksa koneksi Anda.';
  }

  // Check for permission errors
  if (/permission|denied|blocked/i.test(message)) {
    return 'Akses ditolak. Silakan periksa pengaturan browser Anda.';
  }

  // Fallback to original message or generic
  return message || 'Terjadi kesalahan. Silakan coba lagi.';
}

/**
 * Log error with context for debugging
 * @param {string} context - Error context (e.g., 'login', 'register')
 * @param {Error} error - Error object
 */
function logError(context, error) {
  if (window.APP_CONFIG?.debug) {
    console.error(`[${context}]`, error);
  }
  // In production, you might send this to an error tracking service
}

/* ==================== NOTIFICATION SYSTEM ==================== */

/**
 * Show notification toast
 * @param {string} message - Notification message
 * @param {string} type - Type: 'info', 'success', 'warning', 'error'
 * @param {number} durationMs - Duration in milliseconds (0 = no auto-close)
 */
function notify(message, type = 'info', durationMs = 0) {
  // Use config timeout if not specified (0 means no auto-close for info, but others get default)
  if (durationMs === 0 && type !== 'info') {
    durationMs = window.APP_CONFIG?.timeouts?.toast || 3500;
  }

  const shouldDebugLog = window.APP_CONFIG?.debug;

  // Use the new toast.js API: window.toast.show(message, type, durationMs)
  if (window.toast && typeof window.toast.show === 'function') {
    try {
      if (shouldDebugLog) {
        console.log('NOTIFICATION: calling toast.show', { type, durationMs, message });
      }

      window.toast.show(message, type, durationMs);

      const container = document.getElementById('poseidon-toast-container');
      if (!container) {
        if (shouldDebugLog) {
          console.warn('NOTIFICATION: toast container not found after show()', { type, message });
        }
      } else {
        if (shouldDebugLog) {
          console.log('NOTIFICATION: toast container childCount', container.children.length);
        }
      }
      return;
    } catch (e) {
      if (shouldDebugLog) {
        console.error('NOTIFICATION: toast.show failed, falling back to inline toast.', {
          type,
          message,
          toastError: e,
        });
      }
      // continue to fallback UI below
    }
  }

  // Hard fallback: inline toast so notification NEVER disappears silently
  try {
    const toast = document.createElement('div');
    toast.setAttribute('role', 'alert');

    const palette = {
      success: { bg: '#dcfce7', border: '#bbf7d0', fg: '#166534' },
      error: { bg: '#fee2e2', border: '#fecaca', fg: '#991b1b' },
      warning: { bg: '#fef3c7', border: '#fde68a', fg: '#92400e' },
      info: { bg: '#dbeafe', border: '#bfdbfe', fg: '#1d4ed8' },
    };

    const p = palette[type] || palette.info;

    toast.style.cssText =
      'position: fixed;' +
      'top: 24px;' +
      'right: 24px;' +
      'z-index: 99999;' +
      'padding: 14px 16px;' +
      'border-radius: 14px;' +
      'background: ' +
      p.bg +
      ';' +
      'border: 1px solid ' +
      p.border +
      ';' +
      'color: ' +
      p.fg +
      ';' +
      'box-shadow: 0 10px 40px rgba(13, 27, 62, 0.10);' +
      'max-width: calc(100vw - 32px);' +
      'font-weight: 800;' +
      'letter-spacing: -0.01em;' +
      'display: flex;' +
      'align-items: flex-start;' +
      'gap: 10px;';

    const icon = document.createElement('div');
    icon.style.cssText =
      'width: 26px;' +
      'height: 26px;' +
      'border-radius: 10px;' +
      'background: rgba(255,255,255,0.6);' +
      'border: 1px solid rgba(0,0,0,0.06);' +
      'display: flex;' +
      'align-items: center;' +
      'justify-content: center;' +
      'flex-shrink: 0;';

    const iconText = (type === 'success') ? '✓' : (type === 'error') ? '!' : (type === 'warning') ? '⚠' : 'i';
    icon.textContent = iconText;

    const content = document.createElement('div');
    content.style.cssText =
      'font-size: 0.95rem;' +
      'line-height: 1.35;' +
      'font-weight: 800;' +
      'max-width: 420px;' +
      'word-break: break-word;';
    content.textContent = message;

    toast.appendChild(icon);
    toast.appendChild(content);

    document.body.appendChild(toast);

    const autoMs =
      (typeof durationMs === 'number' && durationMs > 0)
        ? durationMs
        : (type === 'info' ? 4500 : (window.APP_CONFIG?.timeouts?.toast || 3500));

    if (autoMs > 0) {
      setTimeout(() => {
        if (toast && toast.parentElement) toast.remove();
      }, autoMs);
    }
  } catch (e) {
    // Fallback: log to console only in debug
    if (window.APP_CONFIG?.debug) {
      if (type === 'error') console.error('NOTIFICATION:', message);
      else console.log('NOTIFICATION:', message);
    }
  }
}

/* ==================== DOM HELPERS ==================== */

/**
 * Get DOM element by ID with null safety
 * @param {string} id - Element ID
 * @returns {HTMLElement|null} - Element or null if not found
 */
function getEl(id) {
  return typeof id === 'string' ? document.getElementById(id) : null;
}

/**
 * Set loading state on a button
 * @param {HTMLElement} btn - Button element
 * @param {string} loadingText - HTML content to show while loading
 */
function setLoading(btn, loadingText) {
  if (!btn) return;

  // Store original state
  if (btn.dataset.originalHtml === undefined) {
    btn.dataset.originalHtml = btn.innerHTML;
  }
  if (btn.dataset.originalDisabled === undefined) {
    btn.dataset.originalDisabled = btn.disabled.toString();
  }

  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.innerHTML = loadingText || '<span class="spinner"></span> Memproses...';
}

/**
 * Reset button from loading state
 * @param {HTMLElement} btn - Button element
 */
function resetLoading(btn) {
  if (!btn) return;

  btn.disabled = btn.dataset.originalDisabled === 'true';
  btn.removeAttribute('aria-busy');

  if (btn.dataset.originalHtml !== undefined) {
    btn.innerHTML = btn.dataset.originalHtml;
    delete btn.dataset.originalHtml;
  }
  if (btn.dataset.originalDisabled !== undefined) {
    delete btn.dataset.originalDisabled;
  }
}

/**
 * Safely add event listener to element
 * @param {HTMLElement} el - Element
 * @param {string} eventName - Event name
 * @param {Function} handler - Event handler
 * @param {Object} options - Event listener options
 */
function safeAddEventListener(el, eventName, handler, options = {}) {
  if (!el) return;
  el.addEventListener(eventName, handler, options);
}

/**
 * Remove event listener safely
 * @param {HTMLElement} el - Element
 * @param {string} eventName - Event name
 * @param {Function} handler - Event handler
 */
function safeRemoveEventListener(el, eventName, handler) {
  if (!el) return;
  el.removeEventListener(eventName, handler);
}

/* ==================== FORM HANDLING ==================== */

/**
 * Bind submit handler to form with loading state management
 * @param {HTMLElement} formElement - Form element
 * @param {Function} getPayload - Function to get form payload
 * @param {Function} submitFn - Async submit handler
 */
function bindSubmit(formElement, getPayload, submitFn) {
  if (!formElement) return;

  formElement.addEventListener('submit', async (e) => {
    e.preventDefault();

    const btn = formElement.querySelector('.btn-auth-submit');
    if (!btn || btn.disabled) return;

    const originalText = btn.textContent;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Memproses...';
    btn.setAttribute('aria-busy', 'true');

    try {
      const payload = getPayload();
      await submitFn(payload, { btn, formElement });
    } catch (error) {
      logError('form-submit', error);
      const friendly = getFriendlyError(error);
      notify(friendly, 'error', 4000);
    } finally {
      btn.disabled = false;
      btn.textContent = originalText;
      btn.removeAttribute('aria-busy');
    }
  });
}

/* ==================== VALIDATION ==================== */

/**
 * Validate email format
 * @param {string} email - Email to validate
 * @returns {boolean} - True if valid
 */
function validateEmail(email) {
  if (!email) return false;
  const pattern = window.APP_CONFIG?.validation?.emailPattern || /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return pattern.test(email.trim());
}

/**
 * Validate WhatsApp number format
 * @param {string} wa - WhatsApp number to validate
 * @returns {boolean} - True if valid or empty
 */
function validateWA(wa) {
  if (!wa || wa.trim() === '') return true; // Optional field
  const pattern = window.APP_CONFIG?.validation?.waPattern || /^08[0-9]{8,13}$/;
  return pattern.test(wa.trim());
}

/**
 * Validate OTP code format
 * @param {string} code - OTP code to validate
 * @returns {boolean} - True if valid 6-digit number
 */
function validateOtp(code) {
  if (!code) return false;
  const length = window.APP_CONFIG?.validation?.otpLength || 6;
  const pattern = new RegExp(`^[0-9]{${length}}$`);
  return pattern.test(code.trim());
}

/**
 * Validate password strength
 * @param {string} password - Password to validate
 * @returns {Object} - Validation result with isValid and message
 */
function validatePassword(password) {
  const minLength = window.APP_CONFIG?.validation?.minPasswordLength || 8;

  if (!password || password.length < minLength) {
    return { isValid: false, message: `Password minimal ${minLength} karakter.` };
  }

  // Check for common weak passwords
  const weakPatterns = [
    /^(.)\1+$/, // All same character
    /^(123|abc|qwerty|password|admin)/i, // Common patterns
    /^\d+$/, // All numbers
    /^[a-z]+$/i, // All letters
  ];

  for (const pattern of weakPatterns) {
    if (pattern.test(password) && password.length < 12) {
      return {
        isValid: false,
        message: 'Password terlalu sederhana. Gunakan kombinasi huruf, angka, dan simbol.',
      };
    }
  }

  return { isValid: true, message: 'Password valid.' };
}

/* ==================== UTILITY FUNCTIONS ==================== */

/**
 * Debounce function to limit execution rate
 * @param {Function} func - Function to debounce
 * @param {number} wait - Wait time in ms
 * @returns {Function} - Debounced function
 */
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/**
 * Throttle function to limit execution rate
 * @param {Function} func - Function to throttle
 * @param {number} limit - Time limit in ms
 * @returns {Function} - Throttled function
 */
function throttle(func, limit) {
  let inThrottle;
  return function executedFunction(...args) {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

/**
 * Generate unique ID
 * @returns {string} - Unique ID
 */
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

/**
 * Format date to Indonesian locale
 * @param {Date|string} date - Date to format
 * @returns {string} - Formatted date string
 */
function formatDateID(date) {
  const d = new Date(date);
  return d.toLocaleDateString('id-ID', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Check if element is in viewport
 * @param {HTMLElement} el - Element to check
 * @returns {boolean} - True if in viewport
 */
function isInViewport(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

/* ==================== LOADING OVERLAY ==================== */

let loadingOverlayInstance = null;

/**
 * Create loading overlay element
 * @returns {HTMLElement} - Loading overlay element
 */
function createLoadingOverlay() {
  const overlay = document.createElement('div');
  overlay.id = 'global-loading-overlay';
  overlay.className = 'loading-overlay';
  overlay.innerHTML = `
    <div class="spinner spinner-lg" style="border-color: rgba(255,255,255,0.3); border-top-color: #F5C518;"></div>
    <div class="loading-text">Memproses...</div>
    <div class="loading-subtext">Harap tunggu sebentar</div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

/**
 * Show global loading overlay
 * @param {Object} options - Loading options
 * @param {string} options.message - Loading message
 * @param {string} options.subtext - Subtext message
 * @param {boolean} options.closable - Whether overlay can be closed by clicking
 */
function showLoading(options = {}) {
  const {
    message = 'Memproses...',
    subtext = 'Harap tunggu sebentar',
    closable = false
  } = options;

  if (!loadingOverlayInstance) {
    loadingOverlayInstance = createLoadingOverlay();
  }

  // Update content
  const textEl = loadingOverlayInstance.querySelector('.loading-text');
  const subtextEl = loadingOverlayInstance.querySelector('.loading-subtext');

  if (textEl) textEl.textContent = message;
  if (subtextEl) subtextEl.textContent = subtext;

  // Handle closable
  if (closable) {
    loadingOverlayInstance.style.cursor = 'pointer';
    loadingOverlayInstance.onclick = hideLoading;
  } else {
    loadingOverlayInstance.style.cursor = 'wait';
    loadingOverlayInstance.onclick = null;
  }

  // Show with animation
  requestAnimationFrame(() => {
    loadingOverlayInstance.classList.add('active');
  });

  // Prevent body scroll
  document.body.style.overflow = 'hidden';
}

/**
 * Hide global loading overlay
 */
function hideLoading() {
  if (loadingOverlayInstance) {
    loadingOverlayInstance.classList.remove('active');
    document.body.style.overflow = '';

    // Remove after animation
    setTimeout(() => {
      if (loadingOverlayInstance && !loadingOverlayInstance.classList.contains('active')) {
        loadingOverlayInstance.remove();
        loadingOverlayInstance = null;
      }
    }, 300);
  }
}

/**
 * Show loading with auto-hide after duration
 * @param {Object} options - Loading options
 * @param {number} options.duration - Duration in milliseconds
 */
function showLoadingAuto(options = {}) {
  const { duration = 3000, ...loadingOptions } = options;

  showLoading(loadingOptions);

  setTimeout(() => {
    hideLoading();
  }, duration);
}

// Export functions for module use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    sanitizeHTML, sanitizeText,
    getFriendlyError, logError,
    notify,
    getEl, setLoading, resetLoading, safeAddEventListener, safeRemoveEventListener,
    bindSubmit,
    validateEmail, validateWA, validateOtp, validatePassword,
    debounce, throttle, generateId, formatDateID, isInViewport
  };
}
