# Panduan UAT nonprod

Disusun 25 November 2026 untuk `palugada-nonprod`. Dijalankan manual di browser. Sudah dijalankan pada tanggal yang sama; hasilnya ada di kolom Hasil dan bagian Temuan. Setelah UAT, tampilan pembeli dan `/toko` diganti: menu toko kini sidebar seperti panel admin, dan tab Ringkasan, Produk, Jasa, serta Setting Toko menjadi menu. Fungsinya sama.

## Kesiapan sebelum UAT

| Cek (25 November 2026) | Status |
|---|---|
| Rules dan 9 indeks aktif | Ya |
| Dev server `http://localhost:3000` membaca nonprod, Admin SDK menyala | Ya |
| Login email dan kata sandi | Siap |
| Login Google | Tidak tersedia di lokal (client ID belum diisi); lewati |
| Akun superadmin, calon seller, dan buyer | Ada; keduanya selain superadmin masih `pelanggan` |
| Seller aktif, produk berstok, pesanan | Masih 0; dibuat lewat langkah A |

**Sebelum mulai**
- Pakai tiga jendela terpisah (dua profil browser dan satu incognito) agar sesi tiga akun tidak saling menimpa.
- Toko uji: tautkan **Kameumeut** (3 produk, semua punya harga dan kategori).
- Gambar QRIS uji: `scripts/demo/qris-demo.png`. Bukti bayar: gambar apa pun. Jangan pakai QRIS asli.
- Semua langkah menulis data nyata ke nonprod. Pesanan, jurnal, dan audit tidak bisa dihapus dari UI.

## Pelaksanaan, 25 November 2026

- H dijalankan setelah tambahan Fase 6–7, dengan kode yang belum di-commit dan sesi seller yang dimasuki pemilik. Pengujian penolakan lewat API; pembelian dan jurnal balik lewat formulir.
- A dikerjakan pemilik. B sampai G dijalankan Claude lewat antarmuka di browser, sebagian dengan skrip pengisi form.
- Toko yang dipakai adalah toko baru **Bengkel Afung**, bukan Kameumeut. UAT Kopi menggantikan Dawegan dan UAT Kue menggantikan Es kelapa. UAT Nonaktif dipakai untuk B8.
- D8 memakai akun seller sebagai pembeli kedua.
- Pencocokan akhir A–G: setelah uji ulang, UAT Kopi 6 dan UAT Kue 1, semua cadangan 0, kas masuk 51.900, kas keluar 61.000. Semuanya cocok dengan pesanan dan jurnal.

- Pencocokan akhir H: UAT Gula 3,5 kg, UAT Kopi 6 tanpa cadangan, kas masuk 51.900, kas keluar 62.000. Cocok dengan 17 baris jurnal (langkah H13 dijalankan saat 15 baris).

**Belum teruji di nonprod**
- Estimasi dengan penjualan (H6): penjualan uji terjadi 25 November, jadi baru terhitung mulai 26 November.
- Menautkan UMKM lama (A6).
- Penutupan otomatis pesanan QRIS dan login Google.
- CRUD jasa seller, reset password, kategori, dan SEO (tidak ada langkahnya di panduan ini).
- Menyetujui pengajuan yang berisi area (lulus di emulator).

**Data uji yang tertinggal:** toko dan tiga produk UAT (dua masih tampil di katalog), promo, vendor, bahan, dua pembelian, tiga pengeluaran (dua dibatalkan lewat jurnal balik), delapan pesanan, satu pengajuan buyer yang ditolak, dan kontak Ojek nonaktif.

## A. Pengajuan seller

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| A1 | Calon seller | Buka `/toko` sebelum mengajukan | Dialihkan ke Profil | Dikerjakan pemilik |
| A2 | Calon seller | Profil → Mulai Berjualan, kirim nomor WhatsApp salah | Ditolak dengan pesan jelas | Dikerjakan pemilik |
| A3 | Calon seller | Kirim pengajuan yang benar | Status Menunggu | Dikerjakan pemilik |
| A4 | Superadmin | `/admin/pengajuan`: tolak dengan alasan, izinkan ajukan ulang | Seller melihat alasan dan tombol ajukan ulang | OK (audit) |
| A5 | Calon seller | Ajukan ulang | Status Menunggu lagi | Dikerjakan pemilik |
| A6 | Superadmin | Setujui dan tautkan ke Kameumeut | Disetujui; tidak ada toko baru | Berbeda: disetujui sebagai toko baru |
| A7 | Seller | Pindah tab lalu kembali, atau muat ulang (pengecekan otomatis tiap 5 menit) | Menu Toko Saya muncul dan `/toko` terbuka | OK |

