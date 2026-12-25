# Changelog

Semua perubahan penting KasKu dicatat di file ini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/) dan penomoran versi mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## [1.2.1] - 2026-12-25

### Dioptimalkan
- **Agregasi bootstrap API (`GET /api/bootstrap?month=YYYY-MM`).** Menggabungkan 9 pemanggilan data awal dashboard menjadi 1 request server dengan cache autentikasi `WeakMap` per-request khusus `GET`, sehingga query sesi turun dari 11 menjadi 1.
- **Pemecahan bundle frontend (`React.lazy` + Vite `manualChunks`).** Seluruh 18 halaman serta modal/widget berat dimuat sesuai kebutuhan (lazy load), memangkas bundle entry utama dari `1.135 KB` (`302 KB` gzip) menjadi `108,94 kB` (`31,73 kB` gzip) tanpa peringatan ukuran chunk.
- **Lazy-fetch data sekunder.** `/api/rates` hanya dimuat saat membuka `/accounts`, dan `/api/summary/insights` hanya dimuat saat membuka `/budgets`.

### Diperbaiki
- **Ukuran ikon tab mobile `Keamanan` tidak seragam.** Menambahkan `flex-shrink: 0` pada ikon di dalam `GlidingTabs` dan mengubah `fullWidthMobile` dari `flex-1` menjadi `flex-auto` agar ikon `ShieldCheck` pada tab `Keamanan` tetap `15×15px` sama seperti tab `Profil`, `Data`, dan `Versi` di layar `360px` sampai `390px`.
- **Bottom bar mobile statis di Chrome HP.** Mengunci container `AppShell` menjadi `h-dvh overflow-hidden` dengan `<main>` sebagai satu-satunya scroll container sehingga top bar dan bottom dock tetap diam statis (nol pergeseran) saat scroll atas atau bawah.
- **Konsistensi versi SemVer.** Merapikan penomoran versi jujur di seluruh repo menjadi `1.2.1` (`1.0.0 -> 1.1.0 -> 1.2.0 -> 1.2.1`).

## [1.2.0] - 2026-12-25

### Ditambahkan
- **Desain Glassmorphism (Light & Dark Mode).** Tampilan kaca translusen selektif dengan border tipis `1px` specular, header/overlay frosted (`backdrop-filter`), serta Dark Mode Obsidian Emerald-Cyan.
- **Sistem gerak halus di seluruh aplikasi.** Komponen `GlidingTabs` dengan pill yang meluncur mulus, transisi geser berarah antar tab (`useSlideDirection`), animasi angka berubah (`AnimatedMoney`), toast dengan bilah progres hitung mundur, serta animasi pesan error field dan getar mikro input tidak valid.
- **Landing Page modern.** Hero 4 kartu vault 3D interaktif (`HeroVault3D`), grafik arus kas asli aplikasi (`CashflowChart`), simulasi cek beli Asisten AI, pratinjau kartu dompet, status pendaftaran sesuai kebijakan server, serta kartu `Total Saldo` dan `Cicilan PayLater` yang mengorbit melingkar lengkap dengan tombol Jeda/Putar.
- **Mode Demo Sandbox 1-klik dari landing page.** Data positif 6 bulan yang terrekonsiliasi secara cepat (batch seeding), sesi terisolasi otomatis tereset saat logout, kuota 3 prompt AI, dan profil/password terkunci read-only.
- **Lab Praktik (`/learn`) & Manual Book (`/manual`) interaktif.** 8 studi kasus keuangan nyata, simulator pembagian uang (`Bulanan | Bonus | Custom %`), alat uji belanja, pelacak kebiasaan, mini-preview langsung, stepper `Alur 3 Langkah` buram di Mode Terang & Gelap, serta pencarian cepat lewat tombol `/`.
- **Navigasi mobile dock langsung.** Bottom bar ringkas untuk pindah langsung ke section (`Home`, `Keuangan`, `+`, `Rencana`, `Alat`) dengan tab pill seragam di atas layar `360px` sampai `390px`.
- **Routing sub-halaman, jam zona waktu, & pintasan keyboard global.** Sub-URL `/overview/ringkasan`, `/overview/pos`, `/overview/analitik`, `/overview/fokus`, jam live (`WIB`/`WITA`/`WIT`) sesuai pengaturan wilayah, login pakai username atau email, serta pintasan `Ctrl+K`, `/`, `Shift+/`, `ArrowLeft`/`ArrowRight`, dan `Esc`.
- **Guardrail Asisten AI khusus keuangan.** Pertanyaan di luar topik keuangan ditolak dengan sopan, input langsung dikosongkan setelah dikirim, dan mendukung kamera HP untuk scan struk.

