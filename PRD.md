# Product Requirements Document (PRD)

## PALUGADA — Marketplace UMKM Banjarsari

| Atribut | Nilai |
|---|---|
| Status | Draft untuk ditinjau |
| Versi | 0.1 |
| Tanggal | 10 November 2026 |
| Platform | Web responsif, prioritas mobile |

## 1. Ringkasan

PALUGADA adalah katalog digital produk, jasa, UMKM, dan pelaku usaha di Kelurahan Banjarsari. Project saat ini sudah menyediakan halaman publik untuk menemukan produk dan jasa, profil UMKM, akun pelanggan, serta panel admin untuk mengelola data katalog dan melihat analitik.

PRD ini mendefinisikan arah pengembangan berikutnya: menjadikan katalog produk sebagai marketplace dengan keranjang, checkout, dan pencatatan pesanan; memberi pengguna alur pengajuan dan pengelolaan toko; melengkapi seller dengan modul operasional bergaya ERP/CRM; dan membatasi superadmin pada moderasi serta pengelolaan platform. Layanan jasa tetap dapat ditemukan di katalog dan dihubungi sesuai alur yang tersedia. Kategori Ojek menampilkan informasi dan tautan WhatsApp, tanpa akun dashboard untuk pengemudinya.

Fokus pengalaman adalah belanja yang sederhana di ponsel. Area seller dan superadmin tetap nyaman dipakai di desktop maupun ponsel.

## 2. Kondisi project saat PRD disusun

Ringkasan ini menggambarkan kode per 10 November 2026, sebelum pengembangan dimulai. Kondisi terkini ada di [status eksekusi](docs/execution-status.md) dan [keterlacakan kebutuhan](docs/requirements-traceability.md).

| Area | Kondisi dalam kode per 10 November 2026 |
|---|---|
| Halaman publik | Beranda, katalog produk/jasa dengan pencarian dan filter, detail produk/jasa, serta daftar dan profil UMKM. |
| Cara menghubungi penjual | Detail produk/jasa mengarahkan pengguna ke WhatsApp atau marketplace eksternal; belum ada alur checkout di dalam project. |
| Akun dan profil | Registrasi/login email dan Google, serta pengaturan data profil seperti nama, alamat, nomor telepon, dan foto. Role yang dikenali saat itu adalah `admin` dan `pelanggan`. |
| Panel admin | Dashboard analitik; pengelolaan UMKM, produk, jasa, kategori, ulasan/rating, serta SEO dan meta tag. |
| Data dan layanan | Next.js App Router, Firebase Authentication, Firestore, dan Firebase Storage tercantum/terpakai di project. Koleksi/domain yang terlihat mencakup `users`, `bisnis`, `produk`, `jasa`, `kategori`, `ulasan`, dan data analitik. |
| Responsif | Beberapa halaman dan panel sudah memiliki tata letak responsif. Pengalaman mobile-first untuk penemuan produk, cart, checkout, dan dashboard seller masih menjadi kebutuhan pengembangan. |

Referensi kode saat itu (folder kemudian dinamai ulang menjadi `(public)`, `(akun)`, dan `(dashboard)`): `app/(davy)/`, `app/(theo)/login/`, `app/(theo)/register/`, `app/(theo)/profile/`, `app/(theo)/admin/`, `context/AuthContext.tsx`, `lib/auth.ts`, dan `lib/firestore/`.

**Dampak perubahan:** role `admin` saat itu perlu dipetakan menjadi `superadmin`; proses membuat dan mengelola data toko/produk perlu beralih ke seller untuk toko miliknya; data lama perlu ditautkan ke akun pemilik yang benar sebelum pembatasan akses seller diaktifkan.

## 3. Masalah dan peluang

Katalog saat ini membantu warga menemukan produk, jasa, dan UMKM, tetapi transaksi produk berpindah ke kanal eksternal. Penjual belum punya alat terpadu untuk menangani pesanan, stok, biaya, kontak pelanggan/vendor, promosi, dan ringkasan usaha. Admin juga memegang pengelolaan katalog harian yang nantinya perlu menjadi tanggung jawab masing-masing seller.

