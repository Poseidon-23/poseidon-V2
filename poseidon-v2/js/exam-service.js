/* ==================== EXAM SERVICE (Real Wiring - GAS Contract) ==================== */
/* global callGAS, notify */

(function () {
  'use strict';

  // MVP contract (backend GAS not implemented yet):
  // - action: 'startExamSession' with email + category (code uses 3rd param only; we will send code as category)
  //   payload: startExamSession(email, code(category))
  //   response example:
  //     { success:true, sessionId, durationSeconds, questions:[{id,text,options:[{id,text}]}] }
  //
  // - action: 'submitExamSession' with email + JSON payload stored into code (pending improvement)
  //   response:
  //     { success:true, score, perQuestion, violations? }
  //
  // Since current callGAS only sends action + email + optional code,
  // we will pass category via `code` and for submit we pass answersJSON string via `code`.
  // Next step after backend: upgrade callGAS to accept JSON body.

  function getEmail() {
    return window.auth?.currentUser?.email || '';
  }

  function getUid() {
    return window.auth?.currentUser?.uid || '';
  }

  function ensureEmail() {
    const email = getEmail();
    if (!email) throw new Error('User belum login.');
    return email;
  }

  async function startExamSession(category, accessLabel = null) {
    const email = ensureEmail();
    const uid = getUid();

    // Send JSON payload in `code` so GAS can determine FREE vs PREMIUM from lobby meta
    const codePayload = JSON.stringify({ category, accessLabel });

    console.warn('[exam-service] startExamSession request', { category, accessLabel, codePayload });

    const result = await window.callGAS('startExamSession', email, codePayload, uid || null);

    if (!result || !result.success) {
      throw new Error(result?.message ? String(result.message) : 'Gagal memulai sesi ujian.');
    }

    // Normalize response
    return {
      sessionId: String(result.sessionId || ''),
      durationSeconds: Number(result.durationSeconds || 0),
      questions: Array.isArray(result.questions) ? result.questions : []
    };
  }

  async function submitExamSession({ sessionId, answers, doubtFlags, code }) {
    const email = ensureEmail();
    const uid = getUid();

    const payload = {
      sessionId,
      code, // needed by GAS to re-derive & score the same question set
      answers, // { [questionIndexOrId]: optionId }
      doubts: doubtFlags // { [questionIndexOrId]: boolean }
    };

    const payloadStr = JSON.stringify(payload);

    const result = await window.callGAS('submitExamSession', email, payloadStr, uid || null);

    if (!result || !result.success) {
      throw new Error(result?.message ? String(result.message) : 'Gagal mengumpulkan jawaban.');
    }

    return {
      score: result.score ?? null,
      perQuestion: result.perQuestion || [],
      violations: result.violations || []
    };
  }

  window.examService = {
    startExamSession,
    submitExamSession
  };

  console.log('📝 examService loaded');
})();