## B. Toko, stok, dan promo

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| B1 | Seller | Produk | Hanya 3 produk Kameumeut yang tampil | OK |
| B2 | Seller | Edit Dawegan: harga modal 4000, stok minimum 3 | Tersimpan | OK |
| B3 | Seller | Setting Toko: tunai, QRIS + gambar, ambil, antar, ongkir 5000 | Tersimpan | OK |
| B4 | Seller | Setting Toko: matikan tunai dan QRIS | Ditolak | OK |
| B5 | Seller | Inventaris: tambah stok Dawegan 10, Es kelapa 1, dengan alasan | Saldo dan mutasi tampil | OK |
| B6 | Seller | Inventaris: kurangi Dawegan 999 | Ditolak | OK |
| B7 | Seller | Promo 10% untuk Dawegan, periode aktif hari ini | Tersimpan | OK |
| B8 | Seller | Tambah produk baru, lalu nonaktifkan | Tidak tampil di katalog publik | OK |

## C. Belanja tunai

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| C1 | Tanpa login | Buka Dawegan | Diminta masuk untuk belanja; detail tetap terbaca | OK |
| C2 | Buyer | Buka Es kepu (belum ada stok) | Tidak ada tombol keranjang; WhatsApp tetap ada | OK |
| C3 | Buyer | Keranjang Dawegan 2, ubah jadi 3 lalu 2 | Subtotal ikut berubah | OK |
| C4 | Buyer | Pilih antar tanpa alamat | Tidak bisa lanjut | OK |
| C5 | Buyer | Pilih ambil, tunai, promo; tinjau | 14.000 − 1.400 = **12.600**, tanpa ongkir | OK |
| C6 | Buyer | Buat pesanan | Pesanan Saya: Menunggu seller, Belum lunas | OK |
| C7 | Seller | Inventaris | Dawegan tersedia 8, dicadangkan 2 | OK |
| C8 | Seller | Penjualan: proses → siap | Tombol Selesaikan belum ada | OK |
| C9 | Seller | Catat tunai → selesaikan | Selesai, Lunas; riwayat sama di sisi buyer | OK |
| C10 | Seller | Inventaris | Dawegan tersedia 8, dicadangkan 0 | OK |

## D. Belanja QRIS dan pembatalan

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| D1 | Buyer | Dawegan 1, antar, alamat baru, QRIS, tanpa promo | 7.000 + 5.000 = **12.000**; tenggat 24 jam | OK |
| D2 | Seller | Buka pesanan sebelum ada bukti | Tidak ada tombol Mulai proses | OK |
| D3 | Buyer | Unggah bukti | Bukti dikirim | OK |
| D4 | Seller | Tolak bukti dengan alasan | Buyer melihat alasan dan bisa unggah ulang | OK |
| D5 | Buyer, seller | Unggah ulang → validasi → proses → siap → antar → selesai | Selesai, Lunas | OK |
| D6 | Buyer, seller | Pesanan QRIS kedua: bukti, validasi, lalu seller batalkan dengan alasan | Menunggu pengembalian dana; stok kembali | OK |
| D7 | Seller | Catat pengembalian dana | Dana dikembalikan; jurnal keluar muncul | OK |
| D8 | Buyer, akun lain | Es kelapa (stok 1): dua akun checkout bersamaan | Hanya satu berhasil | OK |
| D9 | Buyer, seller | Buyer di halaman tinjau, seller ubah harga, buyer konfirmasi | Ditolak dan diminta tinjau ulang | OK |

D8 butuh akun pelanggan kedua; daftar lewat `/register`.

## E. Kontak, pembelian, dan keuangan

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| E1 | Seller | Kontak | Buyer muncul satu kali, riwayat pesanannya lengkap | OK |
| E2 | Seller | Tambah vendor dengan nomor yang sudah dipakai vendor lain | Ditolak | OK |
| E3 | Seller | Tambah bahan, catat pembelian, klik Terima | Stok bahan naik satu kali; muncul satu jurnal | OK |
| E4 | Seller | Catat pengeluaran manual | Muncul di buku besar | OK |
| E5 | Seller | Cocokkan Ringkasan dengan jumlah baris buku besar | Masuk, keluar, dan netto sama | OK |
| E6 | Seller | Filter tanggal, sumber, dan akun | Daftar mengikuti filter | OK |