Marketplace internal dapat menghubungkan penemuan produk dengan proses pesanan dan membantu UMKM mengelola operasionalnya, sambil mempertahankan superadmin sebagai pengelola kualitas dan platform.

## 4. Tujuan dan ukuran keberhasilan

### Tujuan produk

1. Pelanggan dapat menemukan produk lokal, memilih jumlah, memilih opsi yang tersedia, membayar, dan memantau pesanan dalam satu alur.
2. Pengguna dapat mengajukan toko melalui profil dan memperoleh akses seller setelah persetujuan superadmin.
3. Seller dapat mengoperasikan toko sendiri dan melihat data yang hanya berasal dari toko tersebut.
4. Superadmin dapat mengawasi kualitas platform tanpa mengelola transaksi dan inventaris setiap toko.
5. Pengunjung dapat menemukan layanan Ojek dan menghubungi penyedia melalui WhatsApp.

### Metrik yang disarankan

Dashboard platform dan evaluasi rilis sebaiknya mengukur: jumlah pengajuan seller, waktu persetujuan, seller aktif, rasio kunjungan produk ke checkout, checkout berhasil, pembatalan pesanan, waktu seller memproses pesanan, transaksi dan nilai transaksi, serta jumlah masalah stok/pembayaran. Tetapkan target angka setelah baseline dan periode pengukuran disepakati.

## 5. Pengguna dan hak akses

| Role | Kemampuan utama |
|---|---|
| Pengunjung | Melihat beranda, katalog, detail produk/jasa, profil toko, kategori Ojek, dan informasi publik. Perlu login untuk checkout dan pengelolaan akun. |
| Pelanggan | Semua kemampuan pengunjung, ditambah mengelola profil/alamat, cart, checkout, bukti pembayaran bila diperlukan, dan melihat status pesanan sendiri. |
| Seller | Pelanggan yang pengajuan tokonya disetujui. Dapat mengelola toko dan seluruh data operasional untuk tokonya sendiri. |
| Superadmin | Memantau platform; menyetujui/menolak pengajuan seller; memoderasi ulasan/rating; mengelola kategori, SEO/meta tag, data Ojek, dan dashboard grafik. Tidak mengelola transaksi harian atau stok seller. |

Role disimpan sebagai hak akses otoritatif dan dicek di lapisan data, bukan hanya dengan menyembunyikan menu. Untuk migrasi, akun `admin` lama dipetakan ke `superadmin`; role `pelanggan` tetap menjadi role awal pengguna. Seller memperoleh hubungan eksplisit antara akun, toko, dan data toko.

## 6. Ruang lingkup

### Termasuk

- Pengajuan seller dari halaman Profil dengan judul **Mulai Berjualan** dan persetujuan superadmin.
- Dashboard dan modul operasional seller untuk satu toko milik akun yang disetujui.
- Cart produk, checkout, alamat, opsi pengantaran, promo, pilihan pembayaran, validasi pembayaran, dan status pesanan.
- Pengelolaan produk, stok produk, bahan baku/pembelian, transaksi keuangan, kontak, dan promo seller.
- Dashboard superadmin dengan cakupan yang disebut di bagian 9.
- Kategori Ojek berisi profil ringkas dan tombol WhatsApp, tanpa dashboard Ojek.
- Desain mobile-first dan aksesibilitas dasar.

### Tidak termasuk dalam rilis awal

- Aplikasi native iOS/Android.
- Sistem dashboard mandiri atau akun khusus Ojek.
- Integrasi agregator kurir, pelacakan GPS, atau perhitungan tarif otomatis.
- Payment gateway dan rekonsiliasi bank otomatis; QRIS dan uang tunai mengikuti alur yang dijelaskan di bagian checkout sampai keputusan integrasi dibuat.
- Checkout jasa. Jasa tetap menggunakan alur informasi/kontak yang ada sampai proses pemesanan jasa ditetapkan terpisah.

## 7. Kebutuhan fungsional pelanggan dan publik

### 7.1 Penemuan produk dan toko

- Pertahankan beranda, katalog, pencarian/filter, detail produk, detail jasa, dan profil UMKM yang sudah ada.
- Produk aktif yang tampil untuk dibeli harus memiliki harga, toko, dan informasi ketersediaan yang valid.
- Tampilkan identitas toko dan metode pemenuhan yang tersedia sebelum pelanggan memulai checkout.

