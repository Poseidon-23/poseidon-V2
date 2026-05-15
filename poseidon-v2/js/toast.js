/**
 * POSEIDON v2.0 Toast Notification System
 * - Premium Light Theme
 * - Non-blocking True Toast (Top Right)
 * - Multiple toast stacking support
 */
(function () {
  'use strict';

  const CONTAINER_ID = 'poseidon-toast-container';

  // Icon SVG definitions
  const icons = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'
  };

  // Type configuration (Light Theme)
  const typeConfig = {
    success: {
      color: '#16a34a',
      bgColor: '#dcfce7',
      borderColor: '#bbf7d0',
      label: 'Berhasil'
    },
    error: {
      color: '#dc2626',
      bgColor: '#fee2e2',
      borderColor: '#fecaca',
      label: 'Gagal'
    },
    warning: {
      color: '#d97706',
      bgColor: '#fef3c7',
      borderColor: '#fde68a',
      label: 'Peringatan'
    },
    info: {
      color: '#2563eb',
      bgColor: '#dbeafe',
      borderColor: '#bfdbfe',
      label: 'Informasi'
    }
  };

  function getTypeConfig(type) {
    return typeConfig[type] || typeConfig.info;
  }

  function getContainer() {
    let container = document.getElementById(CONTAINER_ID);
    if (!container) {
      container = document.createElement('div');
      container.id = CONTAINER_ID;
      container.style.cssText = 
        'position: fixed;' +
        'top: 24px;' +
        'right: 24px;' +
        'z-index: 9999;' +
        'display: flex;' +
        'flex-direction: column;' +
        'gap: 12px;' +
        'pointer-events: none;';
      // Mobile adjustment
      const style = document.createElement('style');
      style.innerHTML = 
        '@media (max-width: 480px) {' +
          '#poseidon-toast-container {' +
            'top: 16px !important;' +
            'right: 16px !important;' +
            'left: 16px !important;' +
          '}' +
          '.poseidon-toast-item {' +
            'width: 100% !important;' +
          '}' +
        '}' +
        '@keyframes toastSlideIn {' +
          'from { transform: translateX(100%); opacity: 0; }' +
          'to { transform: translateX(0); opacity: 1; }' +
        '}' +
        '@keyframes toastSlideOut {' +
          'from { transform: translateX(0); opacity: 1; height: var(--toast-height); margin-bottom: 12px; }' +
          'to { transform: translateX(100%); opacity: 0; height: 0; margin-bottom: 0; padding: 0; border: 0; }' +
        '}' +
        '@keyframes toastProgress {' +
          'from { width: 100%; }' +
          'to { width: 0%; }' +
        '}';
      document.head.appendChild(style);
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(message, type = 'info', durationMs = 4000) {
    const container = getContainer();
    const config = getTypeConfig(type);
    
    const toast = document.createElement('div');
    toast.className = 'poseidon-toast-item';
    toast.setAttribute('role', 'alert');
    toast.style.cssText = 
      'background: #ffffff;' +
      'border: 1px solid #e2e8f0;' +
      'border-radius: 16px;' +
      'box-shadow: 0 10px 40px rgba(13, 27, 62, 0.08);' +
      'width: 340px;' +
      'padding: 16px;' +
      'display: flex;' +
      'gap: 16px;' +
      'align-items: flex-start;' +
      'position: relative;' +
      'overflow: hidden;' +
      'pointer-events: auto;' +
      'animation: toastSlideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;' +
      'transition: all 0.3s ease;';

    const progressColor = config.color;
    const progressHTML = durationMs > 0 ? 
      '<div style="position:absolute;bottom:0;left:0;right:0;height:4px;background:#f1f5f9;">' +
        '<div style="height:100%;width:100%;background:' + progressColor + ';animation:toastProgress ' + durationMs + 'ms linear forwards;"></div>' +
      '</div>'
     : '';

    // Build DOM without using innerHTML for dynamic `message` (avoid XSS).
    toast.innerHTML = 
      '<div style="' +
        'width: 40px; height: 40px;' +
        'border-radius: 12px;' +
        'background: ' + config.bgColor + ';' +
        'color: ' + config.color + ';' +
        'display: flex; align-items: center; justify-content: center;' +
        'flex-shrink: 0;' +
      '">' +
        '<div style="width: 20px; height: 20px;">' +
          icons[type] +
        '</div>' +
      '</div>' +
      '<div style="flex: 1; padding-top: 2px;">' +
        '<div style="font-size: 0.85rem; font-weight: 800; color: #1e293b; margin-bottom: 4px;">' +
          config.label +
        '</div>' +
        '<div class="toast-message" style="font-size: 0.9rem; color: #64748b; line-height: 1.4;"></div>' +
      '</div>' +
      '<button class="toast-close-btn" aria-label="Tutup" style="' +
        'background: none; border: none; cursor: pointer;' +
        'color: #94a3b8; padding: 4px; border-radius: 6px;' +
        'display: flex; align-items: center; justify-content: center;' +
        'transition: all 0.2s;' +
      '">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
      '</button>';

    const msgEl = toast.querySelector('.toast-message');
    if (msgEl) msgEl.textContent = String(message);

    container.appendChild(toast);
    
    // Auto calculate height for smooth collapse animation
    requestAnimationFrame(() => {
      toast.style.setProperty('--toast-height', toast.offsetHeight + 'px');
    });

    const closeToast = () => {
      toast.style.animation = 'toastSlideOut 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards';
      setTimeout(() => {
        if (toast.parentElement) {
          toast.remove();
        }
      }, 400); // Wait for animation
    };

    // Close button event
    const closeBtn = toast.querySelector('.toast-close-btn');
    closeBtn.addEventListener('click', closeToast);
    closeBtn.addEventListener('mouseover', () => closeBtn.style.background = '#f1f5f9');
    closeBtn.addEventListener('mouseout', () => closeBtn.style.background = 'none');

    // Auto close
    if (durationMs > 0) {
      setTimeout(closeToast, durationMs);
    }
  }

  // Backwards compatibility for close Popup
  function closePopup() {
    const container = document.getElementById(CONTAINER_ID);
    if (container) {
      container.innerHTML = '';
    }
  }

  window.toast = {
    show: showToast,
    success: (msg, ms) => showToast(msg, 'success', ms),
    error: (msg, ms) => showToast(msg, 'error', ms),
    warning: (msg, ms) => showToast(msg, 'warning', ms),
    info: (msg, ms) => showToast(msg, 'info', ms),
    close: closePopup
  };

  if (window.APP_CONFIG?.debug) {
    console.log('🔔 POSEIDON Premium Light Toast System Loaded');
  }
})();
