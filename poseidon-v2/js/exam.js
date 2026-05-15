/**
 * POSEIDON CBT ENGINE - Akademik (Full Blueprint-ready)
 */

(function () {
  'use strict';

  const state = {
    isActive: false,
    // category dipakai oleh storage/resume dan backend re-derive (mis. 'inggris', 'numerik', dll)
    category: null,
    // categoryCode dipakai untuk backend re-derive question set (mis. 'inggris', 'numerik', dll)
    categoryCode: null,
    // accessLabel dipakai untuk menentukan FREE vs PREMIUM dari lobby backend (mis. 'free', 'premium')
    accessLabel: null,
    sessionId: null,
    currentQuestionIndex: 0,
    questions: [],
    answers: {}, // { [questionIndex]: { option: string|null, doubt: boolean } }
    timerInterval: null,
    durationSeconds: 0,
    timerExpiresAt: null, // epoch ms when timer hits 0
    hasSubmitted: false,
    hasViolation: false,

    // lastSubmit: for debugging/resume checks
    lastSubmit: null,
    lastSubmitReason: null,

    _antiCheatHandlers: null,

    // Jika user menekan quit saat proses resume masih async, jangan resume balik
    _resumeCancelled: false,

    // Track apakah sesi ini pernah berhasil masuk fullscreen (untuk resume butuh user gesture)
    wasFullscreen: false
  };

  async function fetchUserName_() {
    const user = window.auth?.currentUser;
    if (!user) return 'Peserta';

    // 1. Coba dari displayName (kalau sudah di-set manual)
    if (user.displayName) return user.displayName;

    // 2. Coba dari Firestore (collection users)
    try {
      const snap = await window.db.collection('users').doc(user.uid).get();
      if (snap.exists && snap.data().nama) {
        return snap.data().nama;
      }
    } catch (e) { /* fallback */ }

    // 3. Fallback terakhir
    return user.email || 'Peserta';
  }

  const STORAGE_KEY = 'poseidon_exam_state_v1';

  function safeJsonParse_(str) {
    try {
      return JSON.parse(String(str || 'null'));
    } catch (e) {
      return null;
    }
  }

  function saveStateToStorage_() {
    try {
      if (!state?.isActive) return;

      const payload = {
        isActive: Boolean(state.isActive),
        category: state.category,
        accessLabel: state.accessLabel,
        sessionId: state.sessionId,
        currentQuestionIndex: state.currentQuestionIndex,
        questions: state.questions,
        answers: state.answers,
        durationSeconds: state.durationSeconds,
        hasSubmitted: Boolean(state.hasSubmitted),
        hasViolation: Boolean(state.hasViolation),
        timerExpiresAt: state.timerExpiresAt || null,
        wasFullscreen: Boolean(state.wasFullscreen)
      };

      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      // ignore (storage might be blocked)
    }
  }

  function loadStateFromStorage_() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = safeJsonParse_(raw);
      if (!data || typeof data !== 'object') return null;
      if (!data.isActive) return null;

      if (!data.sessionId || !data.category) return null;
      if (!Array.isArray(data.questions)) return null;

      return data;
    } catch (e) {
      return null;
    }
  }

  function clearStateFromStorage_() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
  }

  function switchToExamView_() {
    if (!els.pageDashboard || !els.pageExam) return;
    els.pageDashboard.style.display = 'none';
    els.pageExam.style.display = 'flex';
  }

  function lockPseudoFullscreen_() {
    try {
      document.documentElement?.setAttribute('data-exam-active', '1');

      if (document.body) {
        document.body.style.margin = '0';
        document.body.style.overflow = 'hidden';
      }

      const appEl = document.getElementById('app');
      if (appEl) appEl.style.height = '100vh';

      if (els.pageDashboard) els.pageDashboard.style.display = 'none';

      if (els.pageExam) {
        els.pageExam.style.display = 'flex';
        els.pageExam.style.position = 'fixed';
        els.pageExam.style.inset = '0';
        els.pageExam.style.width = '100vw';
        els.pageExam.style.height = '100vh';
      }
    } catch (e) {}
  }

  function unlockPseudoFullscreen_() {
    try {
      document.documentElement?.removeAttribute('data-exam-active');

      if (document.body) {
        document.body.style.margin = '';
        document.body.style.overflow = '';
      }

      const appEl = document.getElementById('app');
      if (appEl) appEl.style.height = '';

      if (els.pageExam) {
        els.pageExam.style.position = '';
        els.pageExam.style.inset = '';
        els.pageExam.style.width = '';
        els.pageExam.style.height = '';
      }
    } catch (e) {}
  }

  function showResumeFullscreenPrompt_() {
    if (!els.pageExam) return;
    if (els.pageExam.querySelector('#resume-fullscreen-prompt')) return;

    const overlay = document.createElement('div');
    overlay.id = 'resume-fullscreen-prompt';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'background:rgba(2,6,23,0.7)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'z-index:9999',
      'padding:16px'
    ].join(';');

    const panel = document.createElement('div');
    panel.style.cssText = [
      'max-width:520px',
      'width:100%',
      'background:#ffffff',
      'border-radius:16px',
      'border:2px solid #0d1b3e',
      'padding:18px 16px',
      'box-shadow:0 18px 60px rgba(0,0,0,0.35)',
      'text-align:center'
    ].join(';');

    panel.innerHTML = `
      <div style="font-weight:900;color:#0d1b3e;font-size:1.05rem;margin-bottom:6px;">
        Aktifkan Fullscreen untuk Ujian
      </div>
      <div style="color:#475569;font-size:0.95rem;line-height:1.35;margin-bottom:14px;">
        Setelah refresh, browser mungkin menonaktifkan fullscreen. Klik tombol di bawah untuk mengaktifkannya kembali.
      </div>
      <button id="resume-fullscreen-btn" type="button"
        style="background:#0d1b3e;color:#ffffff;border:none;border-radius:12px;padding:12px 16px;font-weight:900;cursor:pointer;font-size:1rem;width:100%;max-width:320px;">
        Aktifkan Fullscreen
      </button>
      <div style="margin-top:10px;color:#94a3b8;font-size:0.85rem;">
        Jika browser menolak, coba klik lagi.
      </div>
    `;

    overlay.appendChild(panel);
    els.pageExam.appendChild(overlay);

    const btn = panel.querySelector('#resume-fullscreen-btn');
    if (!btn) return;

    btn.onclick = async () => {
      try {
        if (!document.fullscreenElement && document.documentElement?.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        overlay.remove();
        state.wasFullscreen = true;
      } catch (e) {
        console.warn('[exam] resume fullscreen request failed', e);
      }
    };
  }

  function ensureStorageSaved_() {
    saveStateToStorage_();
  }

  const els = {
    pageDashboard: document.getElementById('page-dashboard'),
    pageExam: document.getElementById('page-exam'),

    title: document.getElementById('exam-title-display'),
    participant: document.getElementById('exam-participant-name'),
    participantEmail: document.getElementById('exam-participant-email'),
    timer: document.getElementById('exam-timer-display')?.querySelector('span'),

    qNumber: document.getElementById('question-number-display'),
    qText: document.getElementById('question-text-display'),
    qOptions: document.getElementById('question-options-container'),

    navGrid: document.getElementById('exam-nav-grid'),

    btnPrev: document.getElementById('btn-exam-prev'),
    btnNext: document.getElementById('btn-exam-next'),
    btnSubmit: document.getElementById('btn-exam-submit'),
    cbRagu: document.getElementById('cb-exam-ragu'),
    labelRagu: document.getElementById('label-exam-ragu')
  };

  // Pastikan pseudo-fullscreen lock dijalankan secepatnya saat refresh
  try {
    const _raw = sessionStorage.getItem(STORAGE_KEY);
    const _data = safeJsonParse_(_raw);
    if (_data && _data.isActive && !_data.hasSubmitted) {
      lockPseudoFullscreen_();
      const _examEl = document.getElementById('page-exam');
      tryEnterFullscreenBurst_(_examEl || document.documentElement, 5);
    }
  } catch (e) {}

  function ensureResultContainer_() {
    if (!els.pageExam) return null;
    const existing = els.pageExam.querySelector('#exam-result-container');
    if (existing) return existing;

    const container = document.createElement('div');
    container.id = 'exam-result-container';
    container.className = 'exam-result-container';
    container.style.cssText = [
      'margin-top:16px',
      'padding:16px',
      'border-radius:14px',
      'border:1px solid #e2e8f0',
      'background:#ffffff',
      'display:none'
    ].join(';');

    const contentArea = els.pageExam.querySelector('.exam-content-area') || els.pageExam;
    contentArea.appendChild(container);
    return container;
  }

  function normalizeQuestions(questions) {
    return (questions || []).map((q, idx) => ({
      id: q.id != null ? String(q.id) : `q${idx}`,
      text: String(q.text ?? q.question ?? ''),
      options: Array.isArray(q.options)
        ? q.options.map((o) => ({
            id: String(o.id ?? o.key ?? ''),
            text: String(o.text ?? o.value ?? '')
          }))
        : []
    }));
  }

  async function setParticipantName() {
    const name = await fetchUserName_();
    const email = window.auth?.currentUser?.email || '-';

    if (els.participant) els.participant.textContent = name;
    if (els.participantEmail) els.participantEmail.textContent = email;
  }

  async function initUI() {
    await setParticipantName();

    if (els.navGrid) {
      els.navGrid.innerHTML = '';
      state.questions.forEach((_, index) => {
        const box = document.createElement('div');
        box.className = 'nav-box';
        box.textContent = index + 1;
        box.onclick = () => jumpToQuestion(index);
        els.navGrid.appendChild(box);
      });
    }

    if (els.btnPrev) {
      els.btnPrev.onclick = () => {
        if (state.currentQuestionIndex > 0) jumpToQuestion(state.currentQuestionIndex - 1);
      };
    }

    if (els.btnNext) {
      els.btnNext.onclick = () => {
        if (state.currentQuestionIndex < state.questions.length - 1) jumpToQuestion(state.currentQuestionIndex + 1);
      };
    }

    if (els.cbRagu) {
      els.cbRagu.onchange = (e) => {
        const idx = state.currentQuestionIndex;
        if (!state.answers[idx]) state.answers[idx] = { option: null, doubt: false };
        state.answers[idx].doubt = Boolean(e.target.checked);
        updateNavGrid();
        ensureStorageSaved_();
      };
    }

    if (els.btnSubmit) {
      els.btnSubmit.onclick = () => submitExam({ force: false, reason: 'manual' });
    }

    const res = ensureResultContainer_();
    if (res) {
      res.style.display = 'none';
      res.innerHTML = '';
    }

    updateBadgeFromAccessLabel_();
    renderQuestion();
    updateControls();
    updateNavGrid();
  }

  function updateBadgeFromAccessLabel_() {
    const badgeEl = document.getElementById('exam-badge');
    if (!badgeEl) return;

    // Jangan percaya accessLabel dari client sepenuhnya:
    // premium gate ditentukan juga oleh kategori.
    const premiumByCategory = isPremiumCategory(state.category);
    const premiumByAccess = isPremiumAccess_(state.accessLabel);

    if (premiumByCategory || premiumByAccess) {
      badgeEl.textContent = 'PREMIUM';
      badgeEl.className = 'exam-badge premium';
    } else {
      badgeEl.textContent = 'FREE';
      badgeEl.className = 'exam-badge free';
    }
  }
  
  function jumpToQuestion(index) {
    state.currentQuestionIndex = index;
    renderQuestion();
    updateControls();
    updateNavGrid();
    ensureStorageSaved_();
  }

  function renderQuestion() {
    const q = state.questions[state.currentQuestionIndex];
    const ans = state.answers[state.currentQuestionIndex] || {};

    if (els.qNumber) els.qNumber.textContent = `Soal No. ${state.currentQuestionIndex + 1}`;
    if (els.qText) els.qText.textContent = q?.text || '';

    if (!els.qOptions) return;
    els.qOptions.innerHTML = '';

    (q.options || []).forEach((opt) => {
      const item = document.createElement('div');
      item.className = `option-item ${ans.option === opt.id ? 'selected' : ''}`;
      item.onclick = () => selectOption(opt.id);

      const label = document.createElement('div');
      label.className = 'option-label';
      label.textContent = opt.id;

      const text = document.createElement('div');
      text.className = 'option-text';
      text.textContent = opt.text;

      item.appendChild(label);
      item.appendChild(text);
      els.qOptions.appendChild(item);
    });

    if (els.cbRagu) els.cbRagu.checked = Boolean(ans.doubt);
  }

  function selectOption(optionId) {
    const idx = state.currentQuestionIndex;
    if (!state.answers[idx]) state.answers[idx] = { option: null, doubt: false };
    state.answers[idx].option = optionId;
    renderQuestion();
    updateNavGrid();
    ensureStorageSaved_();
  }

  function updateNavGrid() {
    if (!els.navGrid) return;

    const boxes = els.navGrid.children;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const ans = state.answers[i];

      box.className = 'nav-box';
      if (i === state.currentQuestionIndex) box.classList.add('active');

      if (ans?.option) {
        if (ans?.doubt) box.classList.add('doubt');
        else box.classList.add('answered');
      } else if (ans?.doubt) {
        box.classList.add('doubt');
      }
    }
  }

  function updateControls() {
    if (!els.btnPrev || !els.btnNext || !els.btnSubmit) return;

    const isFirst = state.currentQuestionIndex === 0;
    const isLast = state.currentQuestionIndex === state.questions.length - 1;

    els.btnPrev.disabled = isFirst;
    els.btnPrev.style.opacity = isFirst ? '0.5' : '1';

    if (isLast) {
      els.btnNext.style.display = 'none';
      els.btnSubmit.style.display = 'block';
    } else {
      els.btnNext.style.display = 'block';
      els.btnSubmit.style.display = 'none';
    }
  }

  function formatHMS(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(seconds / 3600)
      .toString()
      .padStart(2, '0');
    const m = Math.floor((seconds % 3600) / 60)
      .toString()
      .padStart(2, '0');
    const s = Math.floor(seconds % 60)
      .toString()
      .padStart(2, '0');
    return `${h}:${m}:${s}`;
  }

  function startTimer(durationSeconds) {
    const secondsTotal = Number(durationSeconds || 0);
    let seconds = secondsTotal;

    state.timerExpiresAt = Date.now() + seconds * 1000;

    clearInterval(state.timerInterval);

    const tick = () => {
      if (seconds <= 0) {
        clearInterval(state.timerInterval);
        ensureStorageSaved_();
        submitExam({ force: true, reason: 'timeout' });
        return;
      }
      seconds--;
      if (els.timer) els.timer.textContent = formatHMS(seconds);
      ensureStorageSaved_();
    };

    tick();
    state.timerInterval = setInterval(tick, 1000);
    ensureStorageSaved_();
  }

  function isPremiumCategory(category) {
    const cat = String(category || '').trim();
    const premiumCats = [
      'inggris',
      'numerik',
      'umum',
      'wawasan',
      'komputer',
      'mental_ideologi'
    ];
    return premiumCats.includes(cat);
  }

  function isFreeAccess_(accessLabel) {
    const akses = String(accessLabel || '').trim().toLowerCase().replaceAll('_', ' ');
    return akses.includes('free');
  }

  function isPremiumAccess_(accessLabel) {
    const akses = String(accessLabel || '').trim().toLowerCase().replaceAll('_', ' ');
    return akses.includes('premium');
  }

  async function guardPremium(categoryCode, accessLabel) {
    const premiumCategory = isPremiumCategory(categoryCode);
    if (isFreeAccess_(accessLabel) && !premiumCategory) return { ok: true };

    if (isPremiumAccess_(accessLabel)) {
      if (!window.tokenService?.hasTokenForKecermatan) {
        return { ok: false, message: 'Token service belum tersedia.' };
      }

      const ok = await window.tokenService.hasTokenForKecermatan(1);
      if (ok) return { ok: true };

      try {
        const tb = await window.tokenService.fetchTokenBalance();
        console.warn('[exam] token_missing debug', {
          balance: tb?.balance,
          debug: tb?.debug
        });
      } catch (e) {
        console.warn('[exam] token_missing could not fetch debug balance', e);
      }

      notify?.('Token Habis. Silahkan beli Token dulu', 'warning');
      return { ok: false, message: 'token_missing' };
    }

    if (!isPremiumCategory(categoryCode)) return { ok: true };

    if (!window.tokenService?.hasTokenForKecermatan) {
      return { ok: false, message: 'Token service belum tersedia.' };
    }

    const ok = await window.tokenService.hasTokenForKecermatan(1);
    if (ok) return { ok: true };

    try {
      const tb = await window.tokenService.fetchTokenBalance();
      console.warn('[exam] token_missing debug', {
        balance: tb?.balance,
        debug: tb?.debug
      });
    } catch (e) {
      console.warn('[exam] token_missing could not fetch debug balance', e);
    }

    notify?.('Token Habis. Silahkan beli Token dulu', 'warning');
    return { ok: false, message: 'token_missing' };
  }

  async function startExam(categoryCode, accessLabel = null, btnElement = null) {
    const canUseButtonLoading =
      !!btnElement &&
      typeof setLoading === 'function' &&
      typeof resetLoading === 'function';

    let usedGlobalLoading = false;

    state._startExamSeq = Date.now();
    const startSeq = (state._startExamSeq);

    if (canUseButtonLoading) {
      setLoading(btnElement, '<span class="spinner spinner-sm" aria-hidden="true"></span> Memulai ujian...');
    } else if (typeof showLoading === 'function' && typeof hideLoading === 'function') {
      showLoading({
        message: 'Memulai ujian...',
        subtext: 'Harap tunggu sebentar',
        closable: false
      });
      usedGlobalLoading = true;
    }

    // Hapus/stop visual exam lama sedini mungkin (sebelum await apa pun)
    try {
      state.isActive = false;
      state.hasSubmitted = false;
      state.questions = [];
      state.answers = {};
      state.currentQuestionIndex = 0;
      state.hasSubmitted = false;
      state.hasViolation = false;

      clearInterval(state.timerInterval);
      unbindAntiCheatHandlers_();
      
      if (els.pageExam) els.pageExam.style.display = 'none';
      if (els.pageDashboard) els.pageDashboard.style.display = 'block';

      const oldResult = els.pageExam?.querySelector?.('#exam-result-container');
      if (oldResult) {
        oldResult.style.display = 'none';
        oldResult.innerHTML = '';
      }

      clearStateFromStorage_();
    } catch (e) {}

    const shouldAbort_ = () => state._startExamSeq !== startSeq;

    const waitForFullscreenReady_ = (timeoutMs = 5000) => {
      return new Promise((resolve) => {
        let done = false;

        const finish = () => {
          if (done) return;
          done = true;
          try {
            document.removeEventListener('fullscreenchange', onFullscreenChange);
          } catch (e) {}
          resolve(Boolean(document.fullscreenElement));
        };

        const onFullscreenChange = () => {
          if (document.fullscreenElement) {
            finish();
          }
        };

        try {
          document.addEventListener('fullscreenchange', onFullscreenChange);
        } catch (e) {}

        try {
          setTimeout(() => finish(), timeoutMs);
        } catch (e) {
          finish();
        }
      });
    };

    try {
      if (!document.fullscreenElement && document.documentElement?.requestFullscreen) {
        document.documentElement.requestFullscreen();
        state.wasFullscreen = true;
      }
    } catch (e) {}

    await waitForFullscreenReady_();
    if (shouldAbort_()) return;

    try {
      if (document.fullscreenElement) lockPseudoFullscreen_();
      else lockPseudoFullscreen_();
    } catch (e) {}
    if (shouldAbort_()) return;

    try {
      // Reset state
      state.isActive = false;
      state.category = categoryCode;
      state.accessLabel = accessLabel;
      state.sessionId = null;
      state.currentQuestionIndex = 0;
      state.questions = [];
      state.answers = {};
      state.durationSeconds = 0;
      state.timerExpiresAt = null;
      state.hasSubmitted = false;
      state.hasViolation = false;

      if (els.pageExam) els.pageExam.style.display = 'none';
      if (els.pageDashboard) els.pageDashboard.style.display = 'block';

      // ⚡ Langsung hapus semua jejak soal lama di DOM
      if (els.qText) els.qText.textContent = 'Memuat soal...';
      if (els.qOptions) els.qOptions.innerHTML = '';
      if (els.navGrid) els.navGrid.innerHTML = '';

      const gate = await guardPremium(categoryCode, accessLabel);
      if (shouldAbort_()) return;

      if (!gate.ok) {
        state.isActive = false;

        try {
          if (document.fullscreenElement) document.exitFullscreen();
        } catch (e) {}

        if (els.pageExam) els.pageExam.style.display = 'none';
        if (els.pageDashboard) els.pageDashboard.style.display = 'block';

        return;
      }

      if (!window.examService?.startExamSession) {
        notify?.('examService belum tersedia.', 'error');
        return;
      }

      if (!els.pageDashboard || !els.pageExam) return;

      if (els.title) {
        const readable = String(categoryCode || '').replaceAll('_', ' ').trim();
        const readableTitle = readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : 'CAT';
        els.title.textContent = `Ujian ${readableTitle}`;
      }

      const session = await window.examService.startExamSession(categoryCode, accessLabel);
      if (shouldAbort_()) return;

      state.isActive = true;
      state.sessionId = session.sessionId;
      state.durationSeconds = session.durationSeconds || 0;
      state.questions = normalizeQuestions(session.questions || []);

      els.pageDashboard.style.display = 'none';
      els.pageExam.style.display = 'flex';

      initUI();
      jumpToQuestion(0);

      startTimer(state.durationSeconds || 90 * 60);

      window.toast?.info?.('Sesi ujian dimulai. Semoga berhasil!', 3000);

      bindAntiCheatHandlers_();
    } catch (error) {
      if (shouldAbort_()) return;

      console.error('[exam] startExam error', error);

      const msg = error?.message ? String(error.message) : '';
      const isInsufficientPremium = /insufficient premium token/i.test(msg);

      if (isInsufficientPremium) {
        notify?.('Token Habis. Silahkan beli Token dulu', 'warning');
      } else {
        notify?.(msg ? msg : 'Gagal memulai ujian.', 'error');
      }

      state.isActive = false;
      clearInterval(state.timerInterval);
      if (els.pageExam) els.pageExam.style.display = 'none';
      if (els.pageDashboard) els.pageDashboard.style.display = 'block';

      try {
        if (document.fullscreenElement) document.exitFullscreen();
      } catch (e) {}
    } finally {
      if (shouldAbort_()) return;

      if (canUseButtonLoading) resetLoading(btnElement);
      if (usedGlobalLoading && typeof hideLoading === 'function') {
        hideLoading();
      }
    }
  }

  function unbindAntiCheatHandlers_() {
    if (!state._antiCheatHandlers) return;
    const { onVisibility, onFullscreen } = state._antiCheatHandlers;

    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('fullscreenchange', onFullscreen);

    state._antiCheatHandlers = null;
  }

  function bindAntiCheatHandlers_() {
    if (!els.pageExam) return;
    if (state._antiCheatHandlers) return;

    const onVisibility = () => {
      if (!state.isActive) return;
      if (document.hidden) {
        triggerViolation_('visibility_hidden');
      }
    };

    const onFullscreen = () => {
      if (!state.isActive) return;
      if (!document.fullscreenElement) {
        triggerViolation_('fullscreen_exited');
      }
    };

    state._antiCheatHandlers = { onVisibility, onFullscreen };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);
  }

  function triggerViolation_(reason) {
    if (!state.isActive) return;
    if (state.hasSubmitted) return;
    if (state.hasViolation) return;

    state.hasViolation = true;

    notify?.('Deteksi pelanggaran. Ujian akan dikumpulkan.', 'warning');

    submitExam({ force: true, reason: reason || 'violation' }).catch(() => {});
  }

  function quitExam() {
    if (!confirm('Apakah Anda yakin ingin keluar dari ujian? Progres Anda mungkin tidak tersimpan.')) return;

    state._resumeCancelled = true;

    state.isActive = false;
    state.timerExpiresAt = null;
    state.hasSubmitted = true;
    clearInterval(state.timerInterval);
    unbindAntiCheatHandlers_();

    clearStateFromStorage_();

    try {
      unlockPseudoFullscreen_();
    } catch (e) {}

    try {
      if (document.fullscreenElement) document.exitFullscreen();
    } catch (e) {}

    els.pageExam.style.display = 'none';
    els.pageDashboard.style.display = 'block';

    try {
      window.location.hash = 'dashboard';
    } catch (e) {}
  }

  function buildSubmitPayload() {
    const answers = {};
    const doubtFlags = {};

    for (const [idxStr, a] of Object.entries(state.answers || {})) {
      const idx = Number(idxStr);
      if (!Number.isFinite(idx)) continue;

      const optionId = a?.option ?? null;
      const doubt = Boolean(a?.doubt);

      if (optionId) answers[idx] = optionId;
      doubtFlags[idx] = doubt;
    }

    return {
      sessionId: state.sessionId,
      code: JSON.stringify({ category: state.category, accessLabel: state.accessLabel }),
      answers,
      doubtFlags
    };
  }

  function renderResults_(result) {
    const resContainer = ensureResultContainer_();
    if (!resContainer) return;

    const scoreRaw = result?.score ?? null;
    const perQuestion = Array.isArray(result?.perQuestion) ? result.perQuestion : [];

    const scoreNum = typeof scoreRaw === 'number' ? scoreRaw : Number(scoreRaw);
    const scoreText = Number.isFinite(scoreNum) ? scoreNum.toFixed(2) : '-';

    const correctCount = perQuestion.reduce((acc, pq) => acc + (pq?.correct ? 1 : 0), 0);
    const wrongCount = perQuestion.reduce((acc, pq) => {
      if (pq?.correct) return acc;
      const chosen = pq?.chosen ?? null;
      const hasChosen = chosen !== null && chosen !== undefined && String(chosen).trim() !== '';
      return acc + (hasChosen ? 1 : 0);
    }, 0);
    const emptyCount = perQuestion.reduce((acc, pq) => {
      const chosen = pq?.chosen ?? null;
      const hasChosen = chosen !== null && chosen !== undefined && String(chosen).trim() !== '';
      return acc + (!pq?.correct && !hasChosen ? 1 : 0);
    }, 0);

    const categoryReadable = String(state.category || '').replaceAll('_', ' ').trim();
    const categoryTitle = categoryReadable ? categoryReadable.toUpperCase() : 'Ujian';

    resContainer.innerHTML = '';
    resContainer.classList.add('exam-result-wrap');
    resContainer.style.display = 'block';

    const hero = document.createElement('div');
    hero.className = 'exam-result-hero';

    const heroTitle = document.createElement('div');
    heroTitle.className = 'exam-result-hero-title';
    heroTitle.textContent = 'LAPORAN HASIL UJIAN';

    const heroSubtitle = document.createElement('div');
    heroSubtitle.className = 'exam-result-hero-subtitle';
    heroSubtitle.textContent = categoryTitle;

    const heroName = document.createElement('div');
    heroName.className = 'exam-result-hero-name';
    heroName.textContent = 'Nama: ';

    const nameBold = document.createElement('b');
    nameBold.id = 'exam-result-name';
    nameBold.textContent = String(
      window.auth?.currentUser?.displayName ||
      window.auth?.currentUser?.email ||
      'Peserta'
    );

    heroName.appendChild(nameBold);

    const scoreCircle = document.createElement('div');
    scoreCircle.className = 'exam-result-score-circle';
    scoreCircle.setAttribute('aria-label', 'Skor ujian');

    const scoreLabel = document.createElement('div');
    scoreLabel.className = 'exam-result-score-label';
    scoreLabel.textContent = 'SKOR';

    const scoreValue = document.createElement('div');
    scoreValue.className = 'exam-result-score-value';
    scoreValue.textContent = String(scoreText);

    scoreCircle.appendChild(scoreLabel);
    scoreCircle.appendChild(scoreValue);

    hero.appendChild(heroTitle);
    hero.appendChild(heroSubtitle);
    hero.appendChild(heroName);
    hero.appendChild(scoreCircle);

    resContainer.appendChild(hero);

    const statsRow = document.createElement('div');
    statsRow.className = 'exam-result-stats-row';
    statsRow.innerHTML = `
      <div class="exam-result-stat-card stat-benar">
        <div class="exam-result-stat-label">BENAR</div>
        <div class="exam-result-stat-value">${correctCount}</div>
      </div>
      <div class="exam-result-stat-card stat-salah">
        <div class="exam-result-stat-label">SALAH</div>
        <div class="exam-result-stat-value">${wrongCount}</div>
      </div>
      <div class="exam-result-stat-card stat-kosong">
        <div class="exam-result-stat-label">KOSONG</div>
        <div class="exam-result-stat-value">${emptyCount}</div>
      </div>
    `;
    resContainer.appendChild(statsRow);

    const detailCard = document.createElement('div');
    detailCard.className = 'exam-result-detail-card';

    const detailHeader = document.createElement('div');
    detailHeader.className = 'exam-result-detail-header';
    detailHeader.innerHTML = `<div class="exam-result-detail-title">DETAIL JAWABAN & PEMBAHASAN</div>`;

    const detailList = document.createElement('div');
    detailList.className = 'exam-result-detail-list';

    perQuestion.forEach((pq, i) => {
      const correct = Boolean(pq?.correct);
      const chosen = pq?.chosen ?? null;
      const correctKey = pq?.correctKey ?? null;
      const explanation = pq?.explanation ?? pq?.pembahasan ?? null;

      const chosenText = chosen ? String(chosen) : '-';
      const statusModeClass = correct ? 'is-benar' : 'is-salah';

      const item = document.createElement('div');
      item.className = `exam-result-answer-item ${statusModeClass}`;

      // XSS hardening: jangan pakai innerHTML untuk data dari backend
      item.innerHTML = '';

      const left = document.createElement('div');
      left.className = 'exam-result-answer-left';

      const indexDiv = document.createElement('div');
      indexDiv.className = 'exam-result-answer-index';
      indexDiv.textContent = String(i + 1);

      const meta = document.createElement('div');
      meta.className = 'exam-result-answer-meta';

      const status = document.createElement('div');
      status.className = 'exam-result-answer-status';

      const statusIcon = document.createElement('span');
      statusIcon.className = 'exam-result-answer-status-icon';
      statusIcon.setAttribute('aria-hidden', 'true');
      statusIcon.textContent = correct ? '✓' : '×';

      const statusText = document.createElement('span');
      statusText.className = 'exam-result-answer-status-text';
      statusText.textContent = 'JAWABAN';

      status.appendChild(statusIcon);
      status.appendChild(statusText);

      const answerText = document.createElement('div');
      answerText.className = 'exam-result-answer-text';
      answerText.textContent = chosenText;

      const sub = document.createElement('div');
      sub.className = 'exam-result-answer-sub';
      sub.textContent = 'Kunci: ' + (correctKey ? String(correctKey) : '-');

      meta.appendChild(status);
      meta.appendChild(answerText);
      meta.appendChild(sub);

      left.appendChild(indexDiv);
      left.appendChild(meta);

      const right = document.createElement('div');
      right.className = 'exam-result-answer-right';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'exam-result-answer-btn';
      btn.textContent = 'LIHAT';

      right.appendChild(btn);

      const collapse = document.createElement('div');
      collapse.className = 'exam-result-answer-collapse';
      collapse.setAttribute('aria-hidden', 'true');

      const collapseLabel = document.createElement('div');
      collapseLabel.className = 'exam-result-answer-collapse-label';
      collapseLabel.textContent = 'Pembahasan';

      const collapseBody = document.createElement('div');
      collapseBody.className = 'exam-result-answer-collapse-body';

      if (explanation) {
        const expText = document.createElement('div');
        expText.textContent = String(explanation);
        collapseBody.appendChild(expText);
      } else {
        const empty = document.createElement('span');
        empty.className = 'exam-result-answer-empty';
        empty.textContent = '(Belum ada pembahasan)';
        collapseBody.appendChild(empty);
      }

      collapse.appendChild(collapseLabel);
      collapse.appendChild(collapseBody);

      item.appendChild(left);
      item.appendChild(right);
      item.appendChild(collapse);

      const answerBtnEl = item.querySelector('.exam-result-answer-btn');
      const collapseEl = item.querySelector('.exam-result-answer-collapse');
      if (answerBtnEl && collapseEl) {
        answerBtnEl.addEventListener('click', () => {
          const isOpen = collapseEl.classList.toggle('is-open');
          collapseEl.setAttribute('aria-hidden', String(!isOpen));
          answerBtnEl.textContent = isOpen ? 'TUTUP' : 'LIHAT';
        });
      }

      const chosenIsEmpty = chosen === null || chosen === undefined || String(chosen).trim() === '';
      if (!correct && chosenIsEmpty) {
        item.classList.remove('is-salah');
        item.classList.add('is-kosong');
        const statusIcon = item.querySelector('.exam-result-answer-status-icon');
        if (statusIcon) statusIcon.textContent = '•';
      }

      detailList.appendChild(item);
    });

    detailCard.appendChild(detailHeader);
    detailCard.appendChild(detailList);
    resContainer.appendChild(detailCard);

    if (els.qNumber) els.qNumber.style.display = 'none';
    if (els.qText) els.qText.style.display = 'none';
    if (els.qOptions) els.qOptions.style.display = 'none';
    if (els.navGrid) els.navGrid.style.display = 'none';
    if (els.cbRagu) els.cbRagu.disabled = true;
    if (els.btnPrev) els.btnPrev.disabled = true;
    if (els.btnNext) els.btnNext.disabled = true;
    if (els.btnSubmit) els.btnSubmit.style.display = 'none';
  }

  async function submitExam({ force = false, reason = 'manual' } = {}) {
    if (state.hasSubmitted) return;

    // Jangan mengunci state jika user menekan Cancel
    if (!force) {
      if (!confirm('Akhiri ujian dan kumpulkan jawaban?')) return;
    }

    state.hasSubmitted = true;

    clearInterval(state.timerInterval);
    unbindAntiCheatHandlers_();

    const payload = buildSubmitPayload();

    try {
      if (!window.examService?.submitExamSession) throw new Error('examService belum tersedia.');

      const result = await window.examService.submitExamSession(payload);

      window.toast?.success?.('Ujian berhasil dikumpulkan.', 3000);
      notify?.('Ujian berhasil dikumpulkan.', 'success');

      renderResults_(result);

      state.isActive = false;
      state.timerExpiresAt = null;
      clearStateFromStorage_();

      try {
        unlockPseudoFullscreen_();
      } catch (e) {}

      try {
        if (document.fullscreenElement) document.exitFullscreen();
      } catch (e) {}

      state.lastSubmit = result;
      state.lastSubmitReason = reason;
    } catch (error) {
      console.error('[exam] submitExam error', error);
      notify?.(error?.message ? String(error.message) : 'Gagal mengumpulkan jawaban.', 'error');

      state.hasSubmitted = false;
      ensureStorageSaved_();
    }
  }

  function computeRemainingSeconds_(savedTimerExpiresAt, fallbackDurationSeconds) {
    const fallback = Number(fallbackDurationSeconds || 0);
    if (!savedTimerExpiresAt) return Math.max(0, fallback);

    const diffMs = Number(savedTimerExpiresAt) - Date.now();
    if (!Number.isFinite(diffMs)) return Math.max(0, fallback);

    const remaining = Math.ceil(diffMs / 1000);
    if (!Number.isFinite(remaining)) return Math.max(0, fallback);
    return Math.max(0, remaining);
  }

  function tryEnterFullscreenBurst_(target, tries = 3) {
    const safeTarget = target && typeof target.requestFullscreen === 'function' ? target : null;
    if (!safeTarget) return false;

    let ok = false;
    for (let i = 0; i < tries; i++) {
      if (document.fullscreenElement) return true;
      try {
        const p = safeTarget.requestFullscreen?.();
        ok = true;
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      } catch (e) {
        // ignore sync errors
      }
    }
    return ok && Boolean(document.fullscreenElement);
  }

  async function attemptEnterFullscreenAuto_(target, maxAttempts = 5, delayMs = 250) {
    const safeTarget = target && typeof target.requestFullscreen === 'function' ? target : null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (document.fullscreenElement) return true;

      try {
        if (safeTarget) {
          await safeTarget.requestFullscreen();
          state.wasFullscreen = true;
          return true;
        }
      } catch (e) {
        // ignore and retry
      }

      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    return Boolean(document.fullscreenElement);
  }

  async function resumeExamIfNeeded_() {
    const saved = loadStateFromStorage_();
    if (!saved) return;

    if (saved.hasSubmitted) {
      clearStateFromStorage_();
      return;
    }

    try {
      lockPseudoFullscreen_();
    } catch (e) {}

    if (!els.pageDashboard || !els.pageExam) return;

    state.isActive = true;
    state.category = saved.category;
    state.accessLabel = saved.accessLabel || null;
    state.sessionId = saved.sessionId || null;
    state.currentQuestionIndex = Number(saved.currentQuestionIndex || 0);
    state.questions = Array.isArray(saved.questions) ? saved.questions : [];
    state.answers = saved.answers && typeof saved.answers === 'object' ? saved.answers : {};
    state.durationSeconds = Number(saved.durationSeconds || 0);
    state.hasSubmitted = Boolean(saved.hasSubmitted);
    state.hasViolation = Boolean(saved.hasViolation);
    state.timerExpiresAt = saved.timerExpiresAt || null;

    if (els.title) {
      const readable = String(saved.category || '').replaceAll('_', ' ').trim();
      const readableTitle = readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : 'CAT';
      els.title.textContent = `Ujian ${readableTitle}`;
    }

    if (state._resumeCancelled) return;

    let _prevBodyVisibility = '';
    try {
      _prevBodyVisibility =
        document.body && typeof document.body.style.visibility === 'string' ? document.body.style.visibility : '';
      document.body.style.visibility = 'hidden';
    } catch (e) {}

    try {
      const home = document.getElementById('page-home');
      if (home) {
        home.classList.remove('active');
        home.setAttribute('aria-hidden', 'true');
        home.style.display = 'none';
      }
    } catch (e) {}

    switchToExamView_();
    initUI();

    const idx = Math.max(0, Math.min(state.currentQuestionIndex, state.questions.length - 1));
    if (Number.isFinite(idx)) {
      state.currentQuestionIndex = idx;
      renderQuestion();
      updateControls();
      updateNavGrid();
    }

    const nativeFullscreenTarget = els.pageExam || document.documentElement;

    try {
      if (!document.fullscreenElement) {
        tryEnterFullscreenBurst_(nativeFullscreenTarget, 5);
      }
    } catch (e) {}

    const remainingSeconds = computeRemainingSeconds_(state.timerExpiresAt, state.durationSeconds);
    startTimer(remainingSeconds);

    const fullscreenTarget = nativeFullscreenTarget;

    const scheduleRetries = [
      0, 30, 80, 150, 250, 400, 650, 1000, 1600, 2400
    ];

    scheduleRetries.forEach((delayMs) => {
      if (document.fullscreenElement) return;
      if (!state.isActive) return;

      try {
        setTimeout(() => {
          if (document.fullscreenElement) return;
          if (!state.isActive) return;

          attemptEnterFullscreenAuto_(fullscreenTarget, 5, 80).catch(() => {});
        }, delayMs);
      } catch (e) {}
    });

    if (!document.fullscreenElement) {
      let remainingGestureAttempts = 3;

      const gestureHandler = () => {
        if (!state.isActive) return;
        if (document.fullscreenElement) return;
        if (remainingGestureAttempts <= 0) return;

        remainingGestureAttempts -= 1;

        attemptEnterFullscreenAuto_(fullscreenTarget, 2, 120).catch(() => {});

        if (document.fullscreenElement || remainingGestureAttempts <= 0) {
          try {
            document.removeEventListener('pointerdown', gestureHandler, { capture: true });
            document.removeEventListener('keydown', gestureHandler, { capture: true });
          } catch (e) {}
        }
      };

      try {
        document.addEventListener('pointerdown', gestureHandler, { capture: true });
        document.addEventListener('keydown', gestureHandler, { capture: true });
      } catch (e) {}
    }

    try {
      if (document.body) document.body.style.visibility = _prevBodyVisibility || 'visible';
    } catch (e) {}

    try {
      if (window.auth?.authStateReady) {
        await window.auth.authStateReady();
      }
    } catch (e) {}

    let user = window.auth?.currentUser;
    if (!user) {
      const maxAttempts = 12;
      const retryDelayMs = 80;

      for (let i = 0; i < maxAttempts && !user; i++) {
        try {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        } catch (e) {}
        user = window.auth?.currentUser;
      }
    }

    if (!user || state._resumeCancelled) {
      state.isActive = false;
      try {
        clearInterval(state.timerInterval);
      } catch (e) {}
      unbindAntiCheatHandlers_();
      clearStateFromStorage_();

      try {
        if (document.fullscreenElement) document.exitFullscreen();
      } catch (e) {}

      els.pageExam.style.display = 'none';
      els.pageDashboard.style.display = 'block';
      return;
    }

    await setParticipantName();

    bindAntiCheatHandlers_();
    window.toast?.info?.('Sesi ujian dipulihkan.', 2500);
  }

  window.addEventListener('beforeunload', () => {
    if (state?.isActive) {
      ensureStorageSaved_();
    }
  });

  resumeExamIfNeeded_().catch(() => {});

  window.examEngine = {
    startExam,
    quitExam,
    submitExam: () => submitExam({ force: false, reason: 'manual' })
  };

  console.log('📝 POSEIDON CBT Engine loaded (wired).');
})();
