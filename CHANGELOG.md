# Changelog

Semua perubahan penting KasKu dicatat di file ini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/) dan penomoran versi mengikuti [Semantic Versioning](https://semver.org/lang/id/).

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