### 7.2 Cart dan checkout

- Pelanggan dapat memasukkan produk ke cart, mengubah kuantitas, menghapus baris, dan melihat subtotal.
- Sistem memvalidasi ulang harga, status produk, stok, promo, metode pembayaran, dan opsi pengantaran saat checkout.
- Pelanggan memilih atau memasukkan alamat pengantaran. Untuk **Ambil di toko**, tampilkan alamat toko dan jangan meminta alamat antar. Untuk **Diantar**, tampilkan pilihan hanya jika seller mengaktifkannya dan wajibkan alamat pengantaran.
- Pelanggan memilih promo aktif dari seller yang produknya ada di cart. Promo tidak boleh diterapkan pada produk di toko lain.
- Ringkasan checkout menampilkan item, kuantitas, harga, potongan, ongkos/biaya jika ada, dan total sebelum konfirmasi.
- Jika cart berisi produk dari beberapa toko, sistem memisahkan pesanan per toko agar kebijakan pembayaran, promo, dan pengantaran seller tidak tercampur. UI harus menjelaskan pemisahan total/pesanan sebelum konfirmasi.
- Cart bukan bukti stok sudah dipesan. Stok dan harga dikunci/diperiksa kembali saat pesanan dibuat.
- Saat pesanan dibuat, stok perlu dicadangkan secara atomik agar dua checkout tidak menjual unit yang sama. Cadangan dilepas ketika pesanan dibatalkan atau kedaluwarsa sesuai kebijakan waktu yang ditetapkan.

### 7.3 Pembayaran dan status pesanan

- Metode pembayaran yang tersedia mengikuti pengaturan seller: tunai dan/atau QRIS.
- QRIS menggunakan gambar QRIS yang diunggah seller. Pelanggan melihat instruksi pembayaran dan dapat mengirim bukti pembayaran; seller memeriksa bukti tersebut sebelum mengonfirmasi pembayaran.
- Untuk tunai, pesanan mencatat pembayaran belum lunas sampai seller mengonfirmasi penerimaan uang saat pengambilan atau serah terima.
- Tampilkan status pesanan, status pembayaran, waktu perubahan, dan petunjuk tindakan berikutnya kepada pelanggan. Halaman **Pesanan Saya** menyediakan daftar pesanan dan detail tiap pesanan.
- Pisahkan status pembayaran (**Belum dibayar**, **Bukti dikirim**, **Terkonfirmasi/lunas**, **Perlu perbaikan**, **Dikembalikan**) dari status pemenuhan (**Menunggu seller**, **Diproses**, **Siap diambil**, **Dalam pengantaran**, **Selesai**, **Dibatalkan**).
- Untuk QRIS, pesanan hanya dapat diproses setelah seller memvalidasi pembayaran. Untuk tunai, seller dapat memproses pesanan dengan pembayaran masih tertunda, tetapi pesanan baru dapat ditandai selesai setelah penerimaan uang dicatat.
- Seller tidak dapat menandai transaksi QRIS lunas tanpa validasi. Pesanan tunai baru berstatus lunas setelah seller mencatat penerimaan.

### 7.4 Profil pelanggan

- Pertahankan pengelolaan profil yang ada dan dukung penyimpanan beberapa alamat jika diperlukan untuk pengalaman checkout.
- Halaman Profil menampilkan status pengajuan seller (belum mengajukan, menunggu, disetujui, atau ditolak) dan menyediakan tindakan yang sesuai.
- Setelah disetujui, tampilkan menu **Toko Saya**. Jika ditolak, sampaikan alasan dan apakah pengguna dapat mengajukan ulang.

### 7.5 Kategori Ojek

- Superadmin dapat menambah, mengubah, mengaktifkan/menonaktifkan, dan menghapus entri Ojek.
- Informasi publik hanya mencakup nama Ojek, deskripsi layanan, jam operasional, dan nomor WhatsApp.
- Tombol WhatsApp membuka percakapan baru ke nomor penyedia. Kategori ini tidak menerima cart, checkout, rating wajib, atau dashboard Ojek dalam ruang lingkup awal.

