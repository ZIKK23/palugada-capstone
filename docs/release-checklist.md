# Checklist rilis Vercel PALUGADA

Production memakai `ecommerce-banjarsari`. Preview dan Development memakai
`palugada-nonprod`. Kedua project Firebase tetap di paket Spark.
[Konfigurasi WIF dan estimasi kuota](plans/migrasi-vercel.md).

## 1. Siapkan Preview (nonprod)

- [ ] Sebelum push `main`, pastikan koneksi Git Vercel dan Firebase App Hosting tidak memicu deployment produksi tanpa persetujuan.
- [ ] Tentukan paket Vercel sesuai penggunaan. Hobby ditujukan untuk pemakaian personal nonkomersial.
- [ ] Aktifkan OIDC issuer Team dan WIF nonprod. Provider hanya menerima tim dan project Vercel PALUGADA di lingkungan `preview` atau `development`. Jika aktivasi API meminta billing Firebase, hentikan dan catat kendalanya.
- [ ] Isi variabel Preview dan Development dari [.env.example](../.env.example). Simpan Firebase API key, OAuth client credentials, dan cron secret sebagai Sensitive Environment Variables untuk Preview. `APP_ORIGIN` Preview dibiarkan kosong. Gunakan domain uji tetap untuk callback Google OAuth.
- [ ] Terapkan Rules dan indeks ke nonprod. Tunggu dua indeks lingkup pesanan siap dan pastikan indeks `analytics_events.expireAt` tersedia untuk query cron.
  `firebase deploy --only firestore:rules,firestore:indexes --project palugada-nonprod`
- [ ] Uji login email/Google, reset password, custom claims seller, checkout, kedaluwarsa QRIS, autentikasi endpoint cron, akses admin, dan cache lintas instance. Panggil endpoint cron secara manual pada Preview dengan secret nonprod. Penjadwalan otomatis berjalan pada deployment Production.
- [ ] Pantau baca dan unduhan Firestore setelah cache berjalan. Ukur pengisian ulang sesudah produk berubah dan pastikan cache tidak mengirim atribut privat.
- [ ] Verifikasi provider prod menolak klaim Preview. Tinjau kondisi provider sebelum rilis, lalu verifikasi pertukaran token setelah provider prod disetujui.

### Hasil UAT yang sudah tercatat

- [x] Gladi Fase 8a di nonprod (lulus 1 Desember; Tolak hanya dicakup tes server, lihat [hasil UAT](uat-nonprod.md#fase-8a-1-desember-2026)): superadmin buka `/admin/umkm` → **Tetapkan penjual** pada UMKM tanpa pemilik → periksa email → ketik ulang nama toko → kirim. Akun email/password harus memverifikasi email dulu (Profil → Kirim email verifikasi); akun Google sudah terverifikasi. Login sebagai akun tujuan → Profil → **Terima** → menu Toko Saya muncul. Coba juga Batalkan undangan dan Tolak.
- [x] Cek Profil → **Alamat pengantaran** (tambah, ubah, hapus) dan detail produk menampilkan Pengiriman/Pembayaran. Lulus 10 Desember ([catatan](uat-nonprod.md#profil-dan-detail-produk-10-desember-2026)).
- [ ] Sisa UAT: login Google, reset password, kategori, dan SEO. CRUD jasa seller lulus 10 Desember.
- [x] Tampilan baru `/toko` (9 Desember: CRUD pop-up, Setting Toko, estimasi 14 hari dan Buat PO di Penjualan, paginasi 10 baris). Lulus UAT nonprod 10 Desember: simpan lewat pop-up Produk, Jasa, Promo, dan Kontak; simpan Setting Toko; Buat PO sampai barang diterima; dan estimasi cocok dengan penjualan ([catatan](uat-nonprod.md#tampilan-baru-toko-10-desember-2026)).
- [x] Tiga temuan UAT `/toko` 10 Desember diperbaiki di `a22207d` dan dicek di nonprod: bilah simpan Setting Toko kini menempel, `newPo=1` dihapus dari alamat, dan promo yang berakhir berlabel Berakhir.
- [ ] Perapian tampilan 1 Desember: simpan dan hapus Ojek lewat pop-up, dan daftar kesiapan checkout per poin di `/admin/umkm`. Tombol utama hijau tua di `/toko` sudah terlihat pada 10 Desember ([catatan](uat-nonprod.md#perapian-tampilan-panel-dan-pop-up-ojek-1-desember-2026)).

## 2. Rilis produksi setelah persetujuan pemilik

1. [ ] Periksa data demo, jadwalkan jendela rilis, dan sepakati cadangan data yang tersedia di Spark. Ekspor dan backup Firestore terkelola memerlukan billing.
2. [ ] Buat service account runtime dan WIF prod sesuai [rencana migrasi](plans/migrasi-vercel.md#perintah-wif-untuk-pemilik). Kondisi provider prod harus membatasi tim serta project PALUGADA ke `environment == 'production'`. Beri runtime role Cloud Datastore User dan Firebase Authentication Admin.
3. [ ] Siapkan Production Environment Variables. Untuk `APP_ORIGIN` dan `NEXT_PUBLIC_SITE_URL`, pakai `https://palugada.banjarsarigarut.id`. Tambahkan domain ke Firebase Authentication dan callback ke Google OAuth.
4. [ ] Terapkan Rules dan indeks untuk `ecommerce-banjarsari`. Tunggu semua indeks siap. Periksa apakah kebijakan TTL lama ternyata masih aktif sebelum mengandalkan retensi terjadwal.
5. [ ] Uji migrasi role di nonprod sebelum menjalankan `scripts/migrate-fase1.mjs` pada prod jika data lama masih memerlukannya.
6. [ ] Deploy ke Production dari commit yang lulus Preview. Verifikasi login, checkout, pengelolaan toko dan custom claims. Alihkan DNS setelah hasil diperiksa.
7. [ ] Periksa cron di Vercel. Jadwal `15 20 * * *` berarti 03.15 WIB hari berikutnya. Panggilan tanpa token harus ditolak. Pantau jumlah pesanan kedaluwarsa dan event analitik yang dihapus.
8. [ ] Pantau baca, unduhan, dan antrean analitik. Setelah masa rollback berakhir, cabut kunci prod lama sesuai inventaris dan akhiri penggunaan hosting lama.

## Rollback

- Aplikasi dan DNS: kembalikan ke deployment Vercel yang stabil atau hosting lama selama masih tersedia.
- Rules dan indeks: koordinasikan dengan versi aplikasi yang dikembalikan. Penerapan Rules dan perubahan skema indeks merupakan operasi terpisah dari deployment aplikasi.
- Bila cron gagal, jeda cron lewat dashboard dan pantau stok reservasi. Pengembalian versi aplikasi tidak mengembalikan event yang sudah terhapus.
- Daftar pesanan memuat 50 terbaru secara bawaan. Pesanan tunai tidak kedaluwarsa otomatis. Event lama tanpa `expireAt` perlu ditinjau sebelum dibersihkan.

[Vercel Cron](https://vercel.com/docs/cron-jobs) · [Batas kuota Firestore](https://firebase.google.com/docs/firestore/quotas)
