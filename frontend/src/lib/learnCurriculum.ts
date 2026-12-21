export interface ActionRule {
  id: string
  labelId: string
  labelEn: string
  textId: string
  textEn: string
}

export const PRACTICAL_RULES: ActionRule[] = [
  { id: 'r1', labelId: 'Bagi di 10 Menit Pertama', labelEn: 'Split Within 10 Min', textId: 'Begitu uang masuk, langsung bagi ke 4 pos dan pisahkan Darurat Cair dari Target Kunci.', textEn: 'When money lands, split into 4 buckets right away and keep emergency cash separate.' },
  { id: 'r2', labelId: 'Nggak Perlu Catat Semua Receh', labelEn: 'Skip Tiny Receipt Fatigue', textId: 'Selama jajan keluar dari dompet pos yang benar, cukup cek sisa saldonya pas akhir pekan.', textEn: 'If small treats come from the right wallet, just check the balance on weekends.' },
  { id: 'r3', labelId: 'Dompet QRIS Terpisah', labelEn: 'Separate Snack E-Wallet', textId: 'Isi saldo e-wallet jajan seminggu sekali aja. Habis = tunggu Senin, jangan tarik rekening utama.', textEn: 'Top up a fun e-wallet once a week. When empty, wait until Monday.' },
  { id: 'r4', labelId: 'Kali 16 Dulu Sebelum Jajan', labelEn: 'Multiply Small Drips', textId: 'Sebelum beli minuman atau jajan kecil, bayangin totalnya kalau kejadian 4 kali seminggu sebulan.', textEn: 'Before small treats, picture the monthly total at 4 times a week.' },
  { id: 'r5', labelId: 'Jujur Soal Upgrade Alat', labelEn: 'Honest Gear Upgrades', textId: 'Kalau barang lama masih normal, catat upgrade ke pos Hedon biar anggaran Belajar tetap bersih.', textEn: 'If old gear still works fine, put upgrades in Fun honestly.' },
  { id: 'r6', labelId: 'Batas Waktu Bandingin Harga', labelEn: 'Cap Comparison Time', textId: 'Buat barang di bawah Rp 300rb, bandingin maksimal 3 pilihan dan putuskan dalam 20-45 menit.', textEn: 'Under Rp 300k, compare max 3 options and decide within 20-45 minutes.' },
  { id: 'r7', labelId: 'Stop Tambal Barang Lama', labelEn: 'No Endless Add-Ons', textId: 'Kalau biaya aksesori tambahan sudah lewat 35% harga awal barang, stop dan evaluasi ulang.', textEn: 'If add-ons exceed 35% of original price, pause before spending more.' },
  { id: 'r8', labelId: 'Check-In 2 Menit Minggu', labelEn: 'Sunday 2-Min Check', textId: 'Justru pas dompet tipis tetap buka saldo 2 menit di Minggu malam tanpa nyalahin diri sendiri.', textEn: 'Even after a spendy week, open balances calmly for 2 minutes on Sunday.' },
  { id: 'r9', labelId: 'Kunci Bonus Sebelum Cair', labelEn: 'Pre-Commit Bonuses', textId: 'Tiap ada honor proyek atau bonus, langsung pakai 50% Tabung / 30% Belajar / 20% Hedon.', textEn: 'Split project bonuses 50% Savings / 30% Growth / 20% Fun before spending.' },
  { id: 'r10', labelId: 'Parkir 48 Jam', labelEn: '48-Hour Cooling Rule', textId: 'Barang non-wajib di atas batas tunggu wajib menginap 2 hari di daftar tunggu sebelum checkout.', textEn: 'Non-essential wants past your threshold wait 48 hours before checkout.' },
]
