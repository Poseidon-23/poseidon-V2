/* ==================== DASHBOARD MODULE ==================== */
/* global getEl, navigate, notify, getAuth, getDb */

let currentUserData = null;

/* Set greeting sedini mungkin supaya tidak ada flicker.
   Default HTML bisa sempat ter-render; kita sembunyikan sampai Firestore siap. */
const _dashboardGreeting = getEl('dashboard-greeting');
if (_dashboardGreeting) {
  _dashboardGreeting.textContent = '';
  _dashboardGreeting.style.visibility = 'hidden';
}

function applyDashboardTabFromStorageEarly_() {
  const ACTIVE_TAB_KEY = 'poseidon_dashboard_active_tab_v1';

  let savedTab = null;
  try {
    savedTab = localStorage.getItem(ACTIVE_TAB_KEY);
  } catch (e) {}

  if (!savedTab) return false;

  const normalized = String(savedTab || '').trim();
  if (!normalized) return false;

  // sidebar link active
  document.querySelectorAll('.sidebar-link').forEach((link) => {
    const tabName = link.dataset.tab;
    link.classList.toggle('active', tabName === normalized);
  });

  // panel active
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
  const target = getEl(`tab-${normalized}`);
  if (target) target.classList.add('active');

  return true;
}

// Kurangi flicker saat refresh: tahan dulu tampilan dashboard, lalu pasang tab yang benar dari localStorage
try {
  const pageDashboard = getEl('page-dashboard');
  if (pageDashboard) {
    pageDashboard.style.visibility = 'hidden';
    const applied = applyDashboardTabFromStorageEarly_();
    // Kalau tidak ada tab tersimpan, biarkan default HTML (beranda) tetap tampil setelah engine init
    if (applied) pageDashboard.style.visibility = '';
    else {
      // reveal tetap, agar tidak blank jika tidak ada data localStorage
      pageDashboard.style.visibility = '';
    }
  }
} catch (e) {}


// ========== INIT ==========
function initDashboard() {
  const user = getAuth().currentUser;
  if (!user) {
    navigate('login');
    return;
  }

  const ACTIVE_TAB_KEY = 'poseidon_dashboard_active_tab_v1';

  function applyActiveTabFromStorage_() {
    let savedTab = null;
    try {
      savedTab = localStorage.getItem(ACTIVE_TAB_KEY);
    } catch (e) {}

    // fallback: kalau tidak ada, biarkan default HTML (beranda)
    if (!savedTab) return;

    const normalized = String(savedTab || '').trim();
    if (!normalized) return;

    // set sidebar-link active
    document.querySelectorAll('.sidebar-link').forEach((link) => {
      const tabName = link.dataset.tab;
      link.classList.toggle('active', tabName === normalized);
    });

    // set tab-panel active
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    const target = getEl(`tab-${normalized}`);
    if (target) target.classList.add('active');
  }

  // Prefill dari localStorage agar tidak ada flicker saat refresh
  const greeting = getEl('dashboard-greeting');
  if (greeting) {
    let savedNama = null;
    try {
      savedNama = localStorage.getItem(`dashboard_nama_${user.uid}`);
    } catch (e) {}

    const safeNama = savedNama ? String(savedNama).trim() : '';
    if (safeNama) {
      greeting.textContent = `Selamat datang, ${safeNama}`;
      greeting.style.visibility = 'visible';
    } else {
      // jangan tampilkan placeholder apa pun sampai nama ada
      greeting.style.visibility = 'hidden';
      greeting.textContent = '';
    }
  }

  loadUserData(user.uid);
  setupSidebarNavigation();
  // apply active tab after listeners/components set
  applyActiveTabFromStorage_();
  setupMobileToggle();
  setupSidebarToggle();
  setupLogout();
  setupProfileForm();
  renderSidebarLogo();
  renderDashboardIcons();

  // Jika tab Akademik sudah aktif (mis. karena navigasi tertentu), load sekarang juga
  try {
    const tabAkademik = getEl('tab-akademik');
    if (tabAkademik?.classList?.contains('active')) {
      loadAkademikLobbies_();
    }
  } catch (e) {}
}

// ========== DATA ==========
async function loadUserData(uid) {
  try {
    const doc = await getDb().collection('users').doc(uid).get();
    if (doc.exists) {
      currentUserData = doc.data();
      updateDashboardUI(currentUserData);
      return;
    }

    // Fallback jika dokumen tidak ada: pakai cache nama jika ada
    let savedNama = null;
    try {
      savedNama = localStorage.getItem(`dashboard_nama_${uid}`);
    } catch (e) {}
    updateDashboardUI({ nama: savedNama || 'User' });
  } catch (error) {
    console.error('Gagal memuat data user:', error);
    notify('Gagal memuat data profil.', 'error');

    // Pastikan greeting tidak tetap tersembunyi: pakai cache nama jika ada
    let savedNama = null;
    try {
      savedNama = localStorage.getItem(`dashboard_nama_${uid}`);
    } catch (e) {}
    updateDashboardUI({ nama: savedNama || 'User' });
  }
}

// ========== UI UPDATE ==========
function updateDashboardUI(data) {
  // Topbar greeting
  const greeting = getEl('dashboard-greeting');
  if (greeting) {
    const uid = getAuth()?.currentUser?.uid;
    let savedNama = null;
    if (uid) {
      try {
        savedNama = localStorage.getItem(`dashboard_nama_${uid}`);
      } catch (e) {
        // ignore (storage might be blocked)
      }
    }

    const nama = data.nama || savedNama || 'User';
    greeting.textContent = `Selamat datang, ${nama}`;
    greeting.style.visibility = 'visible';

    // Simpan untuk prefill pada refresh berikutnya
    if (uid) {
      try {
        localStorage.setItem(`dashboard_nama_${uid}`, nama);
      } catch (e) {
        // ignore (storage might be blocked)
      }
    }
  }

  // Overview cards (New Phase 2)
  const examCountEl = getEl('overview-exam-count');
  const historyCountEl = getEl('overview-history-count');
  const bookingStatusEl = getEl('overview-booking-status');
  const tokenCountEl = getEl('overview-token-count');
  
  if (examCountEl) examCountEl.textContent = '0 Tersedia';
  if (historyCountEl) historyCountEl.textContent = '0 Riwayat';
  if (bookingStatusEl) bookingStatusEl.textContent = 'Belum Ada';
  if (tokenCountEl) tokenCountEl.textContent = data.token ? `${data.token} Koin` : '0 Koin';

  // Profile form
  const namaEl = getEl('profile-nama');
  const emailFormEl = getEl('profile-email');
  const genderEl = getEl('profile-gender');
  const waFormEl = getEl('profile-wa');
  if (namaEl) namaEl.value = data.nama || '';
  if (emailFormEl) emailFormEl.value = data.email || '';
  if (genderEl) genderEl.value = data.gender || '';
  if (waFormEl) waFormEl.value = data.noWa || '';
}

// ========== SIDEBAR ==========
function renderSidebarLogo() {
  const logoContainer = getEl('sidebar-logo');
  if (logoContainer && typeof getLogo === 'function') {
    logoContainer.innerHTML = getLogo('nav-logo-icon drop-shadow-md');
  }
}

function renderDashboardIcons() {
  if (typeof icons === 'undefined') return;
  
  // Cards
  if (getEl('icon-exam')) getEl('icon-exam').innerHTML = icons.exam;
  if (getEl('icon-history')) getEl('icon-history').innerHTML = icons.history;
  if (getEl('icon-calendar')) getEl('icon-calendar').innerHTML = icons.calendar;
  if (getEl('icon-token')) getEl('icon-token').innerHTML = icons.token;
  
  // Empty states
  if (getEl('empty-icon-exam')) getEl('empty-icon-exam').innerHTML = icons.exam;
  if (getEl('empty-icon-history')) getEl('empty-icon-history').innerHTML = icons.history;
  if (getEl('empty-icon-calendar')) getEl('empty-icon-calendar').innerHTML = icons.calendar;
}

let _akademikLobbiesLoaded = false;

function getAkademikLobbyMeta_(code) {
  const normalized = String(code || '').trim().toLowerCase();

  // Map judul + deskripsi supaya mirip kartu sebelumnya.
  switch (normalized) {
    case 'inggris':
      return { title: 'Bahasa Inggris', desc: 'Ujian kemampuan membaca, tata bahasa, dan kosakata bahasa Inggris.' };
    case 'numerik':
      return { title: 'Penalaran Numerik', desc: 'Tes logika matematika, deret angka, dan aritmatika dasar.' };
    case 'umum':
      return { title: 'Pengetahuan Umum', desc: 'Tes wawasan global dan pengetahuan umum dunia.' };
    case 'wawasan':
      return { title: 'Wawasan Kebangsaan', desc: 'Pancasila, UUD 1945, Bhinneka Tunggal Ika, dan NKRI.' };
    case 'komputer':
      return { title: 'Tes Komputer', desc: 'Menguji pemahaman perangkat lunak dan sistem operasi dasar.' };
    case 'mental_ideologi':
      return { title: 'Mental Ideologi', desc: 'Menilai tingkat kepatuhan terhadap nilai-nilai ideologi negara.' };
    default:
      return { title: String(code || '').replaceAll('_', ' '), desc: 'Ujian akademik.' };
  }
}

function removeAkademikEmptyState_() {
  const tab = getEl('tab-akademik');
  const existing = tab?.querySelector?.('#akademik-empty-state');
  if (existing) existing.remove();
}

function renderAkademikEmptyState_() {
  const tab = getEl('tab-akademik');
  if (!tab) return;

  removeAkademikEmptyState_();

  const grid = getEl('akademik-lobbies-grid');
  if (grid) grid.style.display = 'none';

  const el = document.createElement('div');
  el.id = 'akademik-empty-state';
  el.className = 'empty-state';
  el.style.marginTop = '20px';
  el.innerHTML = `
    <div class="empty-icon">${typeof icons !== 'undefined' ? (icons.akademik || '') : ''}</div>
    <h4>Tidak ada kartu ujian</h4>
    <p>Soal Akdemik belum tersedia. Cek kembali nanti.</p>
  `;
  tab.appendChild(el);
}

function isPremiumAkademikLobby_(lobbyKategori, code) {
  const akses = String(lobbyKategori || '').trim().toLowerCase().replaceAll('_', ' ');
  if (akses.includes('premium')) return true;
  if (akses.includes('free')) return false;

  // Kalau kolom akses kosong/unknown, default FREE (biar tidak semua jadi PREMIUM)
  return false;
}

function renderAkademikLobbies_(lobbies) {
  const grid = getEl('akademik-lobbies-grid');
  if (!grid) return;

  removeAkademikEmptyState_();

  // Jika kosong: tidak menampilkan kartu
  if (!Array.isArray(lobbies) || lobbies.length === 0) {
    renderAkademikEmptyState_();
    return;
  }

  // Bersihkan kartu hardcoded
  grid.innerHTML = '';
  grid.style.display = '';

  lobbies.forEach((lobby) => {
    const code = String(lobby?.code || '').trim();
    if (!code) return;

    const metaSource = String(lobby?.jenisTes || lobby?.kategori || code || '');
    const meta = getAkademikLobbyMeta_(metaSource);

    const card = document.createElement('div');
    card.className = 'glass-card exam-lobby-card';

    const iconHtml = (typeof icons !== 'undefined' && icons.akademik) ? icons.akademik : '';
    const isPremium = isPremiumAkademikLobby_(lobby.kategori, code);

    const badgeHtml = isPremium
      ? `<span class="badge badge-premium">PREMIUM</span>`
      : `<span class="badge badge-free">FREE</span>`;

    card.innerHTML = `
      <div class="exam-card-header">
        <div class="card-icon" style="color: var(--text);">
          ${iconHtml}
        </div>
        ${badgeHtml}
      </div>
      <h4>${meta.title}</h4>
      <p class="text-muted" style="margin-top:8px;margin-bottom:14px;">${meta.desc}</p>
    `;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-dash-primary';
    btn.style.width = '100%';
    btn.textContent = 'Mulai Ujian';

    btn.addEventListener('click', () => {
      // Gunakan jenisTes untuk id/jenis ujian (judul header & filter soal).
      const jenisTesCode = String(lobby?.jenisTes || lobby?.code || '').trim();
      const accessLabelForStart = isPremium ? (lobby?.kategori ?? 'premium') : 'free';
      window.examEngine?.startExam?.(jenisTesCode, accessLabelForStart, btn);
    });

    card.appendChild(btn);
    grid.appendChild(card);
  });
}

async function loadAkademikLobbies_() {
  if (_akademikLobbiesLoaded) return;
  _akademikLobbiesLoaded = true;

  const grid = getEl('akademik-lobbies-grid');
  if (grid) {
    grid.innerHTML = '';
    grid.style.display = 'grid';
    grid.style.opacity = '0.9';
    grid.style.pointerEvents = 'none';
    grid.innerHTML = `
      <div style="grid-column:1/-1;display:flex;align-items:center;gap:10px;color:#64748b;padding:16px 0;">
        <span class="spinner spinner-sm" aria-hidden="true"></span>
        Memuat kartu ujian...
      </div>
    `;
  }

  try {
    const user = getAuth().currentUser;
    const email = user?.email || '';
    const uid = user?.uid || null;

    const result = await callGAS('listAkademikLobbies', email, null, uid);

    if (!result || !result.success) {
      renderAkademikEmptyState_();
      notify?.(result?.message ? String(result.message) : 'Gagal memuat kartu ujian.', 'error');
      return;
    }

    const lobbies = Array.isArray(result.lobbies) ? result.lobbies : [];
    renderAkademikLobbies_(lobbies);
  } catch (e) {
    console.error('[dashboard] loadAkademikLobbies error', e);
    renderAkademikEmptyState_();
  } finally {
    if (grid) {
      grid.style.opacity = '';
      grid.style.pointerEvents = '';
    }
  }
}

function setupSidebarNavigation() {
  const ACTIVE_TAB_KEY = 'poseidon_dashboard_active_tab_v1';

  document.querySelectorAll('.sidebar-link').forEach(link => {
    link.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
      link.classList.add('active');

      const tabName = link.dataset.tab;
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      const target = getEl(`tab-${tabName}`);
      if (target) target.classList.add('active');

      // Persist active tab
      try {
        if (tabName) localStorage.setItem(ACTIVE_TAB_KEY, tabName);
      } catch (e) {}

      // Close mobile sidebar after selection
      const sidebar = getEl('sidebar');
      if (sidebar && window.innerWidth < 768) {
        sidebar.classList.remove('open');
      }

      // Lazy-load lobby kartu Akademik saat tab dibuka
      // Setel ulang flag supaya daftar bisa refresh kalau sheet baru terisi.
      if (tabName === 'akademik') {
        _akademikLobbiesLoaded = false;
        loadAkademikLobbies_();
      }
    });
  });
}

let _sidebarToggleBound = false;

function setupMobileToggle() {
  const toggleBtn = getEl('sidebar-toggle');
  const sidebar = getEl('sidebar');
  if (!toggleBtn || !sidebar) return;

  if (_sidebarToggleBound) return;
  _sidebarToggleBound = true;

  toggleBtn.addEventListener('click', () => {
    sidebar.classList.toggle('open');
  });
}

function setupSidebarToggle() {
  const toggleBtn = getEl('sidebar-toggle');
  const layout = getEl('dash-layout');
  const sidebar = getEl('sidebar');
  if (!toggleBtn || !layout) return;

  toggleBtn.addEventListener('click', (e) => {
    // Desktop: tetap toggle collapsed layout
    layout.classList.toggle('sidebar-collapsed');

    // Mobile (<=1024px): sinkronkan juga state sidebar agar CSS mobile ikut bekerja
    // (rule mobile di style.css meng-override perilaku sehingga hanya collapsed kadang tidak terlihat)
    if (sidebar && window.innerWidth <= 1024) {
      sidebar.classList.toggle('open');
    }

    e.stopPropagation();
  });
}

// ========== LOGOUT ==========
function setupLogout() {
  const logoutBtn = getEl('btn-logout-sidebar');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await getAuth().signOut();
        notify(
          'Anda telah logout.',
          'info',
          APP_CONFIG?.timeouts?.toastLogout || 3000
        );
        navigate('home');
      } catch (error) {
        notify('Gagal logout.', 'error');
      }
    });
  }
}

// ========== PROFILE UPDATE ==========
function setupProfileForm() {
  const form = getEl('form-update-profil');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const wa = getEl('profile-wa')?.value?.trim() || '';
    if (wa && !/^08[0-9]{8,13}$/.test(wa)) {
      notify('Format nomor WA tidak valid.', 'error');
      return;
    }

    const user = getAuth().currentUser;
    if (!user) return;

    try {
      await getDb().collection('users').doc(user.uid).update({ noWa: wa });
      notify('Nomor WhatsApp berhasil diperbarui.', 'success');
    } catch (error) {
      notify('Gagal memperbarui profil.', 'error');
    }
  });
}

/*
  ========== START ==========
  Jalankan saat dashboard diakses.
  Catatan: jangan pakai guard "sekali init" karena saat user berpindah (mis. back dari admin tanpa reload penuh),
  dashboard bisa kebawa data uid sebelumnya.
*/
let lastInitUid = null;

function shouldInitDashboard() {
  const pageDashboard = getEl('page-dashboard');
  if (!pageDashboard) return false;

  // Jika ada ujian aktif (yang akan di-resume oleh exam.js), jangan init dashboard agar tidak terjadi flicker.
  try {
    const raw = sessionStorage.getItem('poseidon_exam_state_v1');
    if (raw) {
      const data = JSON.parse(String(raw));
      if (data && data.isActive && !data.hasSubmitted) return false;
    }
  } catch (e) {}

  const currentHash = (window.location.hash || '').replace('#', '');
  const hashLooksLikeDashboard = currentHash === 'dashboard';

  // Kalau hash-nya pas, anggap dashboard perlu init
  if (hashLooksLikeDashboard) return true;

  // Kalau DOM page dashboard sudah aktif, anggap perlu init juga
  return pageDashboard.classList.contains('active') && pageDashboard.getAttribute('aria-hidden') === 'false';
}

(function waitForAuth() {
  if (window.auth && window.db) {
    const tryInit = () => {
      if (!shouldInitDashboard()) return;

      const auth = getAuth();
      new Promise((resolve) => {
        const unsub = auth.onAuthStateChanged(() => {
          unsub();
          resolve();
        });
      }).then(() => {
        const user = auth.currentUser;
        if (!user) {
          navigate('login');
          return;
        }

        // Prevent double-init on refresh (load + hashchange + auth observer can trigger twice)
        // Only re-init when UID actually changes.
        if (lastInitUid === user.uid) return;
        lastInitUid = user.uid;
        initDashboard();
      });
    };

    // Coba init sekarang (akan menunggu authStateReady)
    tryInit();

    // Dengarkan perubahan hash
    window.addEventListener('hashchange', tryInit);

    // fallback
    window.addEventListener('load', tryInit);
  } else {
    setTimeout(waitForAuth, 50);
  }
})();

async function beliPaketToken(kodePaket) {
  const user = window.auth?.currentUser;
  if (!user) {
    notify('Silakan login terlebih dahulu.', 'error');
    return;
  }

  notify('Menyiapkan gerbang pembayaran...', 'info', 3000);

  try {
    // Hanya mengirim ID dan Kode Paket (Harga dijaga ketat di Server)
    const payload = JSON.stringify({
      uid: user.uid,
      kode_paket: kodePaket,
      nama_user: user.displayName || 'Ksatria'
    });

    const result = await callGAS('buyToken', user.email, payload);

    if (result.success && result.snapToken) {
      // Munculkan Popup Midtrans
      window.snap.pay(result.snapToken, {
        onSuccess: function(result){
          notify('Pembayaran Berhasil! Sistem sedang memproses token Anda...', 'success', 5000);
          console.log('Success:', result);
        },
        onPending: function(result){
          notify('Menunggu pembayaran Anda diselesaikan.', 'info');
          console.log('Pending:', result);
        },
        onError: function(result){
          notify('Pembayaran gagal atau kadaluarsa.', 'error');
          console.log('Error:', result);
        },
        onClose: function(){
          notify('Anda menutup jendela sebelum menyelesaikan pembayaran.', 'warning');
        }
      });
    } else {
      notify('Gagal membuat tagihan: ' + result.message, 'error');
    }
  } catch (error) {
    logError('BeliToken', error);
    notify('Terjadi kesalahan saat menghubungi server pembayaran.', 'error');
  }
}

/**
 * Me-render halaman pembelian token
 */
async function loadBeliTokenPage() {
  const main = document.getElementById('main-content');
  if (!main) return;

  // Loading state (OK pakai innerHTML karena tidak ada data dinamis)
  main.innerHTML = `
    <div class="flex flex-col items-center justify-center min-h-[60vh]">
      <div class="animate-spin rounded-full h-12 w-12 border-t-4 border-b-4 border-blue-600 mb-4"></div>
      <p class="text-gray-500 font-medium">Menghubungkan ke Pusat Harga...</p>
    </div>
  `;

  try {
    const result = await callGAS('getPaketHarga');

    if (!result.success) {
      // Jangan innerHTML dari message (defensive)
      main.textContent = String(result.message || 'Gagal memuat data paket harga.');
      return;
    }

    const paketData = Array.isArray(result.data) ? result.data : [];

    const iconsToken = icons?.token || '🪙';
    const iconsInfo = icons?.info || 'ℹ️';
    const iconsCheck = icons?.check || '✓';

    // Header + skeleton container (tanpa data dari sheets)
    main.innerHTML = `
      <div class="max-w-6xl mx-auto px-4 py-8">
        <div class="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 class="text-3xl font-extrabold text-slate-800 tracking-tight">🛒 Pusat Logistik Token</h1>
            <p class="text-slate-500 mt-1 text-lg">Persenjatai akun Anda untuk menghadapi simulasi CAT.</p>
          </div>
          <div class="bg-blue-900 text-white p-4 rounded-2xl shadow-xl flex items-center gap-4 min-w-[200px]">
            <div class="bg-blue-700 p-3 rounded-xl">${iconsToken}</div>
            <div>
              <p class="text-xs text-blue-200 font-bold uppercase tracking-wider">Saldo Saat Ini</p>
              <h3 class="text-2xl font-black" id="current-token-display">...</h3>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="paket-grid"></div>

        <div class="mt-12 bg-slate-50 rounded-3xl p-6 flex flex-col md:flex-row items-center justify-between border border-slate-100">
           <div class="flex items-center gap-4 mb-4 md:mb-0 text-slate-500">
              ${iconsInfo}
              <p class="text-sm">Pembayaran aman didukung oleh <b>Midtrans</b>. Token akan bertambah otomatis setelah transaksi diverifikasi.</p>
           </div>
           <button id="btn-history-token" class="text-blue-600 font-bold text-sm hover:underline italic">Lihat Riwayat Pembelian &raquo;</button>
        </div>
      </div>
    `;

    const grid = document.getElementById('paket-grid');
    const btnHistory = document.getElementById('btn-history-token');

    if (btnHistory) btnHistory.addEventListener('click', () => navigate('history-token'));

    if (!grid) return;

    paketData.forEach((p) => {
      const kodePaket = String(p?.kode_paket || '').trim();
      const namaPaket = String(p?.nama_paket || '').trim();
      const jumlahToken = Number(p?.jumlah_token ?? 0);
      const hargaRp = Number(p?.harga_rp ?? 0);

      if (!kodePaket) return;

      const isPopular = Number.isFinite(jumlahToken) && jumlahToken >= 5;

      const card = document.createElement('div');
      card.className =
        'bg-white rounded-3xl shadow-sm border-2 ' +
        (isPopular ? 'border-blue-500 ring-4 ring-blue-50' : 'border-slate-100') +
        ' p-6 transition-all hover:shadow-xl relative overflow-hidden group';

      if (isPopular) {
        const ribbon = document.createElement('div');
        ribbon.className =
          'absolute top-0 right-0 bg-blue-500 text-white text-[10px] font-black px-4 py-1 rounded-bl-xl uppercase tracking-tighter';
        ribbon.textContent = 'Paling Laris';
        card.appendChild(ribbon);
      }

      const header = document.createElement('div');
      header.className = 'mb-6';

      const h3 = document.createElement('h3');
      h3.className = 'text-xl font-bold text-slate-800';
      h3.textContent = namaPaket || '-';
      header.appendChild(h3);

      const priceWrap = document.createElement('div');
      priceWrap.className = 'flex items-baseline gap-1 mt-2';

      const price = document.createElement('span');
      price.className = 'text-3xl font-black text-slate-900';
      const hargaText = Number.isFinite(hargaRp) ? hargaRp.toLocaleString('id-ID') : '0';
      price.textContent = `Rp ${hargaText}`;

      priceWrap.appendChild(price);
      header.appendChild(priceWrap);

      const features = document.createElement('div');
      features.className = 'space-y-4 mb-8';

      const addFeatureRow = (text) => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-3 text-slate-600';

        const icon = document.createElement('span');
        icon.className = 'text-blue-500';
        // iconsCheck berasal dari file lokal, bukan dari Sheets; tetap aman
        icon.innerHTML = iconsCheck;

        const label = document.createElement('span');
        label.className = 'font-medium text-sm';
        label.textContent = text;

        row.appendChild(icon);
        row.appendChild(label);
        features.appendChild(row);
      };

      // Row 1: Menambah X Token Ujian
      const row1 = document.createElement('div');
      row1.className = 'flex items-center gap-3 text-slate-600';

      const row1Icon = document.createElement('span');
      row1Icon.className = 'text-blue-500';
      row1Icon.innerHTML = iconsCheck;

      const row1Label = document.createElement('span');
      row1Label.className = 'font-medium text-sm';
      row1Label.textContent = `Menambah ${Number.isFinite(jumlahToken) ? jumlahToken : 0} Token Ujian`;

      row1.appendChild(row1Icon);
      row1.appendChild(row1Label);
      features.appendChild(row1);

      // Row 2
      const row2 = document.createElement('div');
      row2.className = 'flex items-center gap-3 text-slate-600';

      const row2Icon = document.createElement('span');
      row2Icon.className = 'text-blue-500';
      row2Icon.innerHTML = iconsCheck;

      const row2Label = document.createElement('span');
      row2Label.className = 'font-medium text-sm';
      row2Label.textContent = 'Akses Seluruh Mata Pelajaran';

      row2.appendChild(row2Icon);
      row2.appendChild(row2Label);
      features.appendChild(row2);

      // Row 3
      const row3 = document.createElement('div');
      row3.className = 'flex items-center gap-3 text-slate-600';

      const row3Icon = document.createElement('span');
      row3Icon.className = 'text-blue-500';
      row3Icon.innerHTML = iconsCheck;

      const row3Label = document.createElement('span');
      row3Label.className = 'font-medium text-sm';
      row3Label.textContent = 'Berlaku Selamanya (Tanpa Expired)';

      row3.appendChild(row3Icon);
      row3.appendChild(row3Label);
      features.appendChild(row3);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'w-full py-4 rounded-2xl font-black text-sm uppercase tracking-widest transition-all ' +
        (isPopular ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-slate-100 text-slate-800 hover:bg-slate-200');
      btn.textContent = 'Ambil Paket Ini';
      btn.addEventListener('click', () => beliPaketToken(kodePaket));

      card.appendChild(header);
      card.appendChild(features);
      card.appendChild(btn);

      grid.appendChild(card);
    });

    updateCurrentTokenDisplay();
  } catch (error) {
    logError('LoadBeliToken', error);
    main.textContent = 'Gagal memuat logistik. Periksa koneksi radar.';
  }
}

/**
 * Update angka saldo token di dashboard beli
 */
async function updateCurrentTokenDisplay() {
  const display = document.getElementById('current-token-display');
  if (!display) return;
  
  const user = window.auth?.currentUser;
  if (!user) return;

  const result = await callGAS('getTokenBalance', user.email, user.uid);
  if (result.success) {
    display.textContent = result.token;
  }
}