## 8. Kebutuhan fungsional seller

Seller masuk melalui menu **Toko Saya**. Dashboard menggunakan pola ringkasan dan navigasi yang familier seperti panel admin, tetapi seluruh angka, daftar, tindakan, dan pencarian dibatasi ke toko yang dimiliki seller.

### 8.1 Pengajuan seller dan aktivasi

- Form **Mulai Berjualan** berada di pengaturan/halaman Profil.
- Field wajib: nama usaha, nomor WhatsApp usaha, alamat usaha, area usaha (dipilih dari daftar), dan foto/logo usaha.
- Sebelum kirim, validasi field wajib, format nomor, dan berkas gambar.
- Pengajuan memiliki status **Menunggu**, **Disetujui**, atau **Ditolak** serta waktu pengajuan/keputusan dan catatan keputusan.
- Superadmin melihat antrean **Pengajuan Seller**, dapat membuka detail, lalu menyetujui atau menolak dengan alasan.
- Persetujuan mengaktifkan role seller, membuat/menautkan profil toko, dan menampilkan **Toko Saya** pada sesi berikutnya. Pengajuan ulang tidak membuat toko duplikat.

### 8.2 Dashboard toko

- Ringkasan paling sedikit memuat pesanan baru/aktif, produk aktif, stok menipis, pemasukan, pengeluaran, dan tren penjualan.
- Seller dapat membuka daftar transaksi/produk yang mendasari angka dashboard.
- Semua agregasi, ekspor, dan detail data harus memakai identitas toko yang sama.
- Seller dapat membuat, melihat, mengubah, mengaktifkan/menonaktifkan produk milik tokonya, termasuk nama, deskripsi, foto, kategori yang disediakan platform, harga jual, dan informasi ketersediaan. Seller tidak dapat mengubah kategori global.

### 8.3 Penjualan (Sales)

- Daftar pesanan dikelompokkan per status dan menyediakan pencarian/filter berdasarkan tanggal, status, dan produk.
- Detail pesanan memuat pelanggan, item/kuantitas, ringkasan harga/diskon, metode pemenuhan, alamat atau lokasi pengambilan, metode/bukti/status pembayaran, dan riwayat perubahan.
- Seller dapat memvalidasi pembayaran QRIS, mencatat pembayaran tunai, memulai pemrosesan, menandai siap diambil/dalam pengantaran, menyelesaikan pesanan, atau menolak/membatalkan dengan alasan sesuai kebijakan status.
- Perubahan status dicatat sebagai riwayat audit dan tercermin di halaman pesanan pelanggan.
- Stok dan jurnal keuangan yang terkait tidak boleh dibuat ganda saat seller mengulang tindakan atau membuka ulang halaman.

### 8.4 Inventaris dan Purchasing

- Seller mengelola jumlah stok produk jadi dan dapat melakukan penyesuaian stok dengan alasan wajib (misalnya koreksi hitung, rusak, atau koreksi penerimaan).
- Sistem mencatat histori stok masuk/keluar, pelaku, waktu, referensi pesanan/pembelian, dan alasan penyesuaian.
- Seller dapat melihat ketersediaan dan peringatan stok menipis, serta menetapkan batas stok minimum.
- Sistem menghitung estimasi kebutuhan produk dari penjualan 14 hari terakhir. Tampilkan data periode yang digunakan dan dasar perhitungan; bila data belum cukup, beri label estimasi awal dan jangan menyajikan prediksi sebagai kepastian.
- Seller menetapkan harga modal/unit untuk produk agar laporan biaya dan laba kotor dapat dihitung.
- Seller dapat mencatat pembelian bahan baku/vendor: bahan, jumlah, satuan, harga/unit, total, tanggal, dan referensi/keterangan. Penerimaan pembelian menambah persediaan bahan dan membuat catatan biaya yang terhubung ke Keuangan.
- Penjualan/pembelian dan penyesuaian harus dapat ditelusuri kembali ke sumbernya.

### 8.5 Keuangan (Accounting)

