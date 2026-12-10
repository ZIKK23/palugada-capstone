# Plan Eksekusi PRD — PALUGADA Marketplace

> Disusun 2026-11-11 dari `PRD.md` v0.1 dan kondisi kode saat itu.
> Status 10 Desember 2026: K1–K12 sudah dijawab, Fase 0–8a selesai di kode dan Fase 8a lulus UAT nonprod. Fase 9 tinggal sisa UAT nonprod dan langkah rilis. Sisa pekerjaan ada di [status eksekusi](docs/execution-status.md) dan [checklist rilis](docs/release-checklist.md).

## 1. Keputusan yang sudah diambil

| Topik | Keputusan |
|---|---|
| Database | Tetap Firebase (Firestore + Auth). Tidak pindah ke SQL. |
| Lingkungan | Dua project Firebase: **prod** (`ecommerce-banjarsari`, tidak disentuh selama pengembangan) dan **nonprod** (project baru). Kode sama; project dipilih lewat `FIREBASE_ENV` di `next.config.ts` (`.env.nonprod` / `.env.prod`). |
| Operasi sensitif | Lewat server Next.js (Route Handler) dengan `firebase-admin`. Browser tidak lagi menulis langsung untuk checkout, stok, role, pesanan, dan jurnal. |
| Cakupan | Seluruh PRD, dikerjakan bertahap; tiap fase bisa dites dan dirilis sendiri. |

## 2. Prinsip teknis

1. **Dua jalur akses data.**
   - *Baca publik dan tulis sederhana milik sendiri* (katalog, profil, ulasan): lewat endpoint Edge yang meneruskan sesi pengguna, dijaga Firestore Security Rules. Browser tidak lagi memakai client SDK (20 November 2026), jadi tidak ada listener realtime; pembacaan berkala hanya mengambil data baru.
   - *Cart, alamat, dan semua yang menyangkut uang, stok, role, atau data lintas pihak*: endpoint server di `app/api/...`. Server memverifikasi ID token Firebase, mengambil role dan toko dari data server (bukan dari kiriman browser), lalu menjalankan transaksi Firestore.
2. **Role otoritatif.** Role (`pelanggan`, `seller`, `superadmin`) disimpan di `users/{uid}` dan di custom claims Firebase Auth. Hanya server yang boleh mengubahnya. Penulisan role dari browser ditutup lewat Rules di Fase 1.
3. **Kepemilikan toko.** `bisnis/{id}.owner_uid` adalah satu-satunya sumber kebenaran "toko milik siapa". Setiap data seller membawa `business_id`, dan server/Rules mencocokkannya dengan `owner_uid`.
   **Satu seller satu toko** (keputusan user 2026-11-11): akses seller harus cocok dengan `owner_uid` DAN claim `business_id` (satu nilai). `owner_uid` tidak bisa diubah dari browser oleh siapa pun; hanya endpoint server yang menautkan, dalam satu transaksi yang memastikan akun belum punya toko (`users.business_id == null`) dan toko belum punya pemilik (`owner_uid == null`).
4. **Anti-ganda (idempoten).** Pesanan, mutasi stok, dan jurnal memakai ID dokumen deterministik (misal `ledger/order_{orderId}_payment`) sehingga tindakan yang diulang tidak membuat entri kedua.
5. **Riwayat tidak dihapus.** Perubahan status, penyesuaian stok, dan koreksi keuangan ditulis sebagai entri baru (jurnal balik), bukan menimpa entri lama.
6. **Rules dan indeks ada di repo** (`firestore.rules`, `firestore.indexes.json`) dan di-deploy ke dua project supaya selalu sama.
7. **Aturan `agent.md` tetap dipakai:** palet hijau, font, tanpa Tailwind, CSS Modules, pemisahan `styles/theme-public.css`/`styles/theme-dashboard.css`, library baru dicatat di Tech Stack Log, dan struktur data dikonfirmasi ke lu di awal tiap fase.

## 3. Struktur aplikasi yang dituju

