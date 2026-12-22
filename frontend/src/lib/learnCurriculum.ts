export interface ActionRule {
  id: string
  labelId: string
  labelEn: string
  textId: string
  textEn: string
}

export interface DrillBar {
  labelId: string
  labelEn: string
  valueIdr: number
  tone: 'good' | 'bad' | 'neutral'
}

export interface DrillOption {
  id: string
  labelId: string
  labelEn: string
  isOptimal: boolean
  verdictTitleId: string
  verdictTitleEn: string
  feedbackId: string
  feedbackEn: string
  deltaLabelId: string
  deltaLabelEn: string
  bars: DrillBar[]
  actionKind?: 'park' | 'split' | 'budgets' | 'debts'
  actionAmountIdr?: number
  actionItemName?: string
}

export interface ScenarioDrill {
  id: string
  tagId: string
  tagEn: string
  durationId: string
  durationEn: string
  titleId: string
  titleEn: string
  situationId: string
  situationEn: string
  amountIdr: number
  options: DrillOption[]
}

export const PRACTICAL_RULES: ActionRule[] = [
  { id: 'r1', labelId: 'Bagi di 10 Menit Pertama', labelEn: 'Split Within 10 Min', textId: 'Begitu uang masuk, langsung bagi ke pos anggaran dan pisahkan Darurat Cair dari Target Kunci.', textEn: 'When money lands, split into your budget envelopes right away and keep emergency cash separate.' },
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

export const SCENARIO_DRILLS: ScenarioDrill[] = [
  {
    id: 'paylater-trap',
    tagId: 'PayLater',
    tagEn: 'PayLater',
    durationId: '1 mnt',
    durationEn: '1 min',
    titleId: 'Promo Cicilan 0% Tapi Ada Biaya Layanan',
    titleEn: '0% PayLater Promo With Hidden Fees',
    situationId: 'Kamu mau beli periferal Rp 450.000. Aplikasi menawarkan cicilan 3 bulan bunga 0%, tapi ada biaya layanan Rp 15.000 dan admin Rp 4.500 tiap bulan.',
    situationEn: 'You want a Rp 450,000 gadget. PayLater advertises 0% for 3 months, plus a Rp 15,000 handling fee and Rp 4,500 monthly fee.',
    amountIdr: 450000,
    options: [
      {
        id: 'a',
        labelId: 'Ambil cicilan sekarang, kelihatan ringan cuma Rp 159rb/bln',
        labelEn: 'Take the installment now, looks light at Rp 159k/mo',
        isOptimal: false,
        verdictTitleId: 'Kamu bayar ekstra Rp 28.500 cuma buat buru-buru',
        verdictTitleEn: 'You paid Rp 28,500 extra just to rush',
        feedbackId: 'Tagihan 0% tetap menggerus jatah bulanan 3 bulan ke depan dan memakan rasio PayLater kamu. Kalau cuma selisih Rp 28rb, rasanya kecil sampai ada 2-3 cicilan numpuk.',
        feedbackEn: 'So-called 0% plans still lock up cash for 3 months and eat into your PayLater cap. One extra fee feels tiny until 2 or 3 overlap.',
        deltaLabelId: '+Rp 28.500 biaya ekstra',
        deltaLabelEn: '+Rp 28,500 extra fees',
        bars: [
          { labelId: 'Total PayLater', labelEn: 'PayLater Total', valueIdr: 478500, tone: 'bad' },
          { labelId: 'Harga Tunai', labelEn: 'Cash Price', valueIdr: 450000, tone: 'good' },
        ],
        actionKind: 'debts',
      },
      {
        id: 'b',
        labelId: 'Parkir 48 jam dan cek dulu harga tunai setelah nabung',
        labelEn: 'Park for 48 hours and plan a cash purchase instead',
        isOptimal: true,
        verdictTitleId: 'Tepat! Hemat biaya & rasio utang tetap 0%',
        verdictTitleEn: 'Smart move! Zero fees and clean debt ratio',
        feedbackId: 'Jeda 48 jam memutus dorongan checkout cepat sekaligus menyelamatkan Rp 28.500 biaya admin. Kalau memang masih perlu setelah 2 hari, nabung tunai jauh lebih tenang.',
        feedbackEn: 'A 48-hour pause breaks checkout urgency and saves Rp 28,500 in fees. If you still need it after two days, paying cash keeps next month free.',
        deltaLabelId: 'Hemat Rp 28.500',
        deltaLabelEn: 'Saved Rp 28,500',
        bars: [
          { labelId: 'Total Tunai', labelEn: 'Cash Total', valueIdr: 450000, tone: 'good' },
          { labelId: 'Kalau PayLater', labelEn: 'If PayLater', valueIdr: 478500, tone: 'bad' },
        ],
        actionKind: 'park',
        actionAmountIdr: 450000,
        actionItemName: 'Periferal incaran',
      },
      {
        id: 'c',
        labelId: 'Naikin ke 6 bulan biar cicilan makin kecil',
        labelEn: 'Stretch it to 6 months for smaller monthly bills',
        isOptimal: false,
        verdictTitleId: 'Tenor panjang bikin total biaya makin bengkak',
        verdictTitleEn: 'Longer terms quietly inflate total cost',
        feedbackId: 'Bunga & admin berulang selama 6 bulan bisa menambah Rp 42.000 atau lebih. Uangmu terikat setengah tahun hanya demi barang yang mungkin sudah bosan dipakai bulan ketiga.',
        feedbackEn: 'Repeating fees over 6 months easily push extra cost past Rp 42,000 while keeping cash tied up for half a year.',
        deltaLabelId: '+Rp 42.000 biaya ekstra',
        deltaLabelEn: '+Rp 42,000 extra fees',
        bars: [
          { labelId: 'PayLater 6 Bln', labelEn: 'PayLater 6 Mo', valueIdr: 492000, tone: 'bad' },
          { labelId: 'Harga Tunai', labelEn: 'Cash Price', valueIdr: 450000, tone: 'good' },
        ],
        actionKind: 'debts',
      },
    ],
  },
  {
    id: 'qris-drip',
    tagId: 'Bocor Halus',
    tagEn: 'Micro-Leaks',
    durationId: '1 mnt',
    durationEn: '1 min',
    titleId: 'Kopi & Jajan QRIS Rp 18.000 x 5/minggu',
    titleEn: 'Rp 18,000 QRIS Treats 5x a Week',
    situationId: 'Transaksinya terasa receh karena scan pakai QRIS. Tapi kebiasaan ini kejadian 5 kali setiap minggu tanpa masuk batas dompet khusus.',
    situationEn: 'Each tap feels tiny with QRIS, yet it quietly repeats 5 times a week straight out of your main account.',
    amountIdr: 360000,
    options: [
      {
        id: 'a',
        labelId: 'Lanjut aja, Rp 18rb nggak kerasa di saldo utama',
        labelEn: 'Keep going, Rp 18k feels tiny on my main balance',
        isOptimal: false,
        verdictTitleId: 'Setahun langsung hilang Rp 4,32 juta',
        verdictTitleEn: 'That quietly drains Rp 4.32M a year',
        feedbackId: 'Tanpa terasa, 5 x Rp 18.000 seminggu jadi Rp 360.000 tiap bulan atau setara setengah bulan pemasukan Rp 800rb. Masalahnya bukan kopinya, tapi bocor tanpa batas.',
        feedbackEn: 'Five Rp 18k taps a week hit Rp 360,000 a month, or Rp 4.32M a year. The coffee is fine; the uncapped leak is not.',
        deltaLabelId: 'Bocor Rp 4,32jt/thn',
        deltaLabelEn: 'Leaks Rp 4.32M/yr',
        bars: [
          { labelId: 'QRIS Setahun', labelEn: 'Yearly QRIS', valueIdr: 4320000, tone: 'bad' },
          { labelId: 'Target Cap 50rb', labelEn: '50k/wk Cap', valueIdr: 2400000, tone: 'good' },
        ],
      },
      {
        id: 'b',
        labelId: 'Stop total semua kopi dan jajan sebulan penuh',
        labelEn: 'Ban all coffee and snacks completely for a month',
        isOptimal: false,
        verdictTitleId: 'Terlalu ketat, biasanya meledak minggu ketiga',
        verdictTitleEn: 'Too strict, usually rebounds by week three',
        feedbackId: 'Nol-in hiburan mendadak bikin capek mental dan berujung belanja balas dendam. Lebih tahan lama kalau tetap kasih jatah tapi dibatasi lewat e-wallet terpisah.',
        feedbackEn: 'Going cold turkey often causes rebound splurges. A capped fun e-wallet lasts much longer.',
        deltaLabelId: 'Risiko rebound tinggi',
        deltaLabelEn: 'High rebound risk',
        bars: [
          { labelId: 'Batas Nol (Berat)', labelEn: 'Zero Cap', valueIdr: 0, tone: 'neutral' },
          { labelId: 'Cap 50rb/mgg', labelEn: '50k/wk Cap', valueIdr: 2400000, tone: 'good' },
        ],
      },
      {
        id: 'c',
        labelId: 'Pisahin jatah jajan Rp 50rb/minggu di e-wallet khusus',
        labelEn: 'Load a dedicated Rp 50k/week snack e-wallet',
        isOptimal: true,
        verdictTitleId: 'Hemat Rp 1,92 juta/thn tanpa puasa jajan',
        verdictTitleEn: 'Save Rp 1.92M/yr while still enjoying treats',
        feedbackId: 'Begitu saldo e-wallet jajan habis, cukup tunggu Senin. Kamu nggak perlu catat receh harian dan langsung amanin Rp 160.000 per bulan buat pos Tabungan.',
        feedbackEn: 'When the snack wallet hits zero, wait until Monday. No daily receipt fatigue, and Rp 160,000 a month stays safely saved.',
        deltaLabelId: 'Hemat Rp 1,92jt/thn',
        deltaLabelEn: 'Saved Rp 1.92M/yr',
        bars: [
          { labelId: 'Jatah 50rb/mgg', labelEn: '50k/wk Cap', valueIdr: 2400000, tone: 'good' },
          { labelId: 'Kebiasaan Lama', labelEn: 'Old Habit', valueIdr: 4320000, tone: 'bad' },
        ],
        actionKind: 'budgets',
      },
    ],
  },
  {
    id: 'gear-spec',
    tagId: 'Jebakan Spek',
    tagEn: 'Spec Trap',
    durationId: '1 mnt',
    durationEn: '1 min',
    titleId: 'Upgrade Router Rp 350rb Padahal Lama Masih Jalan',
    titleEn: 'Rp 350k Router Upgrade While Old One Works',
    situationId: 'Router kamar masih stabil buat kuliah dan kerja. Tapi ada diskon flash sale Wi-Fi 6 seharga Rp 350.000 yang kelihatan "investasi produktif".',
    situationEn: 'Your current router handles study and work fine. A Rp 350,000 Wi-Fi 6 flash sale feels like a "productive investment."',
    amountIdr: 350000,
    options: [
      {
        id: 'a',
        labelId: 'Masukkan ke pos Belajar biar terasa produktif',
        labelEn: 'Label it Growth so it feels productive',
        isOptimal: false,
        verdictTitleId: 'Pos Belajar kemakan untuk barang yang belum perlu',
        verdictTitleEn: 'Growth budget drained by a non-urgent buy',
        feedbackId: 'Kalau barang lama nggak nghambat kerja minggu ini, memasukkannya ke pos Belajar cuma memperhalus rasionalisasi. Uang kursus atau buku jadi ikut kepotong.',
        feedbackEn: 'If nothing is blocking work this week, calling it Growth just disguises a want and steals money from real learning.',
        deltaLabelId: '-Rp 350rb dari Belajar',
        deltaLabelEn: '-Rp 350k from Growth',
        bars: [
          { labelId: 'Belajar Kepakai', labelEn: 'Growth Used', valueIdr: 350000, tone: 'bad' },
          { labelId: 'Kebutuhan Nyata', labelEn: 'Real Blocker', valueIdr: 0, tone: 'good' },
        ],
      },
      {
        id: 'b',
        labelId: 'Jujur taruh di pos Hedon dan parkir 48 jam dulu',
        labelEn: 'Tag it Fun honestly and park for 48 hours',
        isOptimal: true,
        verdictTitleId: 'Jujur bikin anggaran tetap bersih',
        verdictTitleEn: 'Honest tagging protects your real priorities',
        feedbackId: 'Taruh upgrade non-mendesak di pos Hedon lalu parkir 48 jam. Setelah hype flash sale turun, mayoritas keinginan spek hilang sendiri dan Rp 350.000 aman di saldo.',
        feedbackEn: 'Tagging non-urgent upgrades as Fun and waiting 48 hours lets flash-sale hype cool off before money leaves your account.',
        deltaLabelId: 'Amankan Rp 350.000',
        deltaLabelEn: 'Protected Rp 350,000',
        bars: [
          { labelId: 'Saldo Diselamatkan', labelEn: 'Cash Protected', valueIdr: 350000, tone: 'good' },
          { labelId: 'Jika Checkout', labelEn: 'If Bought Now', valueIdr: 0, tone: 'neutral' },
        ],
        actionKind: 'park',
        actionAmountIdr: 350000,
        actionItemName: 'Router Wi-Fi 6',
      },
      {
        id: 'c',
        labelId: 'Ambil dari Darurat Cair karena lagi diskon',
        labelEn: 'Dip into emergency cash for the discount',
        isOptimal: false,
        verdictTitleId: 'Diskon bukan kondisi darurat',
        verdictTitleEn: 'A discount is never an emergency',
        feedbackId: 'Darurat Cair dipakai hanya saat kepepet (servis motor, sakit, biaya mendadak). Mengurasnya demi promo malah membuka pintu utang saat masalah beneran datang.',
        feedbackEn: 'Emergency funds exist for sudden breakdowns, not flash sales. Draining it leaves you exposed to high-interest debt later.',
        deltaLabelId: 'Darurat -Rp 350.000',
        deltaLabelEn: 'Emergency -Rp 350,000',
        bars: [
          { labelId: 'Dana Darurat Hilang', labelEn: 'Emergency Lost', valueIdr: 350000, tone: 'bad' },
          { labelId: 'Batas Ideal', labelEn: 'Safe Draw', valueIdr: 0, tone: 'good' },
        ],
      },
    ],
  },
  {
    id: 'bonus-windfall',
    tagId: 'Bonus',
    tagEn: 'Windfall',
    durationId: '1 mnt',
    durationEn: '1 min',
    titleId: 'Honor Proyek Rp 1.000.000 Baru Masuk',
    titleEn: 'Rp 1,000,000 Project Bonus Just Landed',
    situationId: 'Kebutuhan bulananmu sudah aman. Tiba-tiba ada pemasukan ekstra Rp 1.000.000 dari kerja sampingan atau bonus. Cara paling pas membaginya?',
    situationEn: 'Your regular month is covered and a Rp 1,000,000 freelance bonus arrives. How do you split it right away?',
    amountIdr: 1000000,
    options: [
      {
        id: 'a',
        labelId: 'Biarkan mengendap di rekening utama, lihat nanti sisa berapa',
        labelEn: 'Leave it in my main account and see what is left',
        isOptimal: false,
        verdictTitleId: 'Uang ekstra tanpa label cepat menguap',
        verdictTitleEn: 'Unassigned bonus cash disappears fast',
        feedbackId: 'Tanpa langsung dipartisi di 10 menit pertama, bonus sering tercampur dengan uang harian dan habis tanpa meninggalkan progres tabungan atau alat kerja.',
        feedbackEn: 'Without an upfront split, bonus money blends into daily spending and vanishes with nothing tangible to show for it.',
        deltaLabelId: 'Risiko habis tanpa jejak',
        deltaLabelEn: 'Likely spent untracked',
        bars: [
          { labelId: 'Tersimpan Rata-rata', labelEn: 'Typical Saved', valueIdr: 150000, tone: 'bad' },
          { labelId: 'Target 50/30/20', labelEn: '50/30/20 Goal', valueIdr: 500000, tone: 'good' },
        ],
        actionKind: 'split',
        actionAmountIdr: 1000000,
      },
      {
        id: 'b',
        labelId: 'Langsung bagi 50% Tabung, 30% Belajar, 20% Hedon',
        labelEn: 'Split upfront: 50% Savings, 30% Growth, 20% Fun',
        isOptimal: true,
        verdictTitleId: 'Tabungan naik Rp 500rb, tetap bisa self-reward',
        verdictTitleEn: 'Savings jump Rp 500k while still enjoying Rp 200k',
        feedbackId: 'Pola 50/30/20 mengunci masa depan duluan (Rp 300rb Darurat + Rp 200rb Target), mendukung skill (Rp 300rb), dan tetap kasih jatah senang Rp 200rb tanpa rasa bersalah.',
        feedbackEn: 'The 50/30/20 split locks Rp 500k in dual savings, funds Rp 300k of growth, and still leaves Rp 200k guilt-free fun.',
        deltaLabelId: '+Rp 500.000 Tabungan',
        deltaLabelEn: '+Rp 500,000 Saved',
        bars: [
          { labelId: 'Tabung 50%', labelEn: 'Savings 50%', valueIdr: 500000, tone: 'good' },
          { labelId: 'Belajar 30%', labelEn: 'Growth 30%', valueIdr: 300000, tone: 'neutral' },
          { labelId: 'Hedon 20%', labelEn: 'Fun 20%', valueIdr: 200000, tone: 'neutral' },
        ],
        actionKind: 'split',
        actionAmountIdr: 1000000,
      },
      {
        id: 'c',
        labelId: 'Paksa 100% masuk Tabungan tanpa jatah senang sama sekali',
        labelEn: 'Force 100% into Savings with zero fun slice',
        isOptimal: false,
        verdictTitleId: 'Kuat sekarang, rawan bocor besar nanti',
        verdictTitleEn: 'Strict today, prone to big blowout later',
        feedbackId: 'Menghadiahi diri 20% bikin disiplin terasa ringan dan konsisten. Kalau 100% dikunci rapat terus, satu minggu stres bisa memicu buka amplop tabungan semuanya.',
        feedbackEn: 'Giving yourself 20% keeps momentum sustainable. Locking 100% away can trigger a domino breakdown during stressful weeks.',
        deltaLabelId: '20% reward disarankan',
        deltaLabelEn: 'Keep 20% reward',
        bars: [
          { labelId: 'Terkunci 100%', labelEn: 'Locked 100%', valueIdr: 1000000, tone: 'neutral' },
          { labelId: 'Rekomendasi 50%', labelEn: 'Balanced 50%', valueIdr: 500000, tone: 'good' },
        ],
        actionKind: 'split',
        actionAmountIdr: 1000000,
      },
    ],
  },
  {
    id: 'sunk-addon',
    tagId: 'Sunk Cost',
    tagEn: 'Add-On Trap',
    durationId: '1 mnt',
    durationEn: '1 min',
    titleId: 'Tambah Aksesori Rp 80rb Buat Barang Rp 150rb',
    titleEn: 'Rp 80k Add-On for a Rp 150k Item',
    situationId: 'Kamu sudah beli casing atau aksesori setup seharga Rp 150.000. Rasanya kurang pas, jadi tergoda tambah komponen Rp 80.000 lagi supaya "sekalian bagus".',
    situationEn: 'You already spent Rp 150,000 on a setup item. It feels incomplete, tempting you to add another Rp 80,000 part to "make it worth it."',
    amountIdr: 80000,
    options: [
      {
        id: 'a',
        labelId: 'Beli aja biar barang yang sudah dibeli nggak sia-sia',
        labelEn: 'Buy it so the first purchase is not wasted',
        isOptimal: false,
        verdictTitleId: 'Rasio tambahan tembus 53% (jauh di atas 35%)',
        verdictTitleEn: 'Add-on ratio hits 53% (way past 35% cap)',
        feedbackId: 'Uang Rp 150rb sudah keluar dan nggak akan balik. Nambah Rp 80rb bikin totalnya jadi Rp 230rb demi menambal keputusan yang awalnya kurang sreg.',
        feedbackEn: 'The initial Rp 150k is already gone. Adding Rp 80k lifts total spend to Rp 230k chasing a purchase you were unsure about.',
        deltaLabelId: 'Rasio 53% (>35%)',
        deltaLabelEn: '53% Ratio (>35%)',
        bars: [
          { labelId: 'Total Tambal', labelEn: 'Combined Spend', valueIdr: 230000, tone: 'bad' },
          { labelId: 'Batas 35%', labelEn: '35% Ceiling', valueIdr: 202500, tone: 'good' },
        ],
      },
      {
        id: 'b',
        labelId: 'Berhenti dulu: tanya, "kalau hilang hari ini, mau beli ulang?"',
        labelEn: 'Pause and ask: if it vanished today, would I rebuy both?',
        isOptimal: true,
        verdictTitleId: 'Keputusan jernih! Hemat Rp 80.000',
        verdictTitleEn: 'Clear call! Saved Rp 80,000',
        feedbackId: 'Aturan batas 35% memutus eskalasi biaya. Jika jawabanmu "nggak akan beli ulang paket Rp 230rb", cukup pakai yang ada atau jual kembali.',
        feedbackEn: 'The 35% add-on ceiling stops cost escalation. If you would not pay Rp 230k fresh today, keep what you have and save Rp 80k.',
        deltaLabelId: 'Hemat Rp 80.000',
        deltaLabelEn: 'Saved Rp 80,000',
        bars: [
          { labelId: 'Total Sekarang', labelEn: 'Current Total', valueIdr: 150000, tone: 'good' },
          { labelId: 'Kalau Ditambal', labelEn: 'If Patched', valueIdr: 230000, tone: 'bad' },
        ],
      },
      {
        id: 'c',
        labelId: 'Cari versi yang lebih mahal sekalian biar nggak nyesel',
        labelEn: 'Upgrade to an even pricier version instead',
        isOptimal: false,
        verdictTitleId: 'Risiko biaya dua kali lipat',
        verdictTitleEn: 'Double-spend trap',
        feedbackId: 'Mengganti barang yang masih berfungsi saat rasio sudah tinggi justru melipatgandakan kebocoran. Lebih aman pakai maksimal 2 minggu dulu.',
        feedbackEn: 'Replacing working gear out of frustration doubles the cost. Give the current setup two weeks before touching more money.',
        deltaLabelId: 'Risiko +Rp 200rb+',
        deltaLabelEn: 'Risk +Rp 200k+',
        bars: [
          { labelId: 'Beli Ulang Mahal', labelEn: 'Rebuy Pricier', valueIdr: 350000, tone: 'bad' },
          { labelId: 'Pakai yang Ada', labelEn: 'Keep Current', valueIdr: 150000, tone: 'good' },
        ],
      },
    ],
  },
  {
    id: 'tight-500k',
    tagId: 'Bulan Ketat',
    tagEn: 'Tight Month',
    durationId: '1 mnt',
    durationEn: '1 min',
    titleId: 'Pemasukan Turun ke Rp 500rb, Wajib Rp 440rb',
    titleEn: 'Income Drops to Rp 500k, Essentials Rp 440k',
    situationId: 'Bulan ini kiriman atau honor hanya Rp 500.000, sementara bensin, makan, dan kuota butuh Rp 440.000. Target nabung biasamu Rp 200.000.',
    situationEn: 'This month income drops to Rp 500,000 while fuel, food, and data cost Rp 440,000. Your usual savings target is Rp 200,000.',
    amountIdr: 500000,
    options: [
      {
        id: 'a',
        labelId: 'Tetap paksa nabung Rp 200rb lalu tutup makan pakai PayLater',
        labelEn: 'Force Rp 200k savings and cover food on PayLater',
        isOptimal: false,
        verdictTitleId: 'Minus Rp 140rb + bunga utang baru',
        verdictTitleEn: 'Creates a Rp 140k deficit plus new debt fees',
        feedbackId: 'Nabung pakai uang utang bukan nabung, melainkan rugi selisih bunga. Saat bulan ketat, jaga arus kas tetap positif dulu.',
        feedbackEn: 'Saving with borrowed cash loses money to fees and stress. Keep cashflow non-negative first during lean months.',
        deltaLabelId: 'Defisit Rp 140.000',
        deltaLabelEn: 'Rp 140,000 deficit',
        bars: [
          { labelId: 'Wajib + Tabung', labelEn: 'Forced Plan', valueIdr: 640000, tone: 'bad' },
          { labelId: 'Uang Masuk', labelEn: 'Income', valueIdr: 500000, tone: 'neutral' },
        ],
        actionKind: 'budgets',
      },
      {
        id: 'b',
        labelId: 'Pangkas makan harian di bawah standar biar tetap nabung 200rb',
        labelEn: 'Cut basic meals harshly just to hit Rp 200k',
        isOptimal: false,
        verdictTitleId: 'Menghemat kebutuhan dasar berisiko biaya lebih mahal',
        verdictTitleEn: 'Under-spending on basics can backfire with health costs',
        feedbackId: 'Kesehatan dan mobilitas adalah mesin penghasil uangmu. Mengurangi porsi makan secara ekstrem bikin fokus turun dan rawan biaya berobat.',
        feedbackEn: 'Health and commuting keep you productive. Extreme cuts on food risk higher expenses later.',
        deltaLabelId: 'Kurang Rp 140rb wajib',
        deltaLabelEn: 'Rp 140k short on basics',
        bars: [
          { labelId: 'Wajib Terpotong', labelEn: 'Cut Essentials', valueIdr: 300000, tone: 'bad' },
          { labelId: 'Wajib Normal', labelEn: 'Real Essentials', valueIdr: 440000, tone: 'good' },
        ],
      },
      {
        id: 'c',
        labelId: 'Turunkan tabungan sementara ke Rp 60rb & nolkan Hedon',
        labelEn: 'Drop savings temporarily to Rp 60k and pause Fun',
        isOptimal: true,
        verdictTitleId: 'Arus kas tetap positif & bebas utang',
        verdictTitleEn: 'Cashflow stays positive with zero debt',
        feedbackId: 'Aturan fleksibel menyelamatkan konsistensimu: tetap sisihkan sisa Rp 60.000 tanpa menyentuh PayLater, lalu naikkan lagi saat pemasukan kembali normal.',
        feedbackEn: 'Flexible targets keep the habit alive: save the Rp 60k cushion without debt, then scale back up on stronger months.',
        deltaLabelId: 'Surplus aman Rp 60rb',
        deltaLabelEn: 'Safe Rp 60k cushion',
        bars: [
          { labelId: 'Wajib Aman', labelEn: 'Essentials', valueIdr: 440000, tone: 'neutral' },
          { labelId: 'Tabung Aman', labelEn: 'Safe Save', valueIdr: 60000, tone: 'good' },
        ],
        actionKind: 'budgets',
      },
    ],
  },
]
