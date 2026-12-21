# KasKu v2.0

Aplikasi pencatatan keuangan pribadi multi-user dan multi-mata uang berbasis perilaku (sistem 4 amplop, jeda 48 jam, tagihan rutin, utang/PayLater, split bill/piutang, radar bocor halus, inflasi pribadi, edukasi, dan asisten Gemini AI opsional).

Versi **2.0** dirancang berjalan **gratis 24/7 di Vercel** dengan database cloud **Turso (libSQL / SQLite)**, **Login Google (OAuth 2.0 + PKCE)**, mode pendaftaran undangan privat, dan scan struk Vision AI langsung di memori tanpa menyimpan file foto di server.

## Arsitektur

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4 (disajikan langsung oleh Vercel CDN).
- **Backend API:** Hono + TypeScript (`api/index.ts`, dihitung 1 Serverless Function di Vercel) + Node 24 native Argon2id.
- **Database:** **Turso Cloud SQLite** via `@libsql/client` (lokal otomatis memakai `file:data/kasku.db`).
- **Auth:** Email/Password (Argon2id + kekuatan password 10+ karakter) **dan Login Google OAuth 2.0 + PKCE**.

## Keamanan Utama

- Hash password **Argon2id** (kompatibel lintas versi dengan hash database lama) + dummy timing equalization agar email nonaktif/tidak terdaftar tidak bisa ditebak.
- Cookie sesi `HttpOnly; SameSite=Lax; Secure` (saat produksi/HTTPS) + `Strict-Transport-Security`.
- Guard **CSRF** (`Origin`, `Sec-Fetch-Site`, `X-Requested-With: kasku`).
- **Rate limiter terdistribusi** di tabel SQLite/Turso `rate_limits` sehingga proteksi brute-force tetap berlaku di semua instance serverless Vercel.
- Penegakan **`must_change_password` di server**: akun hasil reset admin hanya boleh memanggil `GET /api/auth/me`, `POST /api/auth/change-password`, dan `POST /api/auth/logout`.
- **Single Admin Privacy-Safe**: admin mengelola user, kode undangan, status berbagi Gemini key, dan log aktivitas tanpa pernah mengakses data transaksi keuangan user lain.
- **Log tersinkron penuh**: `admin_audit_logs` mencatat `admin_google_bootstrap`, `set_registration_mode`, `create_invite`, `revoke_invite`, `invite_used` (termasuk pendaftaran via Google + undangan), `reset_password`, `suspend_user`, `activate_user`, `revoke_sessions`, `delete_user`, dan `toggle_gemini_sharing`.
- **Scan struk hemat storage**: gambar dicek magic bytes (JPEG/PNG/WebP, maks 4,5 MB) dan dikirim ke Gemini Vision langsung dari memori tanpa menulis file ke disk.

## Menjalankan Lokal & LAN (Windows)

```powershell
# Install dependensi pertama kali
npm install
npm --prefix frontend install

# Jalankan localhost (API :3001 + UI :5173)
.\start-kasku.ps1

# Atau jalankan mode Wi-Fi/LAN untuk tes dari HP
.\start-lan.ps1
```

## Pengujian & Typecheck

```powershell
npm test
npm run typecheck
```

## Panduan Online Gratis 24/7 ke `sakawi.me` (Vercel + Turso + Google)

### 1. Push ke GitHub (Privat)
File `.gitignore` sudah mengecualikan `data/`, `*.db*`, `.env`, `node_modules/`, dan `frontend/dist/` sehingga database lokal dan API key **tidak akan ter-upload**.

```powershell
git add .
git commit -m "KasKu v2.0 Vercel + Turso + Google OAuth"
git branch -M main
git remote add origin https://github.com/USERNAME/kasku.git
git push -u origin main
```

### 2. Buat Database Gratis di Turso
1. Buka https://app.turso.tech dan login (bisa pakai GitHub).
2. Buat database baru bernama `kasku` (pilih region terdekat, misalnya `sin` / Singapore).
3. Salin **Database URL** (`libsql://kasku-...turso.io`) dan buat **Auth Token**.
4. Inisialisasi tabel pertama kali (opsional, juga otomatis berjalan saat cold start):
   ```powershell
   $env:TURSO_DATABASE_URL="libsql://..."
   $env:TURSO_AUTH_TOKEN="..."
   npm run db:init
   ```