| Area | Lokasi | Tema CSS |
|---|---|---|
| Publik + belanja (katalog, cart, checkout, Pesanan Saya, Ojek) | `app/(public)/` | public |
| Akun (login, register, profil, Mulai Berjualan) | `app/(akun)/` | dashboard |
| Seller "Toko Saya" | `app/(dashboard)/toko/` | dashboard |
| Superadmin | `app/(dashboard)/admin/` (menu Produk dan Jasa dipangkas 1 Desember; menu UMKM tetap untuk toko lama dan Tetapkan penjual) | dashboard |
| Endpoint server | `app/api/` | - |
| Logika server | `lib/server/`: admin SDK, verifikasi sesi, aturan pesanan/stok/jurnal | - |

## 4. Model data

Koleksi yang sudah ada tetap dipakai; yang ditambah:

| Koleksi | Isi | Ditulis oleh |
|---|---|---|
| `users/{uid}` (ubah) | role jadi `pelanggan` / `seller` / `superadmin`; tambah `business_id` untuk seller | role: server saja |
| `users/{uid}/addresses` | alamat pengantaran | pemilik, lewat server |
| `users/{uid}/cart_items` | isi keranjang | pemilik, lewat server |
| `bisnis/{id}` (ubah) | tambah `owner_uid`, `email`, pengaturan pembayaran (tunai/QRIS, gambar QRIS), opsi pemenuhan (ambil/antar), ongkir tetap | seller pemilik, lewat server |
| `produk/{id}` (ubah) | tambah `stock_available`, `stock_reserved`, `min_stock` | seller pemilik; stok hanya lewat server |
| `produk/{id}/internal/finance` | `cost_price` privat | server setelah memeriksa kepemilikan seller |
| `seller_applications/{uid}` | pengajuan seller termasuk area, status, catatan keputusan | pemohon (buat), server (keputusan) |
| `orders/{id}` | satu pesanan per toko: snapshot item/harga/promo/aturan toko, status pembayaran, status pemenuhan | server saja |
| `orders/{id}/private` | bukti bayar dan data privat pesanan | server saja |
| `orders/{id}/history` | riwayat perubahan status (aktor, waktu, alasan) | server saja |
| `stock_movements/{id}` | mutasi stok produk dan bahan, dengan referensi sumber | server saja |
| `materials/{id}`, `purchases/{id}` | bahan baku dan pembelian vendor | server saja |
| `ledger_entries/{id}` | jurnal pemasukan/pengeluaran, tertaut ke sumber | server saja |
| `contacts/{id}` | kontak pembeli/vendor per toko | seller pemilik, lewat server; otomatis dari checkout |
| `promos/{id}` | promo per toko | seller pemilik, lewat server |
| `ojek/{id}` | nama, deskripsi, jam operasional, WhatsApp, aktif | superadmin, lewat server |
| `audit_logs/{id}` | tindakan sensitif (moderasi, persetujuan, perubahan setting) | server saja |
| `owner_invites/{businessId}` | undangan pemilik toko lama (Fase 8a): akun tujuan, email, status `menunggu`/`diterima`/`ditolak`/`dibatalkan`, pengundang, `expiresAt` | server saja |
| `review_archive/{id}` | salinan ulasan yang dimoderasi | server saja |
| `checkout_requests`, `inventory_operations`, `buyer_contact_links`, `contact_phone_links` | kunci anti-ganda | server saja |

Nama field detail dikonfirmasi ke lu di awal fase yang bersangkutan.

## 5. Fase pengerjaan

### Progres 10 Desember 2026

