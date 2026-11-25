# Panduan UAT nonprod

Disusun 25 November 2026 untuk `palugada-nonprod`. Dijalankan manual di browser. Sudah dijalankan pada tanggal yang sama; hasilnya ada di kolom Hasil dan bagian Temuan.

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

- A dikerjakan pemilik. B sampai G dijalankan Claude lewat antarmuka di browser, sebagian dengan skrip pengisi form.
- Toko yang dipakai adalah toko baru **Bengkel Afung**, bukan Kameumeut. UAT Kopi menggantikan Dawegan dan UAT Kue menggantikan Es kelapa. UAT Nonaktif dipakai untuk B8.
- D8 memakai akun seller sebagai pembeli kedua.
- Pencocokan akhir: setelah uji ulang, UAT Kopi 6 dan UAT Kue 1, semua cadangan 0, kas masuk 51.900, kas keluar 61.000. Semuanya cocok dengan pesanan dan jurnal.

**Belum teruji di nonprod**
- Menautkan UMKM lama (A6).
- Penutupan otomatis pesanan QRIS dan login Google.
- CRUD jasa seller, reset password, kategori, dan SEO (tidak ada langkahnya di panduan ini).
- Menyetujui pengajuan yang berisi area (lulus di emulator).

**Data uji yang tertinggal:** toko dan tiga produk UAT (dua masih tampil di katalog), promo, vendor, bahan, satu pembelian, satu pengeluaran, tujuh pesanan, satu pengajuan buyer yang ditolak, dan kontak Ojek nonaktif.

## A. Pengajuan seller

| # | Akun | Langkah | Hasil yang benar | Hasil |
|---|---|---|---|---|
| A1 | Calon seller | Buka `/toko` sebelum mengajukan | Dialihkan ke Profil | Dikerjakan pemilik |
| A2 | Calon seller | Profil → Mulai Berjualan, kirim nomor WhatsApp salah | Ditolak dengan pesan jelas | Dikerjakan pemilik |
| A3 | Calon seller | Kirim pengajuan yang benar | Status Menunggu | Dikerjakan pemilik |
| A4 | Superadmin | `/admin/pengajuan`: tolak dengan alasan, izinkan ajukan ulang | Seller melihat alasan dan tombol ajukan ulang | OK (audit) |
| A5 | Calon seller | Ajukan ulang | Status Menunggu lagi | Dikerjakan pemilik |
| A6 | Superadmin | Setujui dan tautkan ke Kameumeut | Disetujui; tidak ada toko baru | Berbeda: disetujui sebagai toko baru |
| A7 | Seller | Tunggu sekitar 30 detik atau muat ulang | Menu Toko Saya muncul dan `/toko` terbuka | OK |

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

## Sudah diketahui, jangan dicatat sebagai temuan baru

- Inventaris belum menampilkan periode 14 hari dan dasar perhitungan estimasi.
- Pembelian belum punya tanggal dan referensi.
- Pengeluaran manual belum bisa dikoreksi.
- `/toko` belum punya dashboard ringkasan; ringkasan ada di Keuangan.
- Pesanan tunai tidak kedaluwarsa otomatis.
- Metode ambil/antar belum tampil di detail produk.
- Alamat hanya dikelola di keranjang.
- Menu UMKM, Produk, dan Jasa masih ada di superadmin.
- Gambar QRIS dari seller tidak kedaluwarsa. Yang punya tenggat 24 jam adalah pesanan QRIS yang belum dibayar. Penutupan otomatisnya belum bisa diuji karena scheduler belum ada; logikanya lulus di tes emulator.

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