- Catat pemasukan dan pengeluaran yang berasal dari pesanan, pembayaran, pembelian bahan baku, biaya lain yang dimasukkan seller, serta pembatalan/pengembalian bila berlaku.
- Sediakan buku besar (general ledger) per akun/periode, ringkasan laba-rugi dan arus kas, serta filter tanggal dan sumber transaksi.
- Dashboard menampilkan nilai keuangan yang sama dengan buku besar untuk periode yang sama.
- Transaksi yang berasal dari aktivitas operasional ditautkan ke pesanan, pembelian, atau aktivitas asal. Koreksi transaksi harus memiliki jejak perubahan; transaksi historis tidak hilang diam-diam.
- Laporan menggunakan harga jual, diskon, harga modal, dan status pembayaran dengan pemisahan nilai bruto/neto yang jelas.

### 8.6 Contact (CRM)

- Seller dapat membuat, melihat, mengubah, dan mengarsipkan kontak pembeli dan vendor.
- Kontak pembeli yang melakukan checkout produk seller otomatis dibuat/ditautkan ke daftar kontak seller.
- Deduplicasi kontak menggunakan identitas yang tersedia (utamanya nomor telepon), dan riwayat pesanan ditampilkan pada kontak pembeli.
- Seller hanya melihat kontak yang terkait dengan tokonya; data kontak pribadi tidak ditampilkan ke seller lain.

### 8.7 Promo

- Seller dapat membuat, mengubah, mengaktifkan, dan menonaktifkan promo.
- Promo mendukung potongan nominal tetap atau persentase, berlaku untuk satu produk atau beberapa produk yang dipilih, serta periode aktif.
- Promo yang nonaktif/kedaluwarsa atau tidak berlaku untuk item di cart tidak ditawarkan saat checkout.
- Sistem menampilkan nilai potongan dan total baru sebelum pelanggan mengonfirmasi. Aturan kombinasi beberapa promo perlu diputuskan sebelum implementasi.

### 8.8 Setting toko

- Seller dapat mengubah nama usaha, nomor WhatsApp, email usaha, alamat, area, dan logo/foto toko.
- Seller dapat mengatur ulang password melalui alur autentikasi yang aman.
- Seller dapat mengaktifkan metode pembayaran tunai dan/atau QRIS. Saat QRIS aktif, seller mengunggah gambar QRIS yang akan ditampilkan saat checkout.
- Seller mengatur apakah pesanan dapat diantar, diambil di toko, atau keduanya. Pilihan pengantaran hanya ditampilkan ke pelanggan jika tersedia.
- Perubahan kebijakan toko tercatat dan berlaku pada checkout baru; pesanan yang sudah dibuat menyimpan snapshot aturan saat checkout.

## 9. Kebutuhan fungsional superadmin

Superadmin adalah kelanjutan role admin dengan batas akses platform berikut:

- **Dashboard grafik:** memantau kunjungan/interaksi katalog dan metrik marketplace seperti jumlah seller, pesanan, transaksi, dan tren platform. Data seller ditampilkan secara agregat kecuali saat meninjau pengajuan/laporan yang memang membutuhkan detail.
- **Pengajuan Seller:** melihat detail dan menyetujui/menolak pengajuan; keputusan dan alasan tercatat.
- **Ulasan & Rating:** memantau dan memoderasi ulasan/rating sesuai aturan platform; tindakan hapus/sembunyikan memiliki alasan dan jejak audit.
- **Kategori:** mengelola kategori produk/jasa dan kategori Ojek sesuai kebijakan platform.
- **SEO & Meta Tag:** mengelola metadata halaman platform/produk/toko sesuai izin yang ditetapkan.
- **Ojek:** mengelola informasi publik penyedia Ojek sebagaimana field pada bagian 7.5.
- Superadmin tidak mengelola pesanan, stok, pembelian, kontak, promo, atau setting harian seller. Admin lama yang sebelumnya mengelola UMKM/produk/jasa perlu dialihkan ke seller terkait atau dimasukkan ke proses pemetaan data.

Semua akses superadmin dan seller harus dibatasi di backend/Firestore Security Rules atau lapisan server yang setara, disertai validasi input dan log tindakan sensitif.

## 10. Alur utama

### Belanja produk

