# Checklist rilis prod (`ecommerce-banjarsari`)

Disusun 29 November 2026, diperbarui 10 Desember 2026. Kode siap rilis ada di `main`. Pada 10 Desember (`31a86c2`), 213 tes lulus (59 rules, 112 server, 42 unit), dan TypeScript serta build juga lulus. Langkah di bawah dijalankan pemilik project, berurutan. Jangan lanjut ke langkah berikutnya kalau verifikasi langkah sebelumnya gagal.

## 1. Sebelum rilis (nonprod)

- [ ] Deploy Rules dan indeks terbaru ke nonprod (indeks baru: `owner_invites` uid + status, `analytics_events` event_type + createdAt; Rules 1 Desember: katalog toko berpemilik hanya ditulis seller, `admin_lock` hanya server; Rules ini sudah aktif di nonprod sejak 1 Desember, indeks belum dicek ulang):
  `firebase deploy --only firestore:rules,firestore:indexes --project palugada-nonprod`
- [x] Gladi Fase 8a di nonprod (lulus 1 Desember; Tolak hanya dicakup tes server, lihat [hasil UAT](uat-nonprod.md#fase-8a-1-desember-2026)): superadmin buka `/admin/umkm` → **Tetapkan penjual** pada UMKM tanpa pemilik → periksa email → ketik ulang nama toko → kirim. Akun email/password harus memverifikasi email dulu (Profil → Kirim email verifikasi); akun Google sudah terverifikasi. Login sebagai akun tujuan → Profil → **Terima** → menu Toko Saya muncul. Coba juga Batalkan undangan dan Tolak.
- [x] Cek Profil → **Alamat pengantaran** (tambah, ubah, hapus) dan detail produk menampilkan Pengiriman/Pembayaran. Lulus 10 Desember ([catatan](uat-nonprod.md#profil-dan-detail-produk-10-desember-2026)).
- [ ] Sisa UAT: login Google, reset password, kategori, dan SEO. CRUD jasa seller lulus 10 Desember.
- [x] Tampilan baru `/toko` (9 Desember: CRUD pop-up, Setting Toko, estimasi 14 hari dan Buat PO di Penjualan, paginasi 10 baris). Lulus UAT nonprod 10 Desember: simpan lewat pop-up Produk, Jasa, Promo, dan Kontak; simpan Setting Toko; Buat PO sampai barang diterima; dan estimasi cocok dengan penjualan ([catatan](uat-nonprod.md#tampilan-baru-toko-10-desember-2026)).
- [x] Tiga temuan UAT `/toko` 10 Desember diperbaiki di `a22207d` dan dicek di nonprod: bilah simpan Setting Toko kini menempel, `newPo=1` dihapus dari alamat, dan promo yang berakhir berlabel Berakhir.
- [ ] Perapian tampilan 1 Desember: simpan dan hapus Ojek lewat pop-up, dan daftar kesiapan checkout per poin di `/admin/umkm`. Tombol utama hijau tua di `/toko` sudah terlihat pada 10 Desember ([catatan](uat-nonprod.md#perapian-tampilan-panel-dan-pop-up-ojek-1-desember-2026)).
- [ ] Gladi rilis dengan salinan data prod terbaru, termasuk `scripts/migrate-fase1.mjs`.

## 2. Admin SDK tanpa kunci (sekali, sebelum deploy aplikasi)

- [ ] Beri role ke akun layanan App Hosting:
  ```
  gcloud projects add-iam-policy-binding ecommerce-banjarsari --member="serviceAccount:firebase-app-hosting-compute@ecommerce-banjarsari.iam.gserviceaccount.com" --role="roles/datastore.user"
  gcloud projects add-iam-policy-binding ecommerce-banjarsari --member="serviceAccount:firebase-app-hosting-compute@ecommerce-banjarsari.iam.gserviceaccount.com" --role="roles/firebaseauth.admin"
  ```
- [ ] Doppler prod **tidak** berisi `FIREBASE_SERVICE_ACCOUNT_JSON`. Yang wajib ada: `FIREBASE_API_KEY`, `FIREBASE_GOOGLE_CLIENT_ID`, `FIREBASE_GOOGLE_CLIENT_SECRET`, `CRON_SECRET`.
- [ ] Secret Manager `doppler-token` berisi service token Doppler prod (baca saja).

## 3. Rilis

1. [ ] Pastikan tidak ada pesanan demo di prod: Console → Firestore → `orders`, filter `demo == true` harus kosong. Monitoring superadmin menghitung pesanan demo.
2. [ ] Backup Firestore prod: `gcloud firestore export gs://<bucket-backup>/$(date +%Y%m%d) --project ecommerce-banjarsari`. Catat lokasinya untuk rollback.
3. [ ] Deploy Rules dan indeks: `firebase deploy --only firestore:rules,firestore:indexes --project ecommerce-banjarsari`. Tunggu semua indeks selesai dibangun (Console → Firestore → Indexes). Rules dan aplikasi harus rilis bersama: halaman admin lama menulis katalog toko berpemilik, dan Rules baru menolaknya.
   Perintah ini juga memasang **TTL 90 hari** pada `analytics_events.expireAt` (`fieldOverrides` di `firestore.indexes.json`, ditambahkan 2 Desember). TTL butuh paket **Blaze**: pastikan billing prod aktif lebih dulu, karena kalau belum, deploy berhenti dengan `403 ... billing disabled`. Di nonprod TTL belum bisa dipasang karena billing-nya mati.
4. [ ] Migrasi role: `node scripts/migrate-fase1.mjs` dengan `FIREBASE_ENV=prod` (lihat komentar di skrip).
5. [ ] Deploy aplikasi ke App Hosting dari `main`.
6. [ ] Ganti password akun admin lama di prod.
7. [ ] Pasang scheduler: `.\scripts\setup-expire-scheduler.ps1` (rencana), lalu `-Apply`.

## 4. Verifikasi di prod

- [ ] Login email dan Google, Pesanan Saya, checkout, approve pengajuan (custom claims), dan `expire-orders` jalan tanpa kunci. Log App Hosting tidak berisi `[firebase-admin] Project server ... tidak sama`.
- [ ] Tetapkan penjual untuk UMKM lama (Fase 8a), lalu pemilik menerima.
- [ ] `/admin` menampilkan angka transaksi, dan `/admin/umkm/{id}` toko berpemilik hanya punya tombol Nonaktifkan/Buka kunci.
- [ ] Pantau grafik baca Firestore prod 1–2 hari pertama.
- [ ] TTL aktif: Console → Firestore → **TTL** menampilkan kebijakan `analytics_events` / `expireAt` berstatus *Serving*. Event lama tanpa `expireAt` (termasuk data dummy) tidak ikut terhapus; hapus manual bila perlu.
- [ ] Setelah semua lulus: cabut kunci service account prod lama (IAM → Service Accounts → Keys).

## Rollback

- Aplikasi: App Hosting → Rollouts → pilih rollout sebelumnya.
- Data: `gcloud firestore import gs://<bucket-backup>/<tanggal> --project ecommerce-banjarsari`.
- Rules: deploy ulang dari commit sebelumnya.

## Batasan yang diketahui

- Katalog publik masih membaca seluruh katalog aktif setiap kali cache dimuat ulang (paling lama 15 menit sekali per instance, atau setelah data katalog berubah). Di paket gratis, batasnya sekitar ±500 dokumen aktif. Pemilik siap membayar baca tambahan (Blaze), jadi ini bukan penghalang rilis: pasang budget alert di Billing, dan paginasi query (butuh rombak pencarian dan filter di halaman pembeli) dikerjakan bila biaya baca mulai terasa.
- Daftar pesanan dibatasi 50 terbaru; pesanan tunai tidak kedaluwarsa otomatis.
- Lint `app components lib tests context` masih 25 error dan 12 warning (10 Desember), semuanya di berkas lama: admin, profil, komponen peta, dan komponen bersama. Tidak ada di `/toko`, dan build tidak terpengaruh.
- Menu Produk dan Jasa superadmin sudah dipangkas (1 Desember). Katalog UMKM lama baru dikelola seller setelah tokonya punya pemilik lewat Tetapkan penjual.
