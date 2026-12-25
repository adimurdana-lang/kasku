# Changelog

Semua perubahan penting KasKu dicatat di file ini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/) dan penomoran versi mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## [3.0.0] - 2026-12-25

### Ditambahkan
- **Desain iOS Glassmorphism selektif (Light & Dark Mode).** Tampilan kaca translusen yang seragam dengan border tipis `1px` specular, header/overlay frosted (`backdrop-filter`), dan latar belakang ambient yang nyaman dibaca di Mode Terang maupun Mode Gelap.
- **Sistem gerak halus di seluruh aplikasi.** Komponen `GlidingTabs` dengan pill yang meluncur mulus, transisi geser berarah antar tab (`useSlideDirection`), animasi angka berubah (`AnimatedMoney`), toast dengan bilah progres hitung mundur (pause saat hover), serta animasi masuk pesan error field dan getar mikro input tidak valid.
- **Landing Page v3.** Tampilan hero baru dengan 4 kartu vault 3D interaktif (`HeroVault3D`), grafik arus kas asli aplikasi (`CashflowChart`), simulasi cek beli Asisten AI, pratinjau kartu dompet, status pendaftaran sesuai kebijakan server, serta kartu `Total Saldo` dan `Cicilan PayLater` yang mengorbit melingkar secara kontinu lengkap dengan tombol Jeda/Putar.
- **Mode Demo Sandbox 1-klik dari landing page.** Akun demo langsung menyiapkan data positif 6 bulan yang terrekonsiliasi secara cepat (batch seeding), sesi terisolasi otomatis tereset saat logout, kuota 3 prompt AI, dan profil/password terkunci read-only.
- **Lab Praktik (`/learn`) & Manual Book (`/manual`) interaktif.** 8 studi kasus keuangan nyata, simulator pembagian uang (`Bulanan | Bonus | Custom %`), alat uji belanja, pelacak kebiasaan, mini-preview langsung, stepper `Alur 3 Langkah` buram di Mode Terang & Gelap, serta pencarian cepat lewat tombol `/`.
- **Hub navigasi mobile 13 fitur.** Bottom bar ringkas, drawer responsif, dan bottom sheet ramah jempol di layar `360px` sampai `390px`.
- **Routing sub-halaman, jam zona waktu, & pintasan keyboard global.** Sub-URL `/overview/ringkasan`, `/overview/pos`, `/overview/analitik`, `/overview/fokus`, jam live (`WIB`/`WITA`/`WIT`) sesuai pengaturan wilayah, login pakai username atau email, serta pintasan `Ctrl+K`, `/`, `Shift+/`, `ArrowLeft`/`ArrowRight`, dan `Esc`.
- **Guardrail Asisten AI khusus keuangan.** Pertanyaan di luar topik keuangan ditolak dengan sopan, input langsung dikosongkan setelah dikirim, dan mendukung kamera HP untuk scan struk.

### Diubah
- **Desain ulang `Simulasi PayLater & Cicilan`.** Bahasa lebih ramah QRIS/PayLater (menghapus istilah `"gesek"`), dan pilihan preset biaya admin diganti dropdown rapi `Biaya admin / penanganan` dengan opsi `Nominal lain (isi manual)...`.
- **Pembersihan bahasa end-user.** Menghapus istilah teknis/backend internal dari halaman pengguna (Pengaturan, Login, Register, Landing Page, Manual Book, dan AppShell) agar mudah dipahami semua orang.
- Versi aplikasi (`package.json`, `frontend/package.json`, `/api/health`) naik ke `3.0.0`.

### Diperbaiki
- Stabilitas tinggi & fokus input di halaman `/cooling` (tidak lagi melompat atau memicu pita artefak saat mengetik dan scroll).
- Pill `GlidingTabs` yang sempat meloncat instan akibat `ResizeObserver` terpicu ulang saat ganti tab.
- Karakter `/` nyasar pada `#manual-search` dan garis konektor yang sempat tembus di belakang lingkaran centang `Alur 3 Langkah`.
- Animasi orbit kartu `Total Saldo` dan `Cicilan PayLater` pada CTA landing page yang sebelumnya saling meniadakan karena rotasi berlawanan pada pusat yang sama.
- `AnimatedMoney` yang sebelumnya melewati animasi pada perangkat terdeteksi `data-perf="low"`.

