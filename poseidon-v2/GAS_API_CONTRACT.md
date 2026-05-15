# POSEIDON v2.0 — GAS Spreadsheet API Contract

Dokumen ini mendefinisikan kontrak minimal action yang harus didukung oleh Google Apps Script
agar frontend (`js/token-service.js`, `js/exam-service.js`) bisa bekerja dengan “data real” dari Spreadsheet.

## Assumsi transport saat ini
Frontend memakai `callGAS(action, email, codeOrPayload)` dari `js/app.js`.

- `action` dikirim sebagai form field: `action`
- `email` dikirim sebagai form field: `email`
- `code` dikirim sebagai form field: `code` (opsional)
- Respons diharapkan JSON dengan field minimal `success: boolean`

> Catatan: Saat ini frontend mengirim payload JSON untuk submit lewat parameter `code`.
> Jadi backend GAS harus membaca `code` sebagai string JSON dan `JSON.parse()`.

---

## 1) Token — MVP manual via admin

### Action: `getTokenBalance`
**Frontend (tokenService):**
- call: `callGAS('getTokenBalance', email)`
- parameter backend: `email` (ambil uid dari mapping atau simpan by email)

**Response (contoh):**
```json
{
  "success": true,
  "balance": 0,
  "tokenByType": {
    "kecermatan": 0
  }
}
```

**Kaidah domain:**
- Jawaban blueprint: **1 token = Kecermatan**
- Untuk MVP, cukup mapping hanya untuk `kecermatan`:
  - `tokenByType.kecermatan` atau `balance` dipakai sebagai token Kecermatan.

**Error Response (contoh):**
```json
{ "success": false, "message": "User belum terdaftar token." }
```

---

## 2) Exam — Wiring real via Spreadsheet (MVP Phase 1 wiring)

### Action: `startExamSession`
**Frontend (examService):**
- call: `callGAS('startExamSession', email, category)`
- `category` dikirim via `code`
- yang dipakai saat ini:
  - `'psikologi'` (marathon premium, butuh token kecermatan)
  - kategori akademik/yang lain belum gated

**Input yang harus diproses di GAS:**
- `email`
- `category` (dari `code`)

**Respons (contoh):**
```json
{
  "success": true,
  "sessionId": "sess_123",
  "durationSeconds": 5400,
  "questions": [
    {
      "id": "q1",
      "text": "Teks soal ...",
      "options": [
        { "id": "A", "text": "Pilihan A" },
        { "id": "B", "text": "Pilihan B" }
      ]
    }
  ]
}
```

**Kaidah integritas:**
- GAS harus mengambil soal dari sheet bank soal terkait.
- Jawaban kunci (`answer_key`) **tidak dikirim** ke frontend.

---

### Action: `submitExamSession`
**Frontend (examService):**
- call: `callGAS('submitExamSession', email, payloadStr)`
- `payloadStr` dikirim via `code` sebagai JSON string

**Payload yang dikirim frontend (contoh):**
```json
{
  "sessionId": "sess_123",
  "answers": { "0": "A", "1": "C" },
  "doubts": { "0": true, "1": false }
}
```

**Respons (contoh):**
```json
{
  "success": true,
  "score": 78,
  "perQuestion": [
    { "questionId": "q1", "correct": true },
    { "questionId": "q2", "correct": false }
  ],
  "violations": []
}
```

**Kaidah integritas:**
- GAS harus melakukan evaluasi berdasarkan `answer_key` dari sheet.
- GAS menulis log ke `Log_Aktivitas` (minimal: submit event).
- Untuk anti-cheat hardening bisa ditambah di fase berikutnya, tapi minimal log sudah disarankan.

---

## 3) Mapping kategori (front-end saat ini)
Guard premium di `js/exam.js` mengunci jika:
- `category === 'kecermatan' || category === 'psikologi'`
Tombol UI saat ini mengirim:
- `'psikologi'` (marathon)

**Jadi GAS tidak perlu menerima `'kecermatan'` untuk MVP.**
Cukup `'psikologi'` untuk memilih bank soal psikologi.

---

## Checklist implementasi backend (Wajib untuk “real wiring”)
1. Implement `getTokenBalance`
2. Implement `startExamSession`
3. Implement `submitExamSession`
4. Sheet ops: baca soal dari tab yang sesuai
5. Simpan sesi/jawaban minimal untuk menghitung skor konsisten
