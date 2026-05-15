/**
 * POSEIDON v2.0 - Configuration Module
 * Centralized configuration for the application
 * 
 * SECURITY NOTE: In production, Firebase config should be loaded from
 * environment variables or a secure endpoint. This file should be
 * excluded from version control in real deployments.
 */

// Application Constants
const APP_CONFIG = {
  // Application Info
  name: 'POSEIDON',
  version: '2.0',
  tagline: 'Sistem Evaluasi Zero Mistake',
  
  // API Endpoints
  gasEndpoint: 'https://script.google.com/macros/s/AKfycbxTwi1hWDAc32w86_hz2n8JKMUZGgYX_DzHzy2ib8SXVFEqwnD89XqMIIXHhpuLW9A5XQ/exec',
  waAdmin: '6282235244480',
  
  // Timeouts (in ms)
  timeouts: {
    api: 15000,
    otpResend: 60000,
    authStateCheck: 100,
    toast: 3500,
    navigationDelay: 250
  },
  
  // Validation Rules
  validation: {
    minPasswordLength: 8,
    otpLength: 6,
    waPattern: /^08[0-9]{8,13}$/,
    emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  },
  
  // UI Settings
  ui: {
    maxToastDuration: 10000,
    modalZIndex: 100,
    toastZIndex: 200
  }
};

// Firebase Configuration
// SECURITY: In production, load these from environment variables
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCZUuDH4USLRB3I2aCN8y7pYaralbVvx0k",
  authDomain: "poseidon-v2-fe933.firebaseapp.com",
  projectId: "poseidon-v2-fe933",
  storageBucket: "poseidon-v2-fe933.firebasestorage.app",
  messagingSenderId: "1027038353473",
  appId: "1:1027038353473:web:99ad02eb1331c0e63ccec0"
};

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { APP_CONFIG, FIREBASE_CONFIG };
} else {
  window.APP_CONFIG = APP_CONFIG;
  window.FIREBASE_CONFIG = FIREBASE_CONFIG;
}

console.log('⚙️ POSEIDON Configuration Loaded');