## F. Superadmin, Ojek, dan hak akses

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| F1 | Superadmin | Marketplace & Ojek: tambah kontak aktif | Tampil di `/ojek`; WhatsApp membuka nomor yang benar | OK |
| F2 | Superadmin | Nonaktifkan kontak | Hilang dari `/ojek` | OK |
| F3 | Superadmin | Metrik 7, 30, dan 90 hari | Jumlah pesanan cocok; pesanan batal tidak masuk GMV | OK |
| F4 | Superadmin | Hapus satu ulasan uji dengan alasan | Hilang dari halaman publik | OK |
| F5 | Superadmin | Buka `/toko` | Dialihkan | OK |
| F6 | Buyer | Buka `/admin` dan `/toko` | Dialihkan | OK |
| F7 | Buyer | Buka `/pesanan?id=` milik akun lain | Akses ditolak | OK |

## G. Ponsel

Ulangi C3–C6, B3, dan C8 pada lebar 390 px. Yang benar: tidak ada geser horizontal dan semua tombol bisa disentuh.

Hasil: **OK** setelah perbaikan. Tidak ada geser horizontal di 19 halaman pada 390 px. C3–C6 dan C8–C9 diulang penuh pada lebar itu. Untuk B3, hanya penyimpanan Setting Toko yang diulang, di lebar desktop.

## H. Tambahan Fase 6–7

Toko uji: Bengkel Afung. Pembelian, jurnal, dan audit yang dibuat tidak bisa dihapus dari UI; pakai nilai kecil dan keterangan berawalan UAT.

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| H1 | Tanpa login | Panggil endpoint ringkasan, keuangan, pesanan, inventaris, dan pembatalan | Ditolak | OK (401 semua) |
| H2 | Seller | `/toko` | Tab Ringkasan terbuka pertama; angka sama dengan Keuangan untuk periode yang sama | OK |
| H3 | Seller | Ganti periode 7, 30, dan 90 hari | Angka, tren, dan rincian harian mengikuti periode | OK |
| H4 | Seller | Klik tiap kotak angka | Membuka daftar yang sesuai; jumlah barisnya sama | OK dengan catatan: Produk aktif 2 membuka 3 baris karena produk nonaktif ikut tampil (berlabel) |
| H5 | Seller | Penjualan: Semua yang aktif, tiap status, Semua status | Daftar benar, tanpa galat indeks | OK; satu pesanan uji berpindah Menunggu → Diproses → Siap sesuai jumlah di Ringkasan. Dalam pengantaran hanya teruji kosong |
| H6 | Seller | Inventaris: baca dasar estimasi, ganti target hari | Periode, pembagi, dan label estimasi awal benar; hitungan cocok | Sebagian: periode, label, dan ganti target OK; penjualan di jendela 14 hari masih 0, hitungan positif hanya lulus di emulator |
| H7 | Seller | Filter stok menipis | Hanya produk aktif yang menipis | OK; UAT Kopi 3 dari minimum 3 tampil, produk nonaktif tidak |
| H8 | Seller | Pembelian: tanggal kosong, masa depan, dan sebelum 2020 | Ditolak | OK (formulir dan server) |
| H9 | Seller | Pembelian dengan tanggal kemarin dan referensi, lalu Terima | Tanggal dan referensi tampil; jurnal hari ini memuat referensi | OK; Terima ulang tidak mencatat dua kali |
| H10 | Seller | Pembelian lama | Tetap tampil tanpa tanggal | OK |
| H11 | Seller | Catat pengeluaran UAT, lalu batalkan dengan alasan | Jurnal balik; total kembali seperti semula; entri asal tetap ada | OK; 62.000 → 63.000 → 62.000 |
| H12 | Seller | Batalkan lagi entri yang sama, jurnal balik, dan jurnal pembelian | Ditolak | OK (409); alasan sama diulang tidak mencatat dua kali |
| H13 | Seller | Cocokkan jumlah baris buku besar dengan ringkasan | Sama | OK; 15 baris, masuk 51.900, keluar 62.000 |
| H14 | Buyer | Panggil endpoint seller | Ditolak | OK; 403 di enam endpoint baca dan tiga aksi tulis, `/toko` dialihkan |
| H15 | Seller | Ulangi H2, H4, H6, dan H11 pada 390 px | Tidak ada geser horizontal | OK |

## Sudah diketahui, jangan dicatat sebagai temuan baru

