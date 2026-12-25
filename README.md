<div align="center">

# KasKu

**Pencatat Keuangan Pribadi Berbasis Perilaku dengan Sistem 4 Amplop & Asisten Gemini AI**

[![Version](https://img.shields.io/badge/Version-1.2.1-2563EB)](CHANGELOG.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Hono](https://img.shields.io/badge/Hono-4-E36002?logo=hono&logoColor=white)](https://hono.dev/)
[![Turso](https://img.shields.io/badge/Turso-libSQL-4FF8D2?logo=turso&logoColor=black)](https://turso.tech/)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/)
[![Live](https://img.shields.io/badge/Live-sakawi.me-0F172A)](https://sakawi.me/)

Aplikasi web multi-user dan multi-mata uang untuk mengatur uang tanpa harus mencatat setiap receh. Uang bulanan dibagi ke **4 pos (Kebutuhan, Pendidikan, Hedon, Tabungan)**, lalu KasKu membantu menjaga ritme lewat jeda 48 jam, tagihan rutin, utang & PayLater, piutang, radar bocor halus, dan asisten **Gemini AI** opsional.

[Live](https://sakawi.me/) · [Fitur](#fitur-utama) · [Arsitektur](#arsitektur-sistem) · [API](#referensi-endpoint-api) · [Quick Start](#quick-start-lokal) · [Deploy](#deploy-ke-produksi) · [Changelog](CHANGELOG.md)

</div>

---

## Daftar Isi

- [Yang Baru di v1.2](#yang-baru-di-v12)
- [Fitur Utama](#fitur-utama)
- [Arsitektur Sistem](#arsitektur-sistem)
- [Keamanan & Privasi](#keamanan--privasi)
- [Referensi Endpoint API](#referensi-endpoint-api)
- [Skema Database](#skema-database)
- [Quick Start Lokal](#quick-start-lokal)
- [Pengujian](#pengujian)
- [Deploy ke Produksi](#deploy-ke-produksi)
- [Setup Admin & Undang Teman](#setup-admin--undang-teman)
- [Struktur Direktori](#struktur-direktori)

---

## Yang Baru di v1.2

| Pembaruan | Ringkasan |
|---|---|
| **Optimisasi Performa (`v1.2.1`)** | Agregasi `GET /api/bootstrap` (11 request awal jadi 1, cache sesi `WeakMap` per-request), code-splitting `React.lazy` + vendor chunking (entry JS `1.135 KB` -> `108,94 kB`), serta lazy-fetch `/api/rates` & `/api/summary/insights`. |
| **Perbaikan Ikon Mobile (`v1.2.1`)** | Menyeragamkan ukuran ikon tab `Keamanan` di layar HP (`360px` sampai `390px`) lewat `flex-shrink: 0` dan proporsi `flex-auto` di `GlidingTabs`. |
| **Glassmorphism (Light & Dark)** | Tampilan kaca translusen selektif dengan border `1px` specular, header/overlay frosted, dan Dark Mode Obsidian Emerald-Cyan. |
| **Motion halus & responsif** | `GlidingTabs` meluncur mulus, transisi geser berarah antar tab, animasi angka (`AnimatedMoney`), animasi error field + getar mikro input, dan toast dengan bilah progres. |
| **Landing Page modern** | Kartu vault 3D interaktif (`HeroVault3D`), grafik arus kas asli aplikasi, simulasi cek beli AI, pratinjau dompet, serta kartu `Total Saldo` & `Cicilan PayLater` yang mengorbit melingkar (dengan tombol Jeda/Putar). |
| **Demo Sandbox 1-klik** | Langsung coba dari landing page dengan dataset positif 6 bulan yang terrekonsiliasi, sesi terisolasi otomatis tereset saat logout, dan kuota 3 prompt AI. |
| **Lab Praktik & Manual Book interaktif** | 8 studi kasus nyata di `/learn`, simulator bagi uang (`Bulanan \| Bonus \| Custom %`), alat uji belanja, mini-preview Manual Book, stepper 3 langkah buram, dan pencarian cepat `/`. |
| **Navigasi mobile dock langsung** | Navigasi bawah ringkas langsung ke section (`Home`, `Keuangan`, `+`, `Rencana`, `Alat`) dan tab pill atas yang seragam di layar kecil (`360px` sampai `390px`). |
| **Simulasi PayLater & Cicilan baru** | Bahasa ramah QRIS/PayLater dan dropdown `Biaya admin / penanganan` yang bersih dengan opsi nominal manual. |
| **Navigasi, AI, & bahasa end-user** | Sub-URL `/overview/*`, jam zona waktu (`WIB`/`WITA`/`WIT`), login username atau email, pintasan keyboard global (`Ctrl+K`, `/`, `Shift+/`, panah, `Esc`), guardrail AI khusus keuangan, serta penghapusan istilah teknis dari UI pengguna. |

Riwayat lengkap rilis v1.1 dan v1.0 ada di [CHANGELOG.md](CHANGELOG.md).

---

## Fitur Utama

### Pengguna
- **Sistem 4 Amplop:** Pemasukan bulanan dibagi otomatis ke Kebutuhan, Pendidikan, Hedon, dan Tabungan sesuai jawaban wizard onboarding. Selama saldo pos masih ada, kamu bebas memakainya.
- **Sisa Aman Dipakai:** Dashboard menghitung uang yang benar-benar aman dibelanjakan setelah dikurangi tagihan rutin dan cicilan bulan ini.
- **Catat Cepat & AI Bar:** Ketik `kopi 28rb` atau `bensin 2 liter pertalite`, nominal dan kategori langsung terisi. Pertanyaan seperti `aman nggak beli router 350rb?` dijawab Gemini dengan konteks keuanganmu.
- **Scan Struk:** Foto struk dibaca Gemini Vision langsung dari memori, tanpa menyimpan file di server.
- **Jeda 48 Jam:** Belanja non-wajib di atas ambang tertentu disarankan diparkir 48 jam dulu.
- **Tagihan Rutin & Kalender Jatuh Tempo:** Langganan mingguan/bulanan/tahunan, pengingat free trial, dan tanda "bisa di-cut".
- **Utang, PayLater & Simulasi PayLater & Cicilan:** Jadwal cicilan fleksibel, analisis pelunasan, batas aman PayLater, dropdown `Biaya admin / penanganan` (termasuk input manual), dan perbandingan biaya cicilan QRIS/PayLater dibanding bayar tunai.
- **Piutang & Split Bill:** Catat teman yang berutang, tandai lunas, dan opsional potong saldo dompet.
- **Multi Dompet & Multi Mata Uang:** Tunai, bank, e-wallet, kurs manual atau sinkron, rekonsiliasi saldo, dan bunga tabungan harian.
- **Lab Praktik & Manual Book Interaktif:** 8 studi kasus keuangan nyata, simulator pembagian uang, alat uji belanja, mini-preview fitur, dan pencarian cepat lewat `/`.
- **Mode Demo Sandbox 1-Klik:** Data positif 6 bulan siap pakai langsung dari landing page dengan sesi sementara yang otomatis tereset saat keluar.
- **Hub Mobile 13 Fitur & Pintasan Keyboard Global:** Bottom bar ringkas, drawer responsif, plus pintasan `Ctrl+K`, `/`, `Shift+/`, `ArrowLeft`/`ArrowRight`, dan `Esc`.
- **Analitik:** Kurva kumulatif, arus kas, simulasi tabungan, laporan tahunan, inflasi pribadi, radar bocor halus, cost per use, dan dana darurat.
- **Cegah Input Ganda & Umpan Balik Halus:** Konfirmasi duplikat, animasi error field yang jelas, toast berprogres, dan transisi antar tab yang mulus.
- **Import & Export:** Import mutasi bank CSV dengan deteksi duplikat, export CSV aman formula injection, dan backup JSON.
- **Bilingual (ID / EN), Mode Gelap Glassmorphism, Mode Privasi Nominal, Tur Panduan,** dan jam zona waktu (`WIB`/`WITA`/`WIT`).

### Admin (Satu Orang)
- **Portal Admin Terpisah (`/admin`):** Kelola user, reset password, suspend, cabut sesi, dan hapus akun.
- **Tanpa Akses Data Keuangan:** Admin tidak pernah bisa melihat transaksi, saldo, atau anggaran user lain.
- **Kode Undangan:** Mode `open`, `invite_only`, atau `closed`, dengan link undangan sekali pakai.
- **Bagikan Gemini API Key:** Teman yang diundang bisa langsung memakai AI tanpa membuat key sendiri.
- **Log Aktivitas Admin:** Semua aksi admin tercatat di `admin_audit_logs`.

---

## Arsitektur Sistem

```mermaid
flowchart LR
    B["Browser (React + Vite)"] -->|"fetch /api + Cookie HttpOnly"| V["Vercel Serverless (api/index.ts)"]
    V --> H["Hono App (server/app.ts)"]
    H -->|"CSRF + Rate Limit + Auth"| R["Routes (server/routes/*)"]
    R -->|"@libsql/client"| T[("Turso Cloud SQLite")]
    R -->|"Opsional"| G["Gemini API (Chat + Vision)"]
    B -->|"OAuth 2.0 + PKCE"| O["Google Identity"]
    O -->|"/api/auth/google/callback"| H
```

| Lapisan | Teknologi |
|---|---|
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS v4, lucide-react |
| **Backend** | Hono 4 + TypeScript, 1 Vercel Serverless Function (`api/index.ts`), Node 24 native Argon2id |
| **Database** | Turso Cloud (libSQL) via `@libsql/client`. Lokal otomatis memakai `file:data/kasku.db` |
| **Auth** | Email & password (Argon2id) dan Login Google OAuth 2.0 + PKCE |
| **AI** | Gemini 3.5 Flash Lite (opsional), dengan mesin lokal sebagai cadangan offline |

---

## Keamanan & Privasi

| Lapisan | Implementasi | File Terkait |
|---|---|---|
| **Password** | Hash Argon2id, minimal 10 karakter dengan meter kekuatan, dummy timing agar email tidak bisa ditebak. | [server/auth.ts](server/auth.ts) |
| **Sesi** | Cookie `HttpOnly; SameSite=Lax; Secure` + HSTS di produksi, daftar sesi aktif, dan logout semua perangkat. | [server/auth.ts](server/auth.ts), [server/routes/auth.ts](server/routes/auth.ts) |
| **CSRF & CORS** | Validasi `Origin`, `Sec-Fetch-Site`, dan header `X-Requested-With: kasku` di semua request yang mengubah data. | [server/app.ts](server/app.ts) |
| **Anti Brute-Force** | Rate limiter tersimpan di tabel `rate_limits` sehingga tetap berlaku di semua instance serverless. | [server/auth.ts](server/auth.ts) |
| **Reset Paksa** | Akun hasil reset admin hanya boleh memanggil `me`, `change-password`, dan `logout` sampai password diganti. | [server/routes/auth.ts](server/routes/auth.ts) |
| **Isolasi Data** | Semua query berparameter dan difilter `user_id`. Admin tidak punya endpoint untuk membaca data keuangan. | [server/routes/](server/routes/) |
| **Upload Struk** | Validasi magic bytes (JPEG/PNG/WebP), maksimal 4,5 MB, diproses di memori tanpa ditulis ke disk. | [server/routes/ai.ts](server/routes/ai.ts) |
| **Header** | CSP `default-src 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`, `Cache-Control: no-store`. | [server/app.ts](server/app.ts) |

---

## Referensi Endpoint API

Semua endpoint di bawah `/api`. Kecuali `health`, `auth/policy`, `register`, `login`, dan OAuth, setiap endpoint butuh sesi login.

### Auth & Akun
| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/api/health` | Status layanan dan versi |
| `GET` | `/api/auth/policy` | Mode registrasi dan status Google login |
| `POST` | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | Daftar (dengan kode undangan), masuk, keluar |
| `GET` | `/api/auth/google`, `/api/auth/google/callback` | Login Google OAuth 2.0 + PKCE |
| `GET`, `PATCH` | `/api/auth/me` | Profil, mata uang utama, ambang jeda 48 jam |
| `POST` | `/api/auth/onboarding` | Simpan hasil wizard (pemasukan, 4 pos, tagihan, cicilan) |
| `POST` | `/api/auth/change-password`, `/api/auth/logout-all` | Keamanan akun |
| `GET` | `/api/auth/backup` | Backup JSON tanpa secret |
| `GET`, `POST`, `DELETE` | `/api/auth/invites` | Kelola kode undangan (admin) |

### Keuangan
| Method | Endpoint | Keterangan |
|---|---|---|
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/accounts` | Dompet, bank, e-wallet |
| `POST` | `/api/accounts/accrue-interest` | Hitung bunga harian yang tertunda (idempoten) |
| `POST` | `/api/accounts/:id/reconcile` | Rekonsiliasi saldo |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/transactions` | Transaksi, transfer, biaya admin |
| `GET` | `/api/transactions/export` | Export CSV |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/categories` | Kategori dan pos amplop |
| `GET`, `PUT`, `DELETE` | `/api/budgets` | Anggaran bulanan (+ `copy-previous`) |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/recurring` | Tagihan rutin (+ `/:id/pay`) |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/debts` | Utang & PayLater (+ `/:id/pay`, `/analyze`) |
| `GET`, `POST`, `DELETE` | `/api/receivables` | Piutang & split bill (+ `/:id/settle`) |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/cooling` | Daftar jeda 48 jam |
| `GET` | `/api/summary`, `/api/summary/insights` | Dashboard, sisa aman, insight |
| `GET`, `PUT`, `POST` | `/api/rates` | Kurs mata uang (+ `/sync`) |
| `POST` | `/api/imports/csv` | Import mutasi bank |

### AI & Admin
| Method | Endpoint | Keterangan |
|---|---|---|
| `POST`, `DELETE` | `/api/ai/config` | Simpan atau hapus Gemini API key pribadi |
| `POST` | `/api/ai/command`, `/api/ai/chat` | AI bar dan ruang chat |
| `POST` | `/api/ai/scan-receipt` | Scan struk di memori |
| `GET` | `/api/admin/overview` | Ringkasan user dan log (tanpa data keuangan) |
| `POST`, `PATCH`, `DELETE` | `/api/admin/users/:id/...` | Reset password, status, cabut sesi, hapus |
| `PATCH` | `/api/admin/gemini-sharing` | Bagikan Gemini key admin |

---

## Skema Database

Migrasi berjalan otomatis dan idempoten saat cold start ([server/db.ts](server/db.ts)), dengan 10 indeks kueri.

| Tabel | Fungsi Utama |
|---|---|
| `users`, `sessions` | Akun, hash Argon2id, preferensi, status onboarding, dan sesi login |
| `accounts` | Dompet, saldo, mata uang, dan pengaturan bunga harian |
| `categories` | Kategori beserta pos amplop (`needs`, `education`, `wants`, `savings`) |
| `transactions` | Pemasukan, pengeluaran, transfer, bunga, biaya admin, pembayaran utang |
| `monthly_budgets` | Anggaran per kategori per bulan |
| `recurring_rules` | Tagihan rutin, frekuensi, jatuh tempo, dan free trial |
| `debts`, `debt_installments` | Utang/PayLater dan jadwal cicilan per bulan |
| `receivables` | Piutang dan split bill |
| `cooling_items` | Barang yang sedang dijeda 48 jam |
| `exchange_rates`, `user_exchange_rates` | Kurs global dan kurs pribadi |
| `user_ai_settings`, `app_settings` | Gemini key per user dan pengaturan server |
| `invite_codes`, `admin_audit_logs` | Undangan dan log aktivitas admin |
| `rate_limits` | Pembatas percobaan login terdistribusi |

---

## Quick Start Lokal

### Prasyarat
- **Node.js 24.x**
- `npm`

### Langkah Menjalankan

**Windows (PowerShell):**
```powershell
git clone https://github.com/adimurdana-lang/kasku.git
Set-Location kasku
npm install
npm --prefix frontend install
Copy-Item .env.example .env
.\start-kasku.ps1
```

**macOS / Linux:**
```bash
git clone https://github.com/adimurdana-lang/kasku.git
cd kasku
npm install
npm --prefix frontend install
cp .env.example .env
npm run dev:server & npm run dev:frontend
```

Aplikasi akan aktif di:
- **Aplikasi:** `http://localhost:5173/`
- **Portal Admin:** `http://localhost:5173/admin`
- **API:** `http://localhost:3001/api/health`

> **Tips uji di HP (Wi-Fi yang sama):** jalankan `.\start-lan.ps1`, lalu buka alamat IP yang ditampilkan dari browser HP.

---

## Pengujian

```powershell
npm test            # Vitest: keamanan, auth, OAuth, isolasi data, fitur keuangan, AI
npm run typecheck   # tsc server + tsc frontend + vite build
```

---

## Deploy ke Produksi

Salin [`.env.example`](.env.example) sebagai acuan environment variable:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `TURSO_DATABASE_URL` | **Ya** | URL database Turso (`libsql://...turso.io`) |
| `TURSO_AUTH_TOKEN` | **Ya** | Token akses Turso |
| `APP_URL` | **Ya** | Domain utama, mis. `https://sakawi.me` |
| `ALLOWED_ORIGINS` | **Ya** | Origin yang diizinkan, mis. `https://sakawi.me` |
| `COOKIE_SECURE` | **Ya** | `true` di produksi |
| `ADMIN_EMAIL` | Disarankan | Email Google yang otomatis jadi admin pertama |
| `KASKU_REGISTRATION_MODE` | Disarankan | `open`, `invite_only`, atau `closed` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Untuk Google login | Dari Google Cloud Console |
| `OAUTH_STATE_SECRET` | Untuk Google login | String acak minimal 32 karakter |
| `GEMINI_API_KEY` | Opsional | Key Gemini dari Google AI Studio |

### 1. Database Turso
1. Buka [app.turso.tech](https://app.turso.tech), buat database `kasku` di region terdekat (mis. Singapore).
2. Salin **Database URL** dan buat **Auth Token**.
3. Tabel dibuat otomatis saat cold start, atau jalankan manual dengan `npm run db:init`.

### 2. Login Google
1. Di [Google Cloud Console](https://console.cloud.google.com), buat OAuth client ID tipe **Web application**.
2. **Authorized JavaScript origins:** `https://sakawi.me` dan `http://localhost:5173`.
3. **Authorized redirect URIs:** `https://sakawi.me/api/auth/google/callback` dan `http://localhost:5173/api/auth/google/callback`.
4. Selama consent screen masih mode **Testing**, tambahkan email teman di **Test users**.

### 3. Vercel
1. Import repo ini di [vercel.com](https://vercel.com) (`vercel.json` otomatis terbaca).
2. Isi environment variable di atas, lalu **Deploy**.
3. Di **Settings > Domains**, tambahkan domain dan pasang record DNS `A` / `CNAME` yang diberikan Vercel. HTTPS aktif otomatis.

Setiap `git push` ke branch `main` akan memicu deploy ulang otomatis.

---

## Setup Admin & Undang Teman

1. Pastikan `ADMIN_EMAIL` sudah terpasang di Vercel.
2. Buka `https://sakawi.me/admin`, klik **Masuk Admin dengan Google** memakai email tersebut. Akun admin dibuat otomatis dan langsung masuk wizard setup.
3. Di **Portal Admin**, pastikan mode registrasi **Undangan Saja**.
4. Buat kode undangan (batas pakai `1`, berlaku `7` hari), klik **Salin Link**, lalu kirim ke teman.
5. Teman bisa daftar dengan email & password atau Google. Pemakaian kode tercatat di Log Aktivitas Admin.
6. Aktifkan **Bagikan Gemini API Key Admin** agar teman bisa langsung memakai AI.

---

## Struktur Direktori

```text
kasku/
├── api/
│   └── index.ts                   # Entry point Vercel Serverless (Hono)
├── server/
│   ├── app.ts                     # Middleware keamanan, CORS, CSRF, & daftar rute
│   ├── auth.ts                    # Argon2id, sesi, cookie, & rate limit
│   ├── db.ts                      # Klien libSQL, migrasi skema, & seed kategori
│   ├── money.ts                   # Helper nominal minor unit & mata uang
│   ├── dev.ts                     # Server lokal (port 3001)
│   ├── routes/                    # accounts, transactions, debts, receivables, recurring, ai, admin, ...
│   ├── scripts/
│   │   ├── init-db.ts             # Inisialisasi skema manual
│   │   └── seed-demo.ts           # Seeding idempoten akun demo 6 bulan
│   └── tests/api.test.ts          # Suite Vitest
├── frontend/
│   ├── public/                    # Logo & skrip tema awal
│   └── src/
│       ├── App.tsx                # Router & state aplikasi
│       ├── components/            # AppShell, TransactionSheet, OnboardingWizard, GuidedTour, ...
│       ├── components/landing/    # HeroVault3D (kartu vault 3D landing page)
│       ├── components/ui/         # GlidingTabs, AnimatedMoney, WalletStack3D, DatePicker, CustomSelect, MoneyInput, ...
│       ├── pages/                 # Landing, Dashboard, Transaksi, Utang, Tagihan, Lab Praktik (LearnPage), Laporan, Admin, Manual, ...
│       └── lib/                   # api, format, preferensi, toast, shortcuts, useSlideDirection, learnCurriculum, fuelBali, duplicateCheck
├── .env.example                   # Contoh environment variable
├── vercel.json                    # Konfigurasi build & rewrite Vercel
├── start-kasku.ps1                # Jalankan lokal (Windows)
├── start-lan.ps1                  # Jalankan mode Wi-Fi/LAN untuk tes di HP
└── CHANGELOG.md                   # Riwayat versi
```