### 3. Aktifkan Login Google (Google Cloud Console)
1. Buka https://console.cloud.google.com > buat project `KasKu`.
2. Buka **Google Auth Platform / OAuth consent screen** > pilih External, isi nama `KasKu` dan emailmu (saat mode Testing, tambahkan email teman di **Test users**, atau klik Publish App agar semua email Gmail bisa login lewat link undangan).
3. Buka **Credentials > Create Credentials > OAuth client ID > Web application**.
4. Tambahkan **Authorized JavaScript origins**:
   - `https://sakawi.me`
   - `http://localhost:5173` (untuk tes lokal)
5. Tambahkan **Authorized redirect URIs**:
   - `https://sakawi.me/api/auth/google/callback`
   - `http://localhost:5173/api/auth/google/callback` (untuk tes lokal)
6. Salin **Client ID** dan **Client Secret**.

### 4. Deploy ke Vercel & Hubungkan `sakawi.me`
1. Buka https://vercel.com > **Add New Project** > import repo GitHub `kasku` (`vercel.json` otomatis terdeteksi).
2. Tambahkan **Environment Variables** di Vercel (Production):
   - `TURSO_DATABASE_URL` = URL Turso
   - `TURSO_AUTH_TOKEN` = Token Turso
   - `APP_URL` = `https://sakawi.me`
   - `ALLOWED_ORIGINS` = `https://sakawi.me`
   - `COOKIE_SECURE` = `true`
   - `KASKU_REGISTRATION_MODE` = `invite_only`
   - `ADMIN_EMAIL` = email Google admin utamamu (misal `emailgooglemu@gmail.com`) agar hanya email ini yang bisa menjadi Admin pertama di database kosong tanpa perlu kode undangan sementara
   - `GOOGLE_CLIENT_ID` = Client ID Google
   - `GOOGLE_CLIENT_SECRET` = Client Secret Google
   - `OAUTH_STATE_SECRET` = string acak panjang minimal 32 karakter
   - `GEMINI_API_KEY` = (opsional) API key Gemini dari Google AI Studio
3. Klik **Deploy**.
4. Di Vercel > **Settings > Domains**, tambahkan `sakawi.me` lalu pasang DNS record `A` / `CNAME` yang ditampilkan Vercel di panel domain `sakawi.me`. HTTPS otomatis aktif.

## Cara Setup Admin Pertama (Database Baru & Kosong) & Mendaftarkan Teman

Database Turso Cloud di `sakawi.me` mulai **100% baru dan kosong** (tanpa data demo lokal).

1. Pastikan `ADMIN_EMAIL=emailgooglemu@gmail.com` sudah dipasang di Vercel Environment Variables bersama kredensial Google OAuth.
2. Buka `https://sakawi.me/admin` lalu klik **Masuk Admin dengan Google** menggunakan email Google admin tersebut.
   - Tidak perlu mematikan `invite_only` atau membuat `KASKU_INVITE_CODE` sementara.
   - Akun admin otomatis dibuat (terhubung ke Google) dan langsung masuk ke wizard setup awal untuk mengisi data keuangan barumu sendiri.
   - Akun lain tidak bisa mengambil alih role admin meski mendaftar lebih dulu.
3. Setelah selesai setup, buka **Admin > Portal Admin Server**.
4. Pastikan **Mode Registrasi** = **Undangan Saja (`invite_only`)**.
5. Di **Kode Undangan**, isi nama teman, batas pakai `1`, masa berlaku `7` hari, lalu klik **Buat Kode**.
6. Klik **Salin Link** dan kirim `https://sakawi.me/register?invite=KASKU-XXXX-XXXX` ke temanmu.
7. Temanmu bisa daftar memakai **Email & Password** maupun tombol **Daftar dengan Google** (kode undangan otomatis tervalidasi dan tercatat di **Log Aktivitas Admin**).
8. Aktifkan toggle **Bagikan Gemini API Key Admin** agar temanmu langsung bisa memakai AI & scan struk tanpa membuat API key sendiri.