- Pesanan tunai tidak kedaluwarsa otomatis.
- Menu UMKM masih ada di superadmin. Menu Produk dan Jasa sudah dipangkas pada 1 Desember.

Dua catatan lama sudah tidak berlaku sejak 29 November: detail produk kini menampilkan opsi ambil/antar, dan alamat juga bisa dikelola di Profil. Keduanya belum dicoba di nonprod (lihat [checklist rilis](release-checklist.md)).
- Gambar QRIS dari seller tidak kedaluwarsa. Yang punya tenggat 24 jam adalah pesanan QRIS yang belum dibayar. Logika penutupannya lulus di tes emulator. Pada 29 November endpoint `expire-orders` dipanggil sekali ke nonprod dengan `CRON_SECRET` sementara: 200, `{"expired":0,"skipped":0}` (tidak ada pesanan lewat tenggat saat itu), dan 401 tanpa token. Scheduler tidak dipasang di nonprod; job tiap jam dipasang langsung di prod sebagai langkah terakhir rilis.

## Temuan

Tidak ada yang menghalangi alur utama. Semua temuan diperbaiki 25 November 2026.

| # | Langkah | Yang terjadi | Dampak | Perbaikan |
|---|---|---|---|---|
| 1 | D8 | Seller bisa membeli produk tokonya sendiri; pesanan masuk kontak dan bisa menjadi pendapatan toko | Sedang | Ditolak di keranjang dan checkout |
| 2 | G | `/toko/penjualan` pada 390 px: harga ("Rp 5.0/00") dan tombol Detail terpotong di tengah kata | Sedang | Baris membungkus rapi |
| 3 | F7 | `/pesanan?id=` milik akun lain ditolak dengan benar, tetapi daftar pesanan sendiri ikut hilang | Sedang | Daftar dan detail dimuat terpisah |
| 4 | B5 | Daftar mutasi menampilkan ID mentah, bukan nama produk atau nomor pesanan | Sedang | Nama barang dan tautan pesanan tampil |
| 5 | E4–E6 | Baris buku besar tidak menampilkan nomor pesanan atau tautan ke sumbernya | Sedang | Nomor pesanan dan pembelian tampil dengan tautan |
| 6 | E6 | Dari pembacaan kode, belum dicek di layar: estimasi laba dihitung ulang mengikuti filter sumber sehingga bisa menyesatkan | Sedang | Laba selalu dihitung dari semua sumber |
| 7 | A6 | Toko baru dari pengajuan tidak punya `area_name`, jadi tidak bisa disaring per wilayah | Sedang | Seller memilih Area di pengajuan dan Setting Toko; tersalin saat disetujui |
| 8 | G | Tombol bintang ulasan hanya setinggi 16 px di ponsel | Kecil | Bintang input 44 px |
| 9 | G | Tombol navigasi `/toko` bertumpuk dan memenuhi layar pertama ponsel | Kecil | Navigasi dua baris |
| 10 | C8, D6 | Batalkan, Selesaikan, dan Validasi tanpa konfirmasi; label riwayat berbentuk perintah ("Selesaikan") | Kecil | Konfirmasi dan label riwayat diperbaiki |
| 11 | B7 | Baris promo tidak menampilkan nilai, periode, dan produk | Kecil | Nilai, periode, dan produk tampil |
| 12 | C8 | Daftar pesanan seller menampilkan nama toko, bukan nama pembeli | Kecil | Nama pembeli tampil di daftar dan detail |
| 13 | Cek ulang | Tombol utama di `/toko` transparan karena tertimpa gaya global | Sedang | Gaya tombol diperkuat |

Cek ulang di browser: semua temuan, sebagian besar pada 390 px (nomor 3 pada lebar desktop). Konfirmasi validasi QRIS, catat tunai, selesaikan, batalkan, dan refund dicoba semua. Pengajuan tanpa area ditolak formulir; pengajuan dengan area terkirim, tampil di admin, dan area tetap terisi saat ajukan ulang. Area Bengkel Afung disimpan sebagai Banjarsari Tengah dan produknya muncul di filter.

## Fase 8a, 1 Desember 2026

Dijalankan di browser (`localhost:3000`, panel 583 px) terhadap `palugada-nonprod`. Superadmin login sendiri. Akun uji penerima `uat-8a-bb973a@example.test` dibuat lewat Admin SDK sebagai pelanggan dengan email terverifikasi. Toko uji: **Dapur Mak Inah** (`biz-dapur-mak-inah`, 0 produk, 1 jasa).