### Diubah
- **Desain ulang `Simulasi PayLater & Cicilan`.** Bahasa lebih ramah QRIS/PayLater (menghapus istilah `"gesek"`), dan pilihan preset biaya admin diganti dropdown rapi `Biaya admin / penanganan` dengan opsi `Nominal lain (isi manual)...`.
- **Pembersihan bahasa end-user.** Menghapus istilah teknis/backend internal dari halaman pengguna (Pengaturan, Login, Register, Landing Page, Manual Book, dan AppShell).

### Diperbaiki
- Stabilitas tinggi & fokus input di halaman `/cooling`.
- Pill `GlidingTabs` yang sempat meloncat instan akibat `ResizeObserver` terpicu ulang saat ganti tab.
- Karakter `/` nyasar pada `#manual-search` dan garis konektor yang sempat tembus di belakang lingkaran centang `Alur 3 Langkah`.
- Animasi orbit kartu `Total Saldo` dan `Cicilan PayLater` pada CTA landing page.
- `AnimatedMoney` yang sebelumnya melewati animasi pada perangkat terdeteksi `data-perf="low"`.

## [1.1.0] - 2026-12-21

### Ditambahkan
- **Bunga tabungan harian otomatis.** Dompet bank bisa diberi bunga tahunan (mis. `3.5% p.a.`) yang dihitung per hari dan dicatat otomatis sebagai pemasukan `Bunga Bank`. Pajak bunga mengikuti aturan bank Indonesia: 0% jika saldo `<= Rp7.500.000`, 20% jika di atasnya (bisa diatur bebas pajak atau selalu 20%). Endpoint baru `POST /api/accounts/accrue-interest`, idempoten lewat `import_hash` sehingga tidak pernah tercatat dobel.
- **Jadwal cicilan PayLater per bulan.** Tabel baru `debt_installments`. Nominal tiap bulan boleh berbeda (preset 1/3/6/12 bulan atau custom, plus tombol `Samakan semua bulan`).
- **Peringatan saldo tidak cukup bayar utang.** Banner di Dashboard dan halaman Utang muncul jika total saldo dompet tidak menutup cicilan yang jatuh tempo bulan ini. Cicilan juga dikurangkan dari angka "Sisa aman dipakai".
- **Biaya admin transfer.** Field `admin_fee_minor` di form transfer otomatis membuat pengeluaran pendamping di kategori `Biaya Admin` (ikut terbaca radar bocor halus).
- **Potong saldo saat mencatat piutang.** Opsi `Potong saldo dompet` di panel Piutang mencatat uang yang kamu pinjamkan sebagai pengeluaran `Piutang Teman` tanpa memakan jatah 4 pos.
- **Kategori `Kerja & AI`.** Untuk langganan seperti Antigravity, ChatGPT, Claude, Gemini, Cursor, GitHub, Vercel, VPS, dan domain.
- **Isi bensin per liter harga Bali.** Kalkulator Pertalite, Pertamax, Pertamax Turbo, Dexlite, Pertamina Dex, dan Biosolar (harga bisa diedit). Tagihan rutin bensin bisa dicatat berkali-kali dalam sebulan tanpa langsung dianggap lunas.
- **Edit tagihan rutin lengkap.** Dompet, kategori, frekuensi (mingguan/bulanan/tahunan), tanggal jatuh tempo, akhir free trial, status wajib, dan status aktif kini bisa diubah.

### Diperbaiki
- Login Google gagal (`oauth_error=failed`) karena endpoint userinfo salah. Sekarang memakai `https://openidconnect.googleapis.com/v1/userinfo`.
- Error `duplicate column name` saat dua request cold start Vercel menjalankan migrasi bersamaan.
- Tagihan `Kuota & WiFi` dan `Langganan Digital` hasil onboarding masuk ke `Makan & Minum`. Pemetaan kategori sekarang berdasarkan nama.
- Kalender, dropdown, pemilih bulan, dan pemilih warna terpotong di dalam modal. Semua dipindah ke Top Layer (`popover="manual"`).
- Asisten AI salah mengartikan `langganan antigravity 300rb` sebagai navigasi. Perintah dengan nominal kini selalu dicatat sebagai transaksi.

## [1.0.0] - 2026-12-21

### Ditambahkan
- Deploy gratis 24/7 di Vercel + Turso Cloud (`sakawi.me`).
- Login Google OAuth 2.0 + PKCE, mode pendaftaran undangan, bootstrap admin lewat `ADMIN_EMAIL`.
- Scan struk Gemini Vision langsung dari memori tanpa menyimpan foto.
- Laporan tahunan, inflasi pribadi, radar bocor halus, kalkulator cost per use, dana darurat, dan portal admin yang tidak bisa melihat data keuangan user.