1. Pelanggan membuka katalog/detail produk dan memilih kuantitas.
2. Produk masuk ke cart; pelanggan meninjau item dan mengubah jumlah.
3. Saat checkout, cart dibagi menjadi pesanan per toko; sistem memeriksa stok, harga, dan promo kembali.
4. Pelanggan memilih alamat/pengantaran atau pengambilan, lalu metode pembayaran yang disediakan seller.
5. Setelah konfirmasi, pelanggan menerima nomor pesanan dan status. Untuk QRIS, pelanggan membayar dan mengunggah bukti; untuk tunai, pembayaran dicatat ketika uang diterima.
6. Seller memvalidasi/mencatat pembayaran, memproses pesanan, lalu memperbarui status pemenuhan sampai selesai.
7. Sistem memperbarui stok, kontak pelanggan, dashboard, dan catatan keuangan sesuai peristiwa transaksi.

### Menjadi seller

1. Pengguna login dan membuka Profil → **Mulai Berjualan**.
2. Pengguna mengisi data usaha dan mengirim pengajuan.
3. Superadmin meninjau antrean **Pengajuan Seller**, kemudian menyetujui atau menolak disertai catatan.
4. Pengguna melihat status pada Profil. Setelah disetujui, akses **Toko Saya** aktif dan terhubung ke toko yang sudah diverifikasi.

## 11. Aturan bisnis dan keputusan rancangan

1. Hanya seller yang disetujui yang dapat mengakses dashboard seller dan mengelola produk/toko.
2. Seller hanya dapat membaca dan mengubah record yang terkait dengan toko miliknya. ID toko yang dikirim dari browser tidak cukup untuk memberi akses.
3. Satu pengajuan yang disetujui menghasilkan satu toko untuk satu akun pada rilis awal; dukungan multi-toko dapat menjadi pengembangan berikutnya.
4. Satu cart dapat berisi item beberapa toko, tetapi pesanan, diskon, pembayaran, status, dan pemenuhan dipisahkan per toko.
5. Stok dicadangkan saat pesanan berhasil dibuat dan dilepas saat pembatalan/kedaluwarsa; masa tunggu pembayaran ditetapkan sebelum implementasi.
6. Tidak ada pembayaran elektronik terverifikasi otomatis sampai payment gateway diintegrasikan. QRIS manual memerlukan pemeriksaan seller; pembayaran tunai dikonfirmasi seller.
7. Forecast 14 hari adalah estimasi berdasarkan riwayat penjualan 14 hari terakhir dan harus menunjukkan keterbatasan data. Rumus rekomendasi stok final perlu disepakati bersama proses bisnis seller.
8. Setiap perubahan status pesanan, penyesuaian persediaan, perubahan pembayaran, dan jurnal keuangan memiliki histori/audit.
9. Produk/jasa/toko lama harus tetap konsisten dengan katalog publik saat role dan kepemilikan dipindahkan.

## 12. Kebutuhan nonfungsional

- **Mobile-first:** navigasi, pencarian, kartu produk, cart, checkout, formulir seller, tabel pesanan, dan dashboard dapat digunakan pada layar ponsel tanpa scroll horizontal yang tidak perlu.
- **Kinerja:** halaman publik memuat data katalog secara efisien; daftar besar memakai paginasi/pemuatan bertahap.
- **Keamanan dan privasi:** periksa autentikasi dan otorisasi pada setiap operasi data; batasi akses lintas toko; amankan bukti bayar, alamat, kontak, dan dokumen upload; jangan mengandalkan role di sisi klien saja.
- **Keandalan transaksi:** checkout mencegah stok negatif dan hitung ganda; penggunaan promo, pembayaran, stok, dan jurnal harus konsisten ketika request diulang.
- **Auditabilitas:** simpan aktor, waktu, nilai sebelum/sesudah yang relevan, serta alasan untuk tindakan moderasi dan penyesuaian keuangan/stok.
- **Aksesibilitas:** field berlabel, pesan validasi jelas, fokus keyboard terlihat, kontras memadai, dan kontrol dapat disentuh dengan nyaman.
- **Bahasa dan format:** antarmuka Bahasa Indonesia, harga Rupiah, serta tanggal/waktu lokal yang konsisten.