| Tahap | Progres |
|---|---|
| Fase 0–3 | Di `main`. Rules dan 9 indeks aktif di nonprod. |
| Tampilan | Pembeli: awalnya mengikuti Capstone-Banjarsari `59ae9f3`, lalu didesain ulang bergaya toko online. Toko seller mengikuti panel admin, lalu dirapikan 9 Desember: CRUD lewat pop-up, Setting Toko bergaya kartu, estimasi 14 hari dan Buat PO di Penjualan, serta paginasi 10 baris. Halamannya sudah dibuka di nonprod pada 10 Desember; menyimpan data lewat tampilan baru belum di-UAT. Semua di `main`. |
| Fase 4–5 | Di `main` (`af289bb`, `c80195f`) dan lulus UAT nonprod. |
| Fase 6–7 | Kode lengkap. Alur utama lulus UAT; sisa UAT ditulis di tiap fase. |
| Fase 8 | Di `main`. Halaman Ojek superadmin diperluas 1 Desember (pemilih jam, ringkasan klik) dan lulus UAT nonprod. Menu Produk dan Jasa superadmin dipangkas 1 Desember. Katalog toko berpemilik dikelola seller; superadmin hanya bisa menonaktifkan dengan alasan dan membuka kunci. Menu UMKM tetap ada untuk toko lama yang belum punya pemilik. |
| Fase 8a | Kode dan tes selesai 29 November; lulus UAT nonprod 1 Desember. |
| Fase 9 | Build, UAT nonprod alur utama, uji ponsel 390 px, penghematan baca, dan Admin SDK tanpa kunci (kode) selesai. Rules dan endpoint diuji ulang 10 Desember: 213 tes lulus (59 rules, 112 server, 42 unit). Yang masih terbuka: sisa UAT nonprod, IAM dan Doppler prod, gladi rilis, rilis prod, dan scheduler; lihat [checklist rilis](docs/release-checklist.md). Paginasi query katalog bukan penghalang rilis. |

Ringkasan hasil dan definisi data ada di [status eksekusi](docs/execution-status.md).

Urutan mengikuti ketergantungan: tiap fase butuh fase sebelumnya, kecuali yang ditandai mandiri.

### Fase 0 — Fondasi lingkungan
**Tujuan:** bisa mengembangkan tanpa risiko ke prod.
- `git init` dan commit awal (folder ini belum berupa repo).
- Buat project Firebase nonprod; `.env.local` menunjuk ke sana; tambah `.env.example`.
- ✅ (dilakukan manual oleh user) Salin data prod → nonprod.
- ✅ (selesai 2026-11-11, dites ke nonprod) `lib/server/admin.ts` (inisialisasi `firebase-admin` dari env) dan `lib/server/session.ts` (verifikasi ID token).
- ✅ (selesai 2026-11-11) Tambah `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`; Rules dari Console disalin apa adanya sebagai titik awal.
- ✅ (selesai 2026-11-11) Bersih-bersih keamanan: hapus `seedAdmin` dari halaman login dan kredensial yang tertulis di `lib/seedAdmin.ts`, `testAuth.mjs`, `testLogin.mjs`, `scripts/clear-analytics.mjs`.
- ✅ (selesai 2026-11-11) Mock data dihapus total; Firestore kosong/error tampil sebagai daftar kosong atau 404.

**Selesai jika:** `npm run dev` jalan penuh terhadap nonprod, dan tidak ada satu pun konfigurasi yang menunjuk ke prod.

### Fase 1 — Role, kepemilikan, dan Rules dasar  ✅ kode & tes 2026-11-11, Rules aktif di nonprod 2026-11-25
**Tujuan:** fondasi hak akses PRD bagian 5 dan 11.
- Tiga role + custom claims; `AuthContext` membaca role baru.
- Skrip migrasi (dites di nonprod): `admin` → `superadmin`.
- `bisnis.owner_uid` + alat superadmin untuk menautkan UMKM lama ke akun (bentuknya tergantung keputusan K3).
- Rules: user tidak bisa mengubah role sendiri; katalog aktif terbaca publik; tulis katalog hanya pemilik toko atau superadmin; `analytics_events` hanya bisa ditambah; `ulasan` hanya oleh penulisnya.
- Guard `/admin` memakai `superadmin`; ditambah pemeriksaan di server untuk tiap endpoint.
- Tes Rules dengan Firebase Emulator (akses lintas role dan lintas toko).

**Selesai jika:** permintaan langsung dari browser untuk mengubah role atau data toko lain ditolak oleh Rules, dibuktikan oleh tes.

*Catatan pelaksanaan:* 29 tes di `tests/rules/` lulus (19 di antaranya gagal terhadap Rules lama). Migrasi `scripts/migrate-fase1.mjs` sudah dijalankan di nonprod. Alat penautan UMKM lama dipindah ke Fase 2 (sesuai K3).

### Fase 2 — Pengajuan seller  ✅ kode & tes 2026-11-11, dicoba di nonprod 2026-11-25 (menautkan UMKM lama belum)
**Tujuan:** PRD 7.4 dan 8.1.
- Form **Mulai Berjualan** di Profil (nama usaha, WhatsApp, alamat, area, logo) dengan validasi.
- Status pengajuan di Profil (belum, menunggu, disetujui, ditolak + alasan, boleh ajukan ulang atau tidak).
- Antrean **Pengajuan Seller** di superadmin: detail, setujui, tolak dengan alasan.
- Endpoint persetujuan dalam satu transaksi: ubah status, buat atau tautkan `bisnis`, set role + claim, tulis audit. Diulang tidak membuat toko kedua. Ditolak bila akun sudah punya toko atau toko yang dipilih sudah punya pemilik (satu seller satu toko).
- Menu **Toko Saya** muncul setelah disetujui.

**Selesai jika:** pengajuan yang belum disetujui tidak memberi akses seller; persetujuan mengaktifkan Toko Saya hanya untuk akun yang benar.

### Fase 3 — Toko Saya: produk dan setting toko  ✅ lulus UAT 2026-11-25 (jasa dan reset password tidak termasuk UAT; menu Produk dan Jasa superadmin dipangkas 2026-12-01)
**Tujuan:** PRD 8.2 (bagian produk) dan 8.8.
- Kerangka `app/(dashboard)/toko/` dengan navigasi mirip panel admin, ramah ponsel.
- CRUD produk milik sendiri (memakai ulang form admin yang ada), ditambah stok awal, batas minimum, harga modal. Kategori hanya dipilih, tidak diubah.
- Setting toko: identitas, area, logo, metode pembayaran (tunai/QRIS + unggah gambar QRIS), opsi pemenuhan (ambil/antar). Perubahan tercatat di audit.
- Reset password lewat alur Firebase Auth.
- Menu UMKM/Produk/Jasa di superadmin dipindahkan atau dihapus setelah seller bisa mengelola sendiri. (2026-12-01: Produk dan Jasa dihapus; UMKM tetap sampai toko lama punya pemilik, lihat Fase 8.)

**Selesai jika:** seller tidak bisa membuka atau mengubah produk toko lain, termasuk lewat URL atau permintaan langsung.

### Fase 4 — Cart, checkout, dan pesanan  ✅ lulus UAT 2026-11-25 (scheduler tenggat belum dipasang)
**Tujuan:** PRD 7.2, 7.3, 8.3. Fase terbesar.
- Tombol tambah ke keranjang di kartu dan detail produk; halaman cart (ubah jumlah, hapus, subtotal per toko).
- Alamat pengantaran tersimpan (lebih dari satu).
- Halaman checkout: pesanan dipisah per toko dan dijelaskan sebelum konfirmasi; hanya metode pembayaran dan pemenuhan yang diaktifkan seller.
- Endpoint buat pesanan (transaksi): validasi ulang harga, status produk, stok, promo; cadangkan stok secara atomik; simpan snapshot aturan toko; kunci idempoten.
- Mesin status di server untuk dua status terpisah (pembayaran dan pemenuhan) sesuai PRD 7.3, termasuk aturan "QRIS harus tervalidasi sebelum diproses" dan "tunai harus dicatat sebelum selesai".
- Pelanggan: unggah bukti QRIS, halaman **Pesanan Saya** (daftar + detail + petunjuk langkah berikutnya).
- Seller: modul Penjualan (daftar per status, filter, detail, validasi QRIS, catat tunai, proses, siap diambil/diantar, selesai, tolak/batal dengan alasan).
- Pelepasan cadangan stok saat batal/kedaluwarsa.

**Selesai jika:** dua checkout bersamaan untuk stok terakhir hanya satu yang berhasil; item nonaktif atau stok kurang ditolak; perubahan status terlihat di kedua sisi dan tersimpan di riwayat.

### Fase 5 — Promo dan Kontak (CRM)  ✅ lulus UAT 2026-11-25
**Tujuan:** PRD 8.6 dan 8.7.
- Promo: nominal atau persen, untuk satu atau beberapa produk, periode aktif; tersambung ke validasi checkout Fase 4.
- Kontak: CRUD + arsip pembeli dan vendor; kontak pembeli dibuat atau ditautkan otomatis saat checkout (dedup dengan nomor telepon); riwayat pesanan di kontak.

**Selesai jika:** promo toko A tidak bisa dipakai untuk produk toko B; checkout membuat tepat satu kontak per pembeli per toko.

### Fase 6 — Inventaris dan Purchasing  ✅ kode lengkap 2026-11-25 (alur utama lulus UAT)
*UAT nonprod:* tanggal dan referensi pembelian lulus. Estimasi dengan penjualan baru lulus di emulator.

**Tujuan:** PRD 8.4.
- Buku mutasi stok (masuk/keluar, pelaku, waktu, referensi); penyesuaian dengan alasan wajib.
- Peringatan stok menipis; estimasi kebutuhan dari penjualan 14 hari dengan label "estimasi awal" bila data kurang.
- Bahan baku dan pembelian vendor; penerimaan menambah stok bahan dan menyiapkan catatan biaya untuk Fase 7.

**Selesai jika:** setiap angka stok bisa ditelusuri ke pesanan, pembelian, atau penyesuaian asalnya.

### Fase 7 — Keuangan  ✅ kode lengkap 2026-11-25 (alur utama lulus UAT)
*UAT nonprod:* dashboard `/toko` dan koreksi pengeluaran lewat jurnal balik lulus.

**Tujuan:** PRD 8.5.
- Jurnal otomatis dari pembayaran pesanan, pembelian, pembatalan/pengembalian; pengeluaran manual.
- Buku besar per akun dan periode, laba-rugi, arus kas, filter tanggal dan sumber; pemisahan bruto/neto.
- Dashboard toko (pesanan aktif, produk aktif, stok menipis, pemasukan, pengeluaran, tren) membaca sumber yang sama dengan buku besar.

**Selesai jika:** angka dashboard dan buku besar sama untuk periode yang sama; pembelian tidak menghasilkan entri ganda saat tindakan diulang.

### Fase 8 — Superadmin dan Ojek  🟡 Ojek, moderasi, dan metrik selesai; menu Produk dan Jasa dipangkas 2026-12-01
*Belum:* menu UMKM masih menulis katalog toko lama yang belum punya pemilik. Begitu toko ditautkan lewat Fase 8a, katalognya otomatis dikelola seller. Di prod, penautan baru bisa dilakukan setelah rilis.

**Tujuan:** PRD 7.5 dan 9. Bagian Ojek mandiri dan bisa dimajukan kapan saja setelah Fase 1.
- Ojek: CRUD di superadmin, halaman publik dengan tombol WhatsApp, tanpa cart/checkout.
- Moderasi ulasan dengan alasan dan jejak audit (sekarang hapus langsung tanpa alasan).
- Dashboard grafik ditambah metrik marketplace agregat.
- Kategori (termasuk Ojek) dan SEO tetap; menu operasional seller sudah tidak ada di superadmin.

**Selesai jika:** superadmin bisa mengelola pengajuan, ulasan, kategori, SEO, Ojek, dan grafik, tanpa akses ke operasi harian seller.

### Fase 8a — Tetapkan penjual untuk UMKM lama  ✅ kode & tes 2026-11-29, lulus UAT nonprod 2026-12-01
**Tujuan:** toko lama (`owner_uid == null`) punya pemilik tanpa penjual mengisi ulang form pengajuan. Syarat sebelum menu UMKM, Produk, dan Jasa superadmin dipangkas.

**Keputusan pemilik:** pembekuan `/admin` dicabut khusus untuk fitur ini. Penetapan memakai verifikasi dua langkah: superadmin memeriksa dan mengonfirmasi, lalu pemilik akun menerima.

Alur:
1. **Superadmin memeriksa.** Di `/admin/umkm` ada kolom Pemilik (email pemilik atau "Belum ada pemilik"). Toko tanpa pemilik punya tombol **Tetapkan penjual**. Superadmin mengetik email akun; server mencari akun lewat Auth (daftar akun tidak dikirim ke browser) dan menampilkan nama, email, tanggal daftar, dan role, tanpa mengubah data.
2. **Superadmin mengonfirmasi.** Undangan baru dibuat setelah superadmin mengetik ulang nama toko. Toko tetap tanpa pemilik. Selama menunggu, superadmin bisa membatalkan undangan, jadi salah email bisa diperbaiki sebelum berlaku.
3. **Pemilik akun menerima.** Profil penerima menampilkan kartu "Undangan mengelola toko X" dengan tombol Terima dan Tolak. Undangan berlaku 7 hari.
4. **Terima** dijalankan dalam satu transaksi: undangan masih menunggu dan belum kedaluwarsa, akun masih `pelanggan` tanpa toko dan tanpa pengajuan menunggu, toko masih tanpa pemilik. Lalu `bisnis.owner_uid`, `users.role = seller`, `users.business_id`, dan audit `business.assign_owner` ditulis. Custom claims disamakan setelahnya seperti approve. Data toko lama tidak diubah.

Aturan:
- Satu undangan aktif per toko. Akun dengan pengajuan menunggu ditolak dan diarahkan ke menu Pengajuan.
- Logika penautan dipisah dari `approveApplication` dan dipakai berdua, supaya aturan satu seller satu toko hanya ada di satu tempat.
- Buat, batal, terima, tolak, dan kedaluwarsa dicatat di `audit_logs`. Melepas pemilik yang sudah menerima belum termasuk.
- Undangan hanya dibaca dan ditulis lewat server; Rules menolak akses browser.

Tes server: pratinjau tanpa perubahan data, email tidak ditemukan, akun sudah seller atau superadmin, toko sudah punya pemilik, undangan ganda untuk toko yang sama, batal lalu terima ditolak, kedaluwarsa ditolak, terima diulang tidak dobel, dua undangan untuk akun yang sama diterima bersamaan (hanya satu toko), dan akun lain tidak bisa menerima undangan orang lain. Diff di-review khusus auth sebelum push.

**Selesai jika:** toko lama hanya berpindah ke pemilik setelah superadmin mengonfirmasi dan pemilik akun menerima; undangan yang salah bisa dibatalkan sebelum diterima; semua langkah tercatat di audit.

### Fase 9 — Penguatan dan rilis ke prod  🟡 uji ponsel, UAT nonprod alur utama, dan uji ulang Rules selesai
- Uji mobile-first semua alur utama; paginasi daftar besar (katalog saat ini memuat seluruh koleksi; bukan penghalang rilis karena pemilik siap membayar baca tambahan); aksesibilitas dasar.
- ✅ (2026-12-10) Uji ulang Rules dan endpoint terhadap akses lintas role dan lintas toko: 59 tes rules dan 112 tes server lulus di emulator.
- Admin SDK di App Hosting tanpa kunci service account (keputusan 2026-11-29):
  - ✅ (kode 2026-11-29) Kode: di produksi tanpa kunci, `lib/server/admin.ts` memakai identitas server (Application Default Credentials) dengan `initializeApp({ projectId })`, bukan error. Pengaman project tetap: project yang dilaporkan server harus sama dengan `NEXT_PUBLIC_FIREBASE_PROJECT_ID`. Di laptop tetap memakai file kunci. Diff di-review khusus auth.
  - IAM: akun layanan App Hosting (`firebase-app-hosting-compute@ecommerce-banjarsari.iam.gserviceaccount.com`) diberi role Cloud Datastore User dan Firebase Authentication Admin.
  - Doppler prod tidak berisi `FIREBASE_SERVICE_ACCOUNT_JSON`; kunci prod lama dicabut setelah rilis terverifikasi.
  - Uji saat gladi rilis di App Hosting: login, Pesanan Saya, approve pengajuan (custom claims), checkout, dan `expire-orders` jalan tanpa kunci.
- Gladi rilis di nonprod dengan salinan data prod terbaru.
- Rilis: backup prod → deploy Rules dan indeks → jalankan skrip migrasi → deploy aplikasi → pasang scheduler tiap jam (`scripts/setup-expire-scheduler.ps1 -Apply`) → verifikasi.

## 6. Keputusan produk

Semua sudah dijawab.

| # | Keputusan | Keterangan | Menahan |
|---|---|---|---|
| K1 | ✅ **Dijawab: Base64 dulu** untuk logo pengajuan. QRIS dan bukti bayar diputuskan ulang di Fase 4. | Fase 4: keduanya juga Base64 di dokumen Firestore. | - |
| K2 | ✅ **Dijawab ulang 2026-11-29: Firebase App Hosting** (`apphosting.yaml`), menggantikan Vercel. | Rahasia server dibaca dari Doppler (lihat README); Admin SDK memakai identitas server tanpa kunci (Fase 9). Scheduler pesanan kedaluwarsa memakai Cloud Scheduler dan dipasang paling akhir saat rilis. | - |
| K3 | ✅ **Dijawab:** superadmin menautkan UMKM lama ke akun pemilik saat menyetujui pengajuan (Fase 2). | - | - |
| K4 | ✅ **Dijawab 2026-11-12:** seller mengelola produk dan jasa milik tokonya, tanpa checkout jasa. | Disetujui user. | - |
| K5 | ✅ **Dijawab 2026-11-12:** WhatsApp/marketplace tetap berdampingan dengan keranjang. | Disetujui user. | - |
| K6 | ✅ **Dijawab 2026-11-12:** Bukti QRIS wajib gambar; tenggat bayar 24 jam. | Disetujui user. | - |
| K7 | ✅ **Dijawab 2026-11-12:** Pembatalan lunas dengan alasan; refund manual dan jurnal balik. | Disetujui user. | - |
| K8 | ✅ **Dijawab 2026-11-12:** Tarif antar tetap per toko. | Disetujui user. | - |
| K9 | ✅ **Dijawab 2026-11-12:** Satu promo per pesanan; tanpa minimum belanja/kuota. | Disetujui user. | - |
| K10 | ✅ **Dijawab 2026-11-12:** Rata-rata histori 14 hari × target hari stok; satuan bahan bebas. | Disetujui user. | - |
| K11 | ✅ **Dijawab 2026-11-12:** Seller aktif, pengajuan, pesanan, GMV, pembatalan, tren harian; rentang 7/30/90 hari. | Disetujui user. | - |
| K12 | ✅ **Dijawab: boleh.** Vitest 4.1.12 + `@firebase/rules-unit-testing` 5.0.2 (dicatat di Tech Stack Log). | - | - |

## 7. Yang lu perlu siapkan untuk Fase 0

1. Project Firebase nonprod baru (Auth email + Google aktif, Firestore dibuat).
2. Config web project nonprod untuk `.env.local`.
3. Service account key nonprod (untuk server), dan service account key prod dengan akses baca (hanya untuk skrip salin data). Simpan di luar folder project.
4. Salinan Firestore Rules prod saat ini (Firebase Console → Firestore → Rules).

## Catatan historis, 12 November 2026

Kondisi saat itu. Service account, rules, dan UAT nonprod sudah tersedia per 25 November 2026.

- Branch kerja `feat/execute-marketplace-plan`; tidak ada push sesuai instruksi user.
- Login admin nonprod berhasil; role dokumen dan token sama-sama superadmin. Kredensial tidak disimpan dalam kode/dokumentasi.
- Kontrak Fase 3 disetujui: satu toko, stok server-only, settings tunai/QRIS dan ambil/antar, serta audit. Implementasi lokal tersedia; hasil verifikasi dicatat di CHANGELOG.
- Service account belum terdeteksi pada path env; user menunjuk direktori repository tetapi belum ditemukan file credential yang cocok. Integrasi server nyata dan uji browser seller belum dapat diselesaikan.
- K5–K11 disetujui sebagai keputusan produk; implementasi Fase 4 dan selanjutnya tetap mengikuti gate fase sebelumnya. Perubahan data, rules, migrasi dan rilis produksi tidak dijalankan pada tahap ini.
