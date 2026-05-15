/* ==================== ADMIN PANEL (Fase 1) ==================== */
/* global navigate, notify, getEl, icons, setLoading, resetLoading, safeAddEventListener, APP_CONFIG */
/* global firebase */
/* global window */

(function () {
  if (!window.db) {
    console.warn('admin.js: window.db belum tersedia');
    return;
  }

  const db = window.db;

  const ROLE = {
    SUPER_ADMIN: 'super_admin',
    ADMIN_SOAL: 'admin_soal',
    USER: 'user'
  };

  const ROLE_LABEL = {
    [ROLE.SUPER_ADMIN]: 'Super Admin',
    [ROLE.ADMIN_SOAL]: 'Admin Soal',
    [ROLE.USER]: 'User'
  };

  const DEFAULT_NEW_ROLE = ROLE.USER;

  function getCurrentUser() {
    return window.auth?.currentUser || null;
  }

  function getUserRoleSafely(userData) {
    const role = userData?.role;
    if (role === ROLE.SUPER_ADMIN || role === ROLE.ADMIN_SOAL || role === ROLE.USER) return role;
    return null;
  }

  async function getCurrentUserDoc() {
    const user = getCurrentUser();
    if (!user) return null;

    const docSnap = await db.collection('users').doc(user.uid).get();
    return docSnap.exists ? docSnap.data() : null;
  }

  function showPanel(panelId) {
    const dash = getEl('panel-dashboard');
    const users = getEl('panel-users');
    const soal = getEl('panel-soal');

    if (dash) dash.style.display = panelId === 'dashboard' ? 'block' : 'none';
    if (users) users.style.display = panelId === 'users' ? 'block' : 'none';
    if (soal) soal.style.display = panelId === 'soal' ? 'block' : 'none';

    const tabs = document.querySelectorAll('.admin-tab[data-panel]');
    tabs.forEach((btn) => {
      const active = btn.getAttribute('data-panel') === panelId;
      btn.classList.toggle('active', active);
    });
  }


  let _initialized = false;
  let _tabsInitialized = false;

  function attachTabHandlers() {
    if (_tabsInitialized) return;
    _tabsInitialized = true;
    const tabs = document.querySelectorAll('.admin-tab[data-panel]');
    tabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const panel = btn.getAttribute('data-panel');
        showPanel(panel);
      });
    });
  }

  // Search + edit/delete delegation — run ONCE (need not repeat on hashchange)
  function attachPersistentHandlers() {
    if (_initialized) return;
    _initialized = true;

    // Search — debounced
    const searchInput = getEl('admin-user-search');
    if (searchInput) {
      let _timer;
      searchInput.addEventListener('input', () => {
        clearTimeout(_timer);
        _timer = setTimeout(() => applyAdminUserSearch(), 250);
      });
    }

    // Edit Role + Delete User delegation
    document.addEventListener('click', async (e) => {
      const target = e.target;

      const editBtn = target?.closest?.('.admin-edit-role');
      if (editBtn) {
        const uid = editBtn.getAttribute('data-uid');
        const currentRole = editBtn.getAttribute('data-role');
        if (uid) openEditRoleModal(uid, currentRole);
        return;
      }

      const delBtn = target?.closest?.('.admin-delete-user');
      if (delBtn) {
        const uid = delBtn.getAttribute('data-uid');
        if (uid) deleteUser(uid);
        return;
      }
    });
  }

  // Named handlers so we can removeEventListener before adding (prevents accumulation)
  function onBackClick() {
    console.log('[admin.js] onBackClick fired, navigating to dashboard');
    navigate('dashboard');
  }

  async function onLogoutClick() {
    console.log('[admin.js] onLogoutClick fired, signing out');
    try {
      await window.auth.signOut();
      notify('Anda telah logout.', 'info', 4000);
      // Force reload to clear any cached state from bfcache
      window.location.replace(window.location.href.split('#')[0] + '#home');
      window.location.reload(true);
    } catch (e) {
      console.error('[admin.js] signOut error', e);
      notify('Gagal logout.', 'error', 4000);
    }
  }

  // Back + Logout — always re-attach on every init() (remove-first pattern)
  function attachButtonHandlers() {
    const backBtn = getEl('btn-back-admin');
    if (backBtn) {
      backBtn.removeEventListener('click', onBackClick);
      backBtn.addEventListener('click', onBackClick);
      console.log('[admin.js] back button handler attached');
    } else {
      console.warn('[admin.js] btn-back-admin NOT FOUND in DOM');
    }

    const adminBtn = getEl('btn-logout-admin');
    if (adminBtn) {
      adminBtn.removeEventListener('click', onLogoutClick);
      adminBtn.addEventListener('click', onLogoutClick);
      console.log('[admin.js] logout button handler attached');
    } else {
      console.warn('[admin.js] btn-logout-admin NOT FOUND in DOM');
    }
  }

  function lockTabsByRole(role) {
    const tabs = document.querySelectorAll('.admin-tab[data-panel]');
    const manageUsersBtn = document.querySelector('.admin-tab[data-panel="users"]');

    if (role === ROLE.ADMIN_SOAL) {
      if (manageUsersBtn) manageUsersBtn.style.display = 'none';
      showPanel('soal');
      return;
    }

    tabs.forEach((btn) => (btn.style.display = ''));
    showPanel('users');
  }

  function updateAdminMetrics(users) {
    const statusEl = getEl('admin-metrics-status');
    if (statusEl) statusEl.textContent = 'Siap';

    const total = users?.length || 0;
    const counts = {
      [ROLE.SUPER_ADMIN]: 0,
      [ROLE.ADMIN_SOAL]: 0,
      [ROLE.USER]: 0
    };

    (users || []).forEach((u) => {
      const r = u?.role;
      if (r === ROLE.SUPER_ADMIN || r === ROLE.ADMIN_SOAL || r === ROLE.USER) counts[r] += 1;
    });

    const totalEl = getEl('admin-metric-total-users');
    const superEl = getEl('admin-metric-super-admin');
    const soalEl = getEl('admin-metric-admin-soal');
    const userEl = getEl('admin-metric-user');

    if (totalEl) totalEl.textContent = String(total);
    if (superEl) superEl.textContent = String(counts[ROLE.SUPER_ADMIN]);
    if (soalEl) soalEl.textContent = String(counts[ROLE.ADMIN_SOAL]);
    if (userEl) userEl.textContent = String(counts[ROLE.USER]);
  }

  let lastLoadedUsers = [];

  function applyAdminUserSearch() {
    const searchInput = getEl('admin-user-search');
    if (!searchInput) return;

    const q = String(searchInput.value || '').trim().toLowerCase();
    const filtered = (lastLoadedUsers || []).filter((u) => {
      const nama = String(u?.nama || '').toLowerCase();
      const email = String(u?.email || '').toLowerCase();
      return nama.includes(q) || email.includes(q);
    });

    // Re-render tabel
    renderUserTable(filtered);
  }


  async function loadUsers() {

    const statusEl = getEl('admin-users-status');
    if (statusEl) statusEl.textContent = 'Memuat...';

    const qs = await db.collection('users').orderBy('createdAt', 'desc').get();
    const users = [];
    qs.forEach((doc) => {
      users.push({ uid: doc.id, ...doc.data() });
    });

    lastLoadedUsers = users;
    updateAdminMetrics(users);

    renderUserTable(users);
  }


  function renderUserTable(users) {
    const tbody = getEl('admin-user-table')?.querySelector('tbody');
    const statusEl = getEl('admin-users-status');

    if (!tbody) return;

    tbody.innerHTML = '';

    if (!users || users.length === 0) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td colspan="4" style="padding:14px;color:#64748b;">
          Tidak ada data user.
        </td>
      `;
      tbody.appendChild(tr);
      if (statusEl) statusEl.textContent = '0 user';
      return;
    }

    users.forEach((u) => {
      const fullName = u?.nama || '-';
      const email = u?.email || '-';
      const roleLabel = ROLE_LABEL[u?.role] || u?.role || '-';
      const isSelf = Boolean(u?.uid && window.auth?.currentUser?.uid === u.uid);

      const tr = document.createElement('tr');

      const tdNama = document.createElement('td');
      tdNama.style.cssText = 'padding:10px 12px;border-bottom:1px solid #e2e8f0;';
      tdNama.textContent = fullName;

      const tdEmail = document.createElement('td');
      tdEmail.style.cssText = 'padding:10px 12px;border-bottom:1px solid #e2e8f0;';
      tdEmail.textContent = email;

      const tdRole = document.createElement('td');
      tdRole.style.cssText = 'padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:800;color:#0d1b3e;';
      tdRole.textContent = roleLabel;

      const tdActions = document.createElement('td');
      tdActions.style.cssText = 'padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;';

      const wrapper = document.createElement('div');
      wrapper.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-dash-outline admin-edit-role';
      editBtn.setAttribute('data-uid', String(u?.uid || ''));
      editBtn.setAttribute('data-role', String(u?.role || ''));
      if (isSelf) editBtn.title = 'Ini akun anda';
      editBtn.textContent = 'Edit Role';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-dash-outline admin-delete-user';
      delBtn.setAttribute('data-uid', String(u?.uid || ''));
      if (isSelf) {
        delBtn.disabled = true;
        delBtn.style.opacity = '0.6';
        delBtn.style.cursor = 'not-allowed';
      }
      delBtn.textContent = 'Hapus';

      wrapper.appendChild(editBtn);
      wrapper.appendChild(delBtn);
      tdActions.appendChild(wrapper);

      tr.appendChild(tdNama);
      tr.appendChild(tdEmail);
      tr.appendChild(tdRole);
      tr.appendChild(tdActions);

      tbody.appendChild(tr);
    });

    if (statusEl) statusEl.textContent = `${users.length} user`;
  }

  function openEditRoleModal(uid, currentRole) {
    const newRole = window.prompt(
      'Pilih role baru: super_admin / admin_soal / user',
      currentRole || DEFAULT_NEW_ROLE
    );

    if (!newRole) return;
    if (newRole === currentRole) {
      notify('Role tidak berubah.', 'info');
      return;
    }
    if (![ROLE.SUPER_ADMIN, ROLE.ADMIN_SOAL, ROLE.USER].includes(newRole)) {
      notify('Role tidak valid.', 'error');
      return;
    }

    editUserRole(uid, newRole);
  }

  async function editUserRole(uid, newRole) {
    const statusEl = getEl('admin-users-status');
    if (statusEl) statusEl.textContent = 'Menyimpan...';

    try {
      await db.collection('users').doc(uid).update({ role: newRole });
      notify('Role berhasil diperbarui.', 'success');
      await loadUsers();
    } catch (e) {
      console.error('editUserRole error', e);
      notify('Gagal memperbarui role.', 'error');
    } finally {
      if (statusEl && getCurrentUser()) statusEl.textContent = 'Siap';
    }
  }

  async function deleteUser(uid) {
    const statusEl = getEl('admin-users-status');
    if (statusEl) statusEl.textContent = 'Menghapus...';

    const ok = window.confirm('Konfirmasi hapus user ini? Tindakan ini tidak bisa dibatalkan.');
    if (!ok) return;

    try {
      await db.collection('users').doc(uid).delete();
      notify('User berhasil dihapus.', 'success');
      await loadUsers();
    } catch (e) {
      console.error('deleteUser error', e);
      notify('Gagal menghapus user.', 'error');
    } finally {
      if (statusEl && getCurrentUser()) statusEl.textContent = 'Siap';
    }
  }

  async function checkAccessAndInit() {
    // Wait for auth to be fully initialized (prevents null userData on hard reload)
    await new Promise(resolve => {
      const user = getCurrentUser();
      if (user) { resolve(); return; }
      const unsub = window.auth?.onAuthStateChanged(u => {
        if (u || u === null) { unsub(); resolve(); }
      });
    });

    const userData = await getCurrentUserDoc();
    console.log('[admin.js] userData:', JSON.stringify(userData));
    const role = getUserRoleSafely(userData);
    console.log('[admin.js] role detected:', role);

    if (!role) {
      notify('Akun Anda belum punya role yang valid. Hubungi admin.', 'warning');
      navigate('dashboard');
      return;
    }

    lockTabsByRole(role);

    // init default panel sesuai role
    showPanel(role === ROLE.ADMIN_SOAL ? 'soal' : 'dashboard');

    // Only after page is visible and user is confirmed — attach button handlers here
    // (not in init() top-level because buttons may not be in DOM yet at that point)
    attachButtonHandlers();

    if (role === ROLE.SUPER_ADMIN) {
      await loadUsers();
      // Note: search + edit/delete handlers are already registered
      // via attachPersistentHandlers() — do NOT duplicate them here.
      return;
    }

    if (role === ROLE.ADMIN_SOAL) {
      notify('Akses Admin Soal: Kelola User disembunyikan.', 'info', 2500);
      return;
    }

    notify('Anda tidak memiliki akses ke panel admin.', 'warning');
    navigate('dashboard');
  }

  function init() {
    attachTabHandlers();       // static DOM, safe to re-call
    attachPersistentHandlers(); // runs once only (_initialized guard)
    // attachButtonHandlers() is called inside checkAccessAndInit()
    // after user is confirmed and page is visible — to ensure buttons exist in DOM

    checkAccessAndInit().catch((e) => {
      console.error('admin.js init error', e);
      notify('Terjadi kesalahan memuat panel admin.', 'error');
    });
  }

  // hashchange: guard so init() does not double-execute on the same hash entry.
  let _lastHash = '';
  window.addEventListener('hashchange', () => {
    const hash = (window.location.hash || '').replace('#', '');
    const isAdminPage = ['page-admin', 'admin', 'admin-dashboard', 'page-admin-dashboard'].includes(hash);
    if (isAdminPage && hash !== _lastHash) {
      _lastHash = hash;
      init();
    }
  });

  const currentHash = (window.location.hash || '').replace('#', '');
  const isCurrentAdminPage = ['page-admin', 'admin', 'admin-dashboard', 'page-admin-dashboard'].includes(currentHash);
  if (isCurrentAdminPage) {
    _lastHash = currentHash;
    init();
  }
})();