## [2.1.0] - 2026-12-21

### Ditambahkan
- **Bunga tabungan harian otomatis.** Dompet bank bisa diberi bunga tahunan (mis. `3.5% p.a.`) yang dihitung per hari dan dicatat otomatis sebagai pemasukan `Bunga Bank`. Pajak bunga mengikuti aturan bank Indonesia: 0% jika saldo `<= Rp7.500.000`, 20% jika di atasnya (bisa diatur bebas pajak atau selalu 20%). Endpoint baru `POST /api/accounts/accrue-interest`, idempoten lewat `import_hash` sehingga tidak pernah tercatat dobel.
- **Jadwal cicilan PayLater per bulan.** Tabel baru `debt_installments`. Nominal tiap bulan boleh berbeda (preset 1/3/6/12 bulan atau custom, plus tombol `Samakan semua bulan`). Pertanyaan cicilan muncul di halaman Utang yang masih kosong dan di langkah ke-4 wizard onboarding.
- **Peringatan saldo tidak cukup bayar utang.** Banner di Dashboard dan halaman Utang muncul jika total saldo dompet tidak menutup cicilan yang jatuh tempo bulan ini. Cicilan juga dikurangkan dari angka "Sisa aman dipakai".
- **Biaya admin transfer.** Field `admin_fee_minor` di form transfer otomatis membuat pengeluaran pendamping di kategori `Biaya Admin` (ikut terbaca radar bocor halus).
- **Potong saldo saat mencatat piutang.** Opsi `Potong saldo dompet` di panel Piutang mencatat uang yang kamu pinjamkan sebagai pengeluaran `Piutang Teman` tanpa memakan jatah 4 pos.
- **Kategori `Kerja & AI`.** Untuk langganan seperti Antigravity, ChatGPT, Claude, Gemini, Cursor, GitHub, Vercel, VPS, dan domain. Akun lama cukup klik tombol `+ Buat kategori "Kerja & AI"`.
- **Isi bensin per liter harga Bali.** Kalkulator Pertalite, Pertamax, Pertamax Turbo, Dexlite, Pertamina Dex, dan Biosolar (harga bisa diedit). Tagihan rutin bensin bisa dicatat berkali-kali dalam sebulan tanpa langsung dianggap lunas, lengkap dengan progress bar pemakaian.
- **Edit tagihan rutin lengkap.** Dompet, kategori, frekuensi (mingguan/bulanan/tahunan), tanggal jatuh tempo, akhir free trial, status wajib, dan status aktif kini bisa diubah.

### Diperbaiki
- Login Google gagal (`oauth_error=failed`) karena endpoint userinfo salah. Sekarang memakai `https://openidconnect.googleapis.com/v1/userinfo`.
- Error `duplicate column name` saat dua request cold start Vercel menjalankan migrasi bersamaan.
- Tagihan `Kuota & WiFi` dan `Langganan Digital` hasil onboarding masuk ke `Makan & Minum`. Pemetaan kategori sekarang berdasarkan nama.
- Kalender, dropdown, pemilih bulan, dan pemilih warna terpotong di dalam modal. Semua dipindah ke Top Layer (`popover="manual"`).
- Asisten AI salah mengartikan `langganan antigravity 300rb` sebagai navigasi. Perintah dengan nominal kini selalu dicatat sebagai transaksi.

### Diubah
- Versi aplikasi, health check, dan roadmap di Pengaturan naik ke `2.1.0`.

## [2.0.0] - 2026-12-21

### Ditambahkan
- Deploy gratis 24/7 di Vercel + Turso Cloud (`sakawi.me`).
- Login Google OAuth 2.0 + PKCE, mode pendaftaran undangan, bootstrap admin lewat `ADMIN_EMAIL`.
- Scan struk Gemini Vision langsung dari memori tanpa menyimpan foto.
- Laporan tahunan, inflasi pribadi, radar bocor halus, kalkulator cost per use, dana darurat, dan portal admin yang tidak bisa melihat data keuangan user.