## 13. Kriteria penerimaan tingkat produk

- Pengguna dapat mengirim pengajuan seller dari Profil, dan pengajuan yang belum disetujui tidak memberikan akses seller.
- Superadmin dapat menyetujui/menolak pengajuan; persetujuan mengaktifkan **Toko Saya** hanya untuk akun yang benar.
- Seller tidak dapat mengakses atau mengubah produk, pesanan, stok, kontak, promo, maupun data keuangan toko lain, termasuk melalui URL atau permintaan langsung.
- Pelanggan dapat mengubah jumlah cart dan melihat total yang diperbarui sebelum membuat pesanan.
- Checkout menolak item nonaktif/tidak cukup stok dan hanya menawarkan metode pembayaran/pengantaran yang aktif dari seller.
- QRIS menampilkan QRIS seller dan mendukung alur pengiriman serta validasi bukti; tunai mempunyai status pembayaran yang belum lunas sampai dikonfirmasi seller.
- Perubahan status pesanan terlihat di sisi pelanggan dan seller serta tersimpan dalam histori.
- Pembelian bahan baku memperbarui stok bahan dan transaksi keuangan tanpa entri ganda.
- Kontak pembeli dibuat/ditautkan otomatis ketika checkout pesanan dari toko terkait.
- Forecast menampilkan dasar data 14 hari dan keadaan data yang tidak cukup.
- Superadmin dapat mengelola pengajuan seller, ulasan/rating, kategori, SEO/meta tag, data Ojek, dan grafik; tidak mengelola operasi harian seller.
- Pengguna dapat menemukan informasi Ojek dan membuka WhatsApp dari nomor yang benar.
- Alur publik dan dashboard utama dapat dipakai pada layar ponsel.

## 14. Risiko dan dependensi

- **Pembayaran manual:** pemeriksaan QRIS dan pencatatan tunai menambah pekerjaan seller dan risiko bukti tidak valid. Perlu kebijakan bukti, waktu validasi, dan penanganan pembayaran ganda.
- **Migrasi kepemilikan:** data UMKM/produk lama perlu dipetakan ke user UID yang benar; akses tidak boleh dibuka ke seller sebelum pemetaan valid.
- **Konsistensi akuntansi:** perlakuan terhadap biaya antar, diskon, pengembalian, dan biaya lain harus ditetapkan agar laporan keuangan dapat dipercaya.
- **Firestore rules:** rules yang ada/direncanakan harus dikembangkan sesuai model akses baru; seluruh koleksi sensitif perlu diuji terhadap akses lintas role dan lintas toko sebelum rilis.
- **Upload:** batas format/ukuran dan penyimpanan aman perlu ditetapkan untuk logo toko, QRIS, dan bukti pembayaran.
- **Data forecasting:** produk dengan sedikit histori tidak menghasilkan prakiraan yang andal; UI perlu membedakan data aktual dan estimasi.

## 15. Pertanyaan yang perlu diputuskan sebelum implementasi

Semua sudah dijawab; lihat K4–K11 di [PLAN_EKSEKUSI_PRD.md](PLAN_EKSEKUSI_PRD.md).

1. Untuk QRIS manual, apakah bukti transfer wajib berupa unggahan gambar, dan berapa lama seller diberi waktu untuk memvalidasi sebelum pesanan dibatalkan?
2. Apakah seller boleh membatalkan pesanan setelah pembayaran diterima; bagaimana proses pengembalian uang dicatat?
3. Apakah biaya pengantaran ditetapkan seller, gratis, atau belum dihitung di checkout pada rilis awal?
4. Promo apakah boleh digabung dengan promo lain, dan apakah perlu batas penggunaan/minimum pembelian?
5. Rumus forecast apa yang diinginkan (misalnya rata-rata penjualan 14 hari dan target hari ketersediaan/lead time) serta satuan stok bahan/produk apa yang didukung?
6. Apakah seller perlu menambah produk/jasa langsung setelah disetujui, atau migrasi katalog lama dilakukan superadmin dalam proses onboarding?
7. Metrik dan rentang waktu apa yang wajib tampil di dashboard grafik superadmin?

