/**
 * POSEIDON v2.0 - Global Error Handler
 * Handles uncaught errors and provides user-friendly feedback
 */

(function() {
    'use strict';

    // Error tracking state
    const errorState = {
        errorCount: 0,
        lastError: null,
        maxErrors: 5,
        errorWindow: 60000, // 1 minute
        errors: []
    };

    /**
     * Log error to console and tracking system
     * @param {Error|Event} error - Error object or event
     * @param {string} source - Source of error (optional)
     * @param {number} lineno - Line number (optional)
     * @param {number} colno - Column number (optional)
     */
    function handleError(error, source, lineno, colno) {
        errorState.errorCount++;
        errorState.lastError = error;
        errorState.errors.push({
            error: error,
            source: source,
            lineno: lineno,
            colno: colno,
            timestamp: Date.now()
        });

        // Clean up old errors
        const cutoff = Date.now() - errorState.errorWindow;
        errorState.errors = errorState.errors.filter(e => e.timestamp > cutoff);

        // Log to console (in development)
        if (window.APP_CONFIG?.debug) {
            console.error('POSEIDON Error:', error);
            if (source) {
                console.error(`Source: ${source}:${lineno}:${colno}`);
            }
        }

        // Check if we should show error UI
        if (shouldShowErrorUI()) {
            showGlobalError();
        }

        // Auto-recover if possible
        attemptAutoRecovery(error);
    }

    /**
     * Determine if we should show error UI to user
     */
    function shouldShowErrorUI() {
        // Show if multiple errors in short time
        const recentErrors = errorState.errors.filter(e => 
            Date.now() - e.timestamp < 10000
        );
        
        return recentErrors.length >= 3;
    }

    /**
     * Show global error notification
     */
    function showGlobalError() {
        // Check if already showing
        if (document.getElementById('global-error-overlay')) {
            return;
        }

        // Create error overlay
        const overlay = document.createElement('div');
        overlay.id = 'global-error-overlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.85);
            z-index: 99999;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 20px;
            backdrop-filter: blur(8px);
        `;

        overlay.innerHTML = `
            <div style="
                background: white;
                border-radius: 24px;
                padding: 40px;
                max-width: 500px;
                width: 100%;
                text-align: center;
                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
                animation: modalIn 0.3s ease;
            ">
                <div style="
                    width: 64px;
                    height: 64px;
                    background: #fee2e2;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 24px;
                ">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="15" y1="9" x2="9" y2="15"/>
                        <line x1="9" y1="9" x2="15" y2="15"/>
                    </svg>
                </div>
                
                <h2 style="color: #1e293b; margin-bottom: 12px; font-weight: 900;">
                    Oops! Ada Masalah
                </h2>
                
                <p style="color: #64748b; margin-bottom: 24px; line-height: 1.6;">
                    Sistem mengalami beberapa kesalahan teknis. 
                    Jangan khawatir, data Anda aman. Silakan coba refresh halaman.
                </p>
                
                <div style="display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;">
                    <button onclick="location.reload()" style="
                        background: #F5C518;
                        color: #0d1b3e;
                        border: none;
                        padding: 12px 32px;
                        border-radius: 40px;
                        font-weight: 700;
                        cursor: pointer;
                        transition: all 0.2s;
                        font-family: 'Inter', sans-serif;
                    " onmouseover="this.style.transform='scale(1.05)'" onmouseout="this.style.transform='scale(1)'">
                        Refresh Halaman
                    </button>
                    
                    <button onclick="document.getElementById('global-error-overlay').remove()" style="
                        background: transparent;
                        color: #64748b;
                        border: 1px solid #e2e8f0;
                        padding: 12px 32px;
                        border-radius: 40px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: all 0.2s;
                        font-family: 'Inter', sans-serif;
                    " onmouseover="this.style.borderColor='#F5C518';this.style.color='#F5C518'" onmouseout="this.style.borderColor='#e2e8f0';this.style.color='#64748b'">
                        Tutup
                    </button>
                </div>
                
                <p style="color: #94a3b8; font-size: 0.8rem; margin-top: 24px;">
                    Jika masalah berlanjut, hubungi 
                    <a href="https://wa.me/6282235244480" target="_blank" style="color: #F5C518; text-decoration: none; font-weight: 600;">
                        Admin WhatsApp
                    </a>
                </p>
            </div>
        `;

        document.body.appendChild(overlay);

        // Add animation keyframes
        if (!document.getElementById('error-anim-style')) {
            const style = document.createElement('style');
            style.id = 'error-anim-style';
            style.textContent = `
                @keyframes modalIn {
                    from { opacity: 0; transform: scale(0.95) translateY(20px); }
                    to { opacity: 1; transform: scale(1) translateY(0); }
                }
            `;
            document.head.appendChild(style);
        }
    }

    /**
     * Attempt to auto-recover from error
     */
    function attemptAutoRecovery(error) {
        const errorMsg = error?.message || '';
        
        // Firebase connection errors - try to reconnect
        if (/network|connection|offline/i.test(errorMsg)) {
            console.log('Attempting to recover from network error...');
            // Could implement reconnection logic here
        }
        
        // Firebase auth errors - redirect to login
        if (/auth\/user-not-found|auth\/invalid-credential/i.test(errorMsg)) {
            if (typeof navigate === 'function') {
                navigate('login');
            }
        }
    }

    /**
     * Get error report for debugging
     */
    window.getErrorReport = function() {
        return {
            errorCount: errorState.errorCount,
            recentErrors: errorState.errors.slice(-5).map(e => ({
                message: e.error?.message || String(e.error),
                source: e.source,
                lineno: e.lineno,
                timestamp: new Date(e.timestamp).toISOString()
            })),
            userAgent: navigator.userAgent,
            url: window.location.href,
            timestamp: new Date().toISOString()
        };
    };

    // Global error handlers
    window.addEventListener('error', function(e) {
        handleError(e.error || e.message, e.filename, e.lineno, e.colno);
    });

    window.addEventListener('unhandledrejection', function(e) {
        handleError(e.reason, 'Promise Rejection');
    });

    // Handle Firebase errors via global handlers
    // Note: Global window.addEventListener('error') and 'unhandledrejection'
    // already capture Firebase errors, so no additional handling needed here.

    console.log('🛡️ POSEIDON Error Handler Loaded');
})();