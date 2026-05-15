/* ==================== KONTEN DINAMIS LANDING PAGE ==================== */
/* global icons */

const features = [
  {
    icon: icons.target,
    title: 'Tes Akademik',
    desc: 'Soal-soal seleksi TNI/POLRI & kedinasan: TIU, TWK, TKP, Matematika, Bahasa Indonesia dan lainnya dengan sistem CAT berbasis komputer.',
    color: 'blue'
  },
  {
    icon: icons.brain,
    title: 'Tes Psikologi',
    desc: 'Kraepelin, Pauli, DISC, MBTI, dan berbagai tes psikologi standar yang digunakan dalam seleksi resmi. Hasil otomatis & akurat.',
    color: 'purple'
  },
  {
    icon: icons.run,
    title: 'Tes Jasmani',
    desc: 'Rekap dan penilaian tes fisik: lari, push-up, sit-up, pull-up, dan renang. Input hasil dan sistem menghitung nilai secara otomatis.',
    color: 'green'
  },
  {
    icon: icons.chart,
    title: 'Dashboard Admin',
    desc: 'Kelola peserta, sesi ujian, bank soal, dan pantau performa semua siswa secara real-time dari satu panel terpusat.',
    color: 'yellow'
  },
  {
    icon: icons.shield,
    title: 'Anti Kecurangan',
    desc: 'Mode fullscreen terkunci, deteksi pindah tab, timer otomatis, dan shuffle soal memastikan ujian berjalan adil dan valid.',
    color: 'red'
  },
  {
    icon: icons.mobile,
    title: 'Responsif & Modern',
    desc: 'Tampilan modern yang optimal di desktop, tablet, dan HP. Akses dari mana saja tanpa install aplikasi tambahan.',
    color: 'cyan'
  }
];

const featureColors = {
  blue: ['rgba(59, 130, 246, 0.1)', 'rgba(59, 130, 246, 0.05)', '#3b82f6'],
  purple: ['rgba(147, 51, 234, 0.1)', 'rgba(147, 51, 234, 0.05)', '#7c3aed'],
  green: ['rgba(34, 197, 94, 0.1)', 'rgba(34, 197, 94, 0.05)', '#22c55e'],
  yellow: ['rgba(245, 158, 11, 0.1)', 'rgba(245, 158, 11, 0.05)', '#f59e0b'],
  red: ['rgba(239, 68, 68, 0.1)', 'rgba(239, 68, 68, 0.05)', '#ef4444'],
  cyan: ['rgba(6, 182, 212, 0.1)', 'rgba(6, 182, 212, 0.05)', '#06b6d4']
};

const featuresGrid = document.getElementById('featuresGrid');
if (featuresGrid) {
  features.forEach(f => {
    const c = featureColors[f.color];
    const card = document.createElement('div');
    card.className = 'feature-card';
    card.style.background = `linear-gradient(135deg, ${c[0]}, ${c[1]})`;
    card.style.borderColor = `${c[2]}40`;
    card.innerHTML = `<div class="feature-icon">${f.icon}</div><h3>${f.title}</h3><p>${f.desc}</p>`;
    featuresGrid.appendChild(card);
  });
}

/* ==================== Panduan steps ==================== */
const steps = [
  { no: '01', title: 'Daftar / Masuk Akun', desc: 'Klik tombol MASUK / DAFTAR di pojok kanan atas. Daftarkan diri dengan data yang valid atau masuk jika sudah memiliki akun.', icon: icons.login },
  { no: '02', title: 'Pilih Sesi Ujian', desc: 'Setelah masuk, pilih sesi ujian yang tersedia. Admin akan membuka sesi sesuai jadwal. Pastikan token sesi sudah diterima.', icon: icons.clipboard },
  { no: '03', title: 'Siapkan Perangkat', desc: 'Gunakan komputer atau laptop. Pastikan koneksi stabil. Browser akan masuk mode layar penuh (fullscreen) secara otomatis.', icon: icons.monitor },
  { no: '04', title: 'Kerjakan Soal', desc: 'Baca soal dengan teliti. Timer berjalan otomatis. Jawab semua soal sebelum waktu habis. Hindari pindah tab atau minimize.', icon: icons.edit },
  { no: '05', title: 'Kumpulkan Jawaban', desc: 'Setelah selesai, klik tombol Kumpulkan. Sistem akan menghitung nilai secara otomatis dan hasilnya langsung tampil.', icon: icons.check },
  { no: '06', title: 'Lihat Hasil & Rekap', desc: 'Cek nilai, peringkat, dan analisis jawaban di halaman Hasil. Admin dapat melihat rekap seluruh peserta di Dashboard.', icon: icons.trend }
];

const stepsGrid = document.getElementById('stepsGrid');
if (stepsGrid) {
  steps.forEach(step => {
    const card = document.createElement('div');
    card.className = 'step-card';
    card.innerHTML = `<div class="step-number">${step.no}</div><div style="font-size:2rem;margin-bottom:8px">${step.icon}</div><h3>${step.title}</h3><p>${step.desc}</p>`;
    stepsGrid.appendChild(card);
  });
}

/* ==================== FAQ ==================== */
const faqs = [
  { q: 'Apakah bisa mengerjakan dari HP?', a: 'Bisa, namun sangat disarankan menggunakan komputer atau laptop untuk pengalaman terbaik dan menghindari gangguan teknis.' },
  { q: 'Bagaimana jika koneksi terputus saat ujian?', a: 'Jawaban tersimpan secara berkala. Hubungi admin segera via WhatsApp jika terjadi gangguan agar sesi dapat disesuaikan.' },
  { q: 'Berapa lama waktu ujian berlangsung?', a: 'Durasi ditentukan oleh admin sesuai jenis tes. Biasanya: Akademik 90 menit, Psikologi 30-60 menit, tergantung jenis soal.' },
  { q: 'Apakah soal diacak setiap sesi?', a: 'Ya, sistem secara otomatis mengacak urutan soal dan pilihan jawaban untuk menjaga integritas ujian.' },
  { q: 'Bagaimana cara mendapatkan token ujian?', a: 'Token diberikan oleh admin melalui grup WhatsApp atau langsung saat hari ujian. Jaga kerahasiaan token Anda.' }
];

const faqGrid = document.getElementById('faqGrid');
if (faqGrid) {
  faqs.forEach(faq => {
    const item = document.createElement('div');
    item.className = 'faq-item';
    item.innerHTML = `<div class="q" style="display:flex;gap:8px"><span style="color:#F5C518;font-weight:900">Q</span>${faq.q}</div><div class="a">${faq.a}</div>`;
    faqGrid.appendChild(item);
  });
}

/* ==================== Help items ==================== */
const helpItems = [
  { icon: icons.key, title: 'Lupa Password', desc: 'Masukkan email Anda, lalu ikuti instruksi reset password.', action: 'Buka Reset Password', href: '#forgot-password' },
  { icon: icons.globe, title: 'Kendala Koneksi', desc: 'Pastikan koneksi internet stabil. Coba refresh halaman atau ganti browser (Chrome/Firefox terbaru).', action: null, href: null },
  { icon: icons.monitor, title: 'Layar Hitam / Blank', desc: 'Tekan Ctrl+Shift+R untuk hard refresh, atau bersihkan cache browser Anda.', action: null, href: null },
  { icon: icons.clock, title: 'Waktu Habis Tiba-tiba', desc: 'Sistem otomatis mengumpulkan saat waktu habis. Hasil tetap tersimpan dan akan ditampilkan.', action: null, href: null },
  { icon: icons.phone, title: 'Butuh Bantuan Teknis', desc: 'Hubungi admin segera via WhatsApp kami. Tim kami siap membantu selama jam operasional.', action: 'Chat Sekarang', href: 'https://wa.me/6282235244480?text=Halo%20Admin%20POSEIDON%2C%20saya%20butuh%20bantuan%20teknis' }
];

function openForgotPasswordFromHelp_() {
  // close Help modal directly (avoid dependency on app.js)
  try {
    const helpModal = document.getElementById('helpModal');
    if (helpModal) {
      helpModal.classList.remove('active');
      helpModal.setAttribute('aria-hidden', 'true');
    }
  } catch (e) {}

  // open Forgot Password modal directly
  try {
    const forgotModal = document.getElementById('forgotPasswordModal');
    if (!forgotModal) {
      console.error('[landing.js] forgotPasswordModal not found');
      return false;
    }

    forgotModal.classList.add('active');
    forgotModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    // reset + focus email input
    const emailInput = document.getElementById('forgot-email');
    const form = document.getElementById('form-forgot-password');
    if (form) form.reset();
    if (emailInput) emailInput.focus();
  } catch (e) {
    console.error('[landing.js] openForgotPasswordFromHelp_ error', e);
  }

  return false;
}

const helpContent = document.getElementById('helpContent');
if (helpContent) {
  helpItems.forEach(item => {
    const div = document.createElement('div');
    div.className = 'help-item';

    const isForgotPassword = item.href === '#forgot-password';
    const actionLinkHtml = item.href
        ? isForgotPassword
        ? `<a href="#" onclick="if (event && typeof event.preventDefault === 'function') event.preventDefault(); return openForgotPasswordFromHelp_();" class="help-action">💬 ${item.action}</a>`
        : `<a href="${item.href}" target="_blank" class="help-action">💬 ${item.action}</a>`
      : '';

    div.innerHTML = `<span class="help-icon">${item.icon}</span><div class="help-text"><h4>${item.title}</h4><p>${item.desc}</p>${actionLinkHtml}</div>`;
    helpContent.appendChild(div);
  });

  const emergency = document.createElement('div');
  emergency.className = 'help-emergency';
  emergency.innerHTML = '<p>Jam Operasional Admin: <strong>07.00 – 21.00 WIB</strong></p><a href="https://wa.me/6282235244480" target="_blank" class="btn-wa-banner" style="display:inline-flex">Hubungi Admin Sekarang</a>';
  helpContent.appendChild(emergency);
}