| Langkah | Hasil |
|---|---|
| Kolom Pemilik di `/admin/umkm` | Lulus: Bengkel Afung menampilkan email seller, toko lain "Belum ada pemilik" + Tetapkan penjual |
| Periksa `seller@palugada.com` | Lulus: ditolak, dengan alasan email belum terverifikasi dan role seller |
| Periksa akun uji | Lulus: nama, email, tanggal daftar, cara masuk, dan role Pelanggan tampil |
| Nama toko diketik salah | Lulus: Kirim undangan nonaktif |
| Kirim undangan | Lulus: baris menjadi "Diundang: …, berlaku sampai 8 Des 2026" |
| Batalkan undangan, lalu kirim ulang (nama huruf kecil) | Lulus |
| Kartu undangan di Profil penerima → Terima | Lulus: "Anda sekarang pengelola Dapur Mak Inah", tombol Buka Toko Saya |
| `/toko` dan data seller | Lulus: ringkasan tampil; API seller membaca 1 jasa lama dan setting toko |
| Data nonprod | Lulus: `owner_uid`, `users.role`/`business_id`, dan claims = seller toko ini; undangan `diterima`; audit `owner_invite.create` ×2, `owner_invite.cancel`, `business.assign_owner` |
| Profil setelah menjadi seller | Lulus: kartu undangan hilang, Mulai Berjualan menampilkan Disetujui |

Tidak dicoba di browser (sudah dicakup tes server): menolak undangan, undangan kedaluwarsa, dan menerima undangan milik akun lain.

**Temuan, sudah diperbaiki:** pada layar pendek, modal Tetapkan penjual lebih tinggi dari layar dan tidak bisa di-scroll sehingga tombol Kirim undangan tidak terjangkau; kolom konfirmasi nama toko hanya 21 px. Modal kini bisa di-scroll dan kolom setinggi 40 px.

Data uji yang tertinggal: akun uji di atas kini seller Dapur Mak Inah.

## Direktori Ojek, 1 Desember 2026

Dijalankan di browser terhadap `palugada-nonprod` dengan akun superadmin. Pengemudi uji: "UAT Ojek Pak Uji (hapus)", WhatsApp palsu `081200000001`.

| Langkah | Hasil |
|---|---|
| Tambah di `/admin/marketplace` (aktif) | Lulus: "Direktori diperbarui", tampil Aktif |
| Halaman publik `/ojek` | Lulus: nama, jam, deskripsi tampil; Chat pengemudi ke `wa.me/6281200000001` (08 → 62) dengan pesan pemesanan terisi, tab baru; kontak nonaktif tidak tampil |
| Edit jam dan nonaktifkan | Lulus setelah perbaikan (lihat temuan) |
| Tanpa kontak aktif | Lulus: "Belum ada kontak pengemudi aktif" + kartu contoh |
| Hapus | Lulus: konfirmasi muncul, kontak hilang dari direktori |

Tautan WhatsApp tidak dibuka.

**Temuan, sudah diperbaiki:** simpan dan hapus Ojek di admin tidak membuang cache katalog, sehingga `/ojek` tetap menampilkan data lama (termasuk kontak yang dinonaktifkan) sampai cache habis, kini paling lama 15 menit. Endpoint admin Ojek sekarang memanggil `refreshCatalog()`; nonaktif langsung hilang dari halaman publik.

Data uji tidak tertinggal: kontak uji sudah dihapus.

## Monitoring transaksi dan detail UMKM, 1 Desember 2026

Dijalankan di browser (`localhost:3000`) terhadap `palugada-nonprod` setelah Rules baru di-deploy ke nonprod. Superadmin login sendiri. Toko uji berpemilik: **Dapur Mak Inah** (`biz-dapur-mak-inah`, pemilik akun uji Fase 8a), jasa `serv-katering`.

| Langkah | Hasil |
|---|---|
| `/admin` Monitoring 7/30/90 hari | Lulus: 10 pesanan, GMV Rp 25.900, 5 batal/kedaluwarsa, 2 seller aktif. Semua pesanan nonprod jatuh dalam 7 hari terakhir, jadi ketiga rentang sama; tren berisi 7/30/90 hari dan jumlahnya cocok. Pilihan 7 hari aktif setelah diklik |
| `/admin/umkm` kolom baru | Lulus: total pesanan dan GMV 30 hari per toko sama dengan Monitoring (10 pesanan, Rp 25.900, semuanya Bengkel Afung). Kesiapan checkout menampilkan kekurangan per toko. Tombol Import Produk/Jasa ada. Hapus tidak tampil untuk 2 toko berpemilik |
| Detail toko tanpa pemilik (Kameumeut) | Lulus: ringkasan, 3 produk dengan total klik, tombol Tambah produk, Edit, Hapus, Aktifkan/Nonaktifkan. Hanya dilihat, tidak diubah |
| Detail toko berpemilik (Dapur Mak Inah) | Lulus: pemilik tampil dengan email, catatan "Jasa dikelola seller", hanya tombol Nonaktifkan, tanpa Tambah/Edit/Hapus |
| Nonaktifkan jasa dengan alasan | Lulus: item "Dinonaktifkan superadmin" dengan alasan dan tanggal, tombol Buka kunci. Jasa hilang dari `/katalog?type=service` |
| Edit jasa lewat URL `/admin/jasa/serv-katering/edit` | Lulus: pesan "dikelola seller", tanpa form |
| Buka kunci | Lulus: kunci hilang, jasa tetap nonaktif, tombol berganti Kunci |
| Audit | Lulus: `admin.jasa.deactivate` (dengan alasan, `changed_fields` is_active + admin_lock) dan `admin.jasa.unlock` |
| Sidebar dan rute lama | Lulus: menu Produk dan Jasa tidak ada; `/admin/jasa` redirect ke `/admin/umkm` |

Tidak dicoba di browser: tampilan kunci di Toko Saya milik seller (kata sandi akun uji tidak dipakai) dan import dengan toko berpemilik (panel browser tidak bisa mengunggah berkas). Keduanya dicakup tes server dan rules.

Data uji: jasa `serv-katering` diaktifkan kembali lewat Admin SDK setelah UAT dan tampil lagi di katalog. Dua entri audit di atas tertinggal.

## Perapian tampilan panel dan pop-up Ojek, 1 Desember 2026

Perubahan ini hanya menyangkut tampilan. Halaman Ojek dicek di browser (`localhost:3000`) terhadap `palugada-nonprod` dengan superadmin yang login sendiri. Halaman lain dicek di emulator dengan data demo.

| Langkah | Hasil |
|---|---|
| Ojek: tabel direktori | Lulus: kolom Nama + deskripsi, Jam operasional, WhatsApp, Status, serta ikon Edit/Hapus; tombol + Tambah Ojek di kanan atas |
| Ojek: pop-up Tambah | Lulus: form kosong dengan kursor di Nama, isi bisa di-scroll sementara Batal/Simpan tetap terlihat, Esc menutup |
| Ojek: pop-up Edit | Lulus: judul Edit Ojek, isian terisi data kontak (jam 06:00–20:00 dan harinya) |
| Ojek: konfirmasi Hapus | Lulus: pop-up dengan nama kontak dan tombol merah. Hanya Batal yang diklik, kontak tetap ada |
| Ojek: ponsel (375 px) | Lulus: pop-up muat di layar |
| Hover Tambah UMKM | Lulus: latar #05472B, teks putih |
| Jarak `/admin/umkm`, Kategori, form Tambah/Edit UMKM, Import, Pengajuan, SEO, Ulasan, dashboard, login | Lulus: header, toolbar, dan isi berjarak; tombol berlatar dan bergaris |

Tidak dicoba di browser:
- Simpan dan hapus lewat pop-up Ojek, supaya data nonprod tidak berubah. Endpoint-nya sama dengan yang lulus UAT [Direktori Ojek](#direktori-ojek-1-desember-2026).
- Daftar kesiapan checkout per poin dengan data: emulator tidak memuat toko untuk akun uji sementara.
- Tombol utama di `/toko`, karena butuh login seller.

Silakan cek ketiganya sekilas saat UAT berikutnya.

## Tampilan baru `/toko`, 10 Desember 2026

Ini pengecekan untuk perubahan tampilan 9 Desember (`ee7f453`, `2766732`, `adb86e0`). Dicek di browser (`localhost:3000`) terhadap `palugada-nonprod`, dengan akun seller yang login sendiri. Tidak ada data yang disimpan atau diubah.

| Langkah | Hasil |
|---|---|
| Buka Ringkasan, Produk, Jasa, Penjualan, Promo, Kontak, Inventaris, Pembelian, dan Setting Toko pada 440 px | Lulus: semua terbuka tanpa error console dan tanpa geser horizontal |
| Produk pada 440 px dan 1280 px | Lulus: kartu di ponsel, tabel lebar penuh di desktop; tombol + Tambah Produk hijau tua |
| Pop-up Tambah Produk di ponsel | Lulus: tampil sebagai bottom sheet selebar layar, scroll latar terkunci, Esc menutup dan membuka kunci scroll |
| Penjualan: Estimasi Kebutuhan (14 Hari) | Lulus: tabel tampil dengan empat produk, masing-masing punya tombol Buat PO |
| Buat PO | Lulus: `/toko/pembelian` membuka pop-up Purchase Order yang terisi vendor, produk, jumlah, satuan, dan referensi "Estimasi kebutuhan penjualan 14 hari". Ditutup tanpa menyimpan |
| Daftar Pesanan dan Mutasi Stok | Lulus: Daftar Pesanan menampilkan 10 baris; Inventaris punya tombol Sebelumnya/Berikutnya |
| Setting Toko pada 1280 px | Gagal, lalu diperbaiki di `d20a5a4`: halaman melebar ke 1599 px karena input file logo dan QRIS selebar layar. Setelah diperbaiki, lebarnya sama dengan layar pada 1280 px dan 375 px |

Bulatan "N" di pojok kanan atas yang menutupi tombol tutup pop-up adalah ikon dev tools Next.js. Ikon itu hanya muncul di mode dev, jadi bukan temuan.

### Lanjutan: menyimpan data lewat tampilan baru

Data ditulis ke nonprod. Semua data uji diberi nama berakhiran "Pop-up 10Des".

| Langkah | Hasil |
|---|---|
| Produk: simpan form kosong | Lulus: browser menahan karena nama dan kategori wajib |
| Produk: tambah "UAT Pop-up 10Des" (Rp 2.500, modal Rp 1.000, stok awal 3, min 1, tidak tampil) | Lulus: pop-up tertutup, pesan "Perubahan berhasil disimpan.", jumlah jadi 5 produk |
| Produk: edit harga ke Rp 3.000 dan tampilkan, lalu nonaktifkan lagi | Lulus: form Edit terisi data lama tanpa kolom stok awal; status dan filter Aktif/Nonaktif ikut berubah |
| Produk: cari "pop-up" | Lulus: hanya produk uji yang tampil |
| Jasa: tambah "UAT Jasa Pop-up 10Des" (harga tetap Rp 15.000, tidak tampil) | Lulus |
| Jasa: ubah ke Rentang dengan minimum lebih besar dari maksimum | Lulus: server menolak (400), pesan tampil di dalam pop-up, isian tidak hilang |
| Jasa: perbaiki rentang ke Rp 20.000 – Rp 25.000 | Lulus |
| Promo: tambah "UAT Promo Pop-up 10Des" (Rp 500, produk uji, tidak aktif) | Lulus: pemilih produk menampilkan "1 dari 5 produk dipilih" |
| Promo: ubah ke 5% | Lulus |
| Kontak: Riwayat Buyer Uji PALUGADA | Lulus: 9 pesanan dengan tautan ke detail di Penjualan |
| Kontak: tambah vendor "UAT Vendor Pop-up 10Des", lalu arsipkan | Lulus: nomor disimpan sebagai 62…, kontak pindah ke filter Arsip |
| Setting Toko: upload logo dan QRIS uji, lalu Batalkan | Lulus: logo dikompres ke WebP, QRIS disimpan utuh sebagai PNG, pratinjau berganti, bilah simpan menampilkan "Ada perubahan belum disimpan"; Batalkan mengembalikan gambar asli |
| Setting Toko: ongkir Rp 5.000 → Rp 5.500, simpan, muat ulang, lalu kembalikan | Lulus: nilai tersimpan setelah muat ulang dan sudah dikembalikan ke Rp 5.000 |
| Buat PO untuk produk uji dari tabel estimasi | Lulus: form terisi, termasuk harga satuan Rp 1.000 dari harga modal |
| Simpan PO lalu Terima Barang | Lulus: konfirmasi menyebut stok +1 dan pengeluaran Rp 1.000; stok produk uji 3 → 4, mutasi tercatat, buku besar mencatat Pembelian #0d1b6249 Rp 1.000 kas keluar |
| Estimasi 14 hari (H6) | Lulus: jendela 26 November – 9 Desember; semua "terjual 0", cocok karena tiga pesanan selesai terjadi 25 November. Cadangan UAT Kopi 2 dan UAT Kue 1 cocok dengan dua pesanan yang masih menunggu |
| Paginasi Mutasi Stok | Lulus: 29 mutasi, 10 per halaman; Sebelumnya/Berikutnya nonaktif di ujung |

Temuan:

| # | Yang terjadi | Dampak | Perbaikan (`a22207d`) |
|---|---|---|---|
| 1 | Bilah simpan Setting Toko tidak menempel saat halaman di-scroll, baik di 440 px maupun 1280 px. Pembungkus panel (`admin-module` main) memakai `overflow: auto` tetapi tidak ikut di-scroll, sehingga `position: sticky` tidak berpengaruh. Setelah mengganti logo di bagian atas, tombol Simpan baru terlihat setelah scroll ke bawah | Sedang | Area isi `/toko` memakai `overflow-x: clip`; CSS `/admin` tidak diubah. Bilah simpan menempel di 440 px dan 1280 px, dan menu samping Setting Toko di desktop ikut menempel. Sepuluh halaman `/toko` dicek di 375 px dan 1280 px: tidak ada isi yang terpotong |
| 2 | Setelah PO dari Buat PO tersimpan, alamat masih berisi `newPo=1&productId=…`. Memuat ulang halaman membuka lagi form PO yang sudah terisi, sehingga PO ganda bisa terbuat tanpa sengaja | Kecil | Parameter dihapus dari alamat begitu form PO terbuka. Dicek: form tetap terbuka dan terisi, alamat jadi `/toko/pembelian`, dan muat ulang tidak membuka form lagi |
| 3 | Promo yang periodenya sudah lewat ("UAT Diskon 10%", berakhir 28 November) masih berlabel "Aktif sesuai periode" dan dihitung di filter Aktif | Kecil | Label mengikuti aturan potongan di server: Berlaku, Terjadwal, Berakhir, atau Nonaktif. Promo yang berakhir masuk filter Nonaktif. Dicek: "UAT Diskon 10%" berlabel Berakhir. Label Berlaku dan Terjadwal belum terlihat di layar karena tidak ada promo uji yang aktif |

Belum dicoba:
- Menyimpan logo dan QRIS baru sampai tersimpan di server, supaya gambar toko uji tidak berubah. Jalur simpannya sama dengan isian lain yang sudah lulus.
- Paginasi Daftar Pesanan, karena pesanan toko uji tepat 10.
- Estimasi dengan penjualan yang tidak nol, karena tidak ada pesanan selesai di 14 hari terakhir.

**Data uji yang ditambahkan:** produk "UAT Pop-up 10Des" (nonaktif, stok 4), jasa "UAT Jasa Pop-up 10Des" (nonaktif), promo "UAT Promo Pop-up 10Des" (nonaktif), kontak vendor "UAT Vendor Pop-up 10Des" (diarsipkan), dan PO #0d1b6249 yang sudah diterima beserta jurnal kas keluar Rp 1.000.

## Profil dan detail produk, 10 Desember 2026

Dicek di browser (`localhost:3000`) terhadap `palugada-nonprod` dengan akun seller.

| Langkah | Hasil |
|---|---|
| Profil → Alamat pengantaran → Tambah alamat "UAT Rumah 10Des" | Lulus: form muncul di kartu, alamat tampil dengan label, penerima, nomor, dan alamat lengkap |
| Ubah nama penerima, lalu muat ulang | Lulus: form terisi data lama; perubahan tetap ada setelah muat ulang |
| Hapus, lalu Batal di konfirmasi | Lulus: muncul konfirmasi `Hapus alamat "UAT Rumah 10Des"?`; alamat tetap ada |
| Hapus, lalu OK | Lulus: kartu kembali ke "Belum ada alamat tersimpan." Alamat uji sudah tidak ada |
| Detail produk UAT Kopi | Lulus: "Pengiriman: Ambil di toko · Diantar (ongkir Rp 5.000)" dan "Pembayaran: Tunai · QRIS", sama dengan Setting Toko; tidak ada geser horizontal pada 440 px |
| Detail produk nonaktif "UAT Pop-up 10Des" | Lulus: 404, nama produk tidak muncul |

Konfirmasi hapus memakai `confirm()` bawaan browser. Panel browser yang dipakai untuk uji otomatis menjawab Batal, jadi jalur OK dicoba dengan `confirm` yang diganti sementara agar menjawab ya. Tidak ada data uji yang tertinggal dari bagian ini.
