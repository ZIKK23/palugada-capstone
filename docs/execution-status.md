# Status eksekusi plan

## Redesain Dasbor Admin

Halaman /admin memiliki perbandingan GMV dan pesanan, saringan tanggal, wilayah dan kategori, pencarian serta CSV agregat. Perhitungan menggunakan Firestore melalui endpoint superadmin yang sudah ada. Kunjungan tidak dipakai untuk menyimpulkan konversi. Cakupan kesiapan, stok, pengajuan, dan aktivitas operasional ditampilkan menurut sumbernya. Lihat [definisi dan batas data](admin-dashboard-analytics.md).

## 10 Desember 2026

- **Pengecekan tampilan baru `/toko`** di dev server lokal yang terhubung ke `palugada-nonprod`, memakai akun seller:
  - Semua halaman `/toko` terbuka tanpa error console, dan tidak ada yang melebar ke samping pada 440 px.
  - Lanjutan UAT menyimpan data lulus: pop-up Produk, Jasa, Promo, dan Kontak; simpan Setting Toko; Buat PO sampai barang diterima (stok dan buku besar ikut tercatat); estimasi 14 hari cocok dengan penjualan (H6); dan paginasi Mutasi Stok.
  - Tiga temuan diperbaiki di `a22207d` dan dicek di nonprod: bilah simpan Setting Toko kini menempel (area isi `/toko` memakai `overflow-x: clip`, CSS `/admin` tidak diubah), `newPo=1` dihapus dari alamat setelah form PO terbuka, dan promo yang berakhir berlabel Berakhir serta masuk filter Nonaktif. TypeScript, lint berkas terkait, 42 tes unit, dan build lulus. Detail, data uji, dan yang belum dicoba ada di [hasil UAT](uat-nonprod.md#tampilan-baru-toko-10-desember-2026).
- **Perbaikan (`d20a5a4`):** Setting Toko tidak lagi melebar ke samping di desktop. Input file tersembunyi untuk logo dan QRIS sebelumnya selebar layar.
- **Tes:** 213 tes lulus (59 rules, 112 server, 42 unit). TypeScript dan build juga lulus. Dengan ini Rules dan endpoint sudah diuji ulang untuk kode terbaru (Fase 9).
- **Lint** `app components lib tests context`: 25 error dan 12 warning, semuanya di berkas lama. Tidak ada di `/toko`.

## 9 Desember 2026

- **Perapian UI panel seller (`/toko`)** (hanya tampilan dan alur antarmuka; API, Rules, struktur data, dan `/admin` tidak berubah):
  - **CRUD Produk, Jasa, Promo, dan Kontak (`ee7f453`):** form dipindah ke pop-up/bottom-sheet bersama (`app/(dashboard)/toko/CrudModal.tsx`), daftar tampil lebar penuh di desktop dan kartu terpisah di ponsel (`<= 768px`), dilengkapi pencarian cepat, filter status/jenis, dan pop-up Riwayat Pesanan pada Kontak.
  - **Setting Toko (`2766732`):** dipisah ke `ShopSettings.tsx` dengan tata letak kartu bersekat bergaya Google Settings responsif (2 kolom di desktop `> 1080px`, 1 kolom di tablet/ponsel), toggle switch pembayaran/pengiriman, status kesiapan checkout real-time, dan bilah simpan lengket.
  - **Penjualan & Inventaris (`adb86e0`):** **Estimasi Kebutuhan Penjualan (14 Hari)** dipindah ke `/toko/penjualan` (`SalesForecast.tsx`) dengan tombol **Buat PO** per produk yang langsung membuka dan mengisi pop-up Purchase Order di `/toko/pembelian`. **Mutasi Stok Terbaru** dan **Daftar Pesanan** dibatasi maksimal 10 baris per halaman dengan paginasi.
- Verifikasi: `toko.module.css` tanpa BOM, `tsc --noEmit` lulus, ESLint berkas terkait 0 error/warning, 42/42 unit test lulus, dan `npx next build --webpack` lulus.

## 1 Desember 2026

- **Fase 8a** lulus UAT di `palugada-nonprod`: periksa akun, kirim, batalkan, kirim ulang, dan terima undangan dicoba di browser. Tolak, kedaluwarsa, dan undangan milik akun lain hanya dicakup tes server. Modal Tetapkan penjual kini bisa di-scroll di layar pendek. Lihat [hasil UAT](uat-nonprod.md#fase-8a-1-desember-2026).
- **Ojek di superadmin:** halaman `/admin/marketplace` kini khusus Ojek. Jam operasional dipilih lewat pemilih jam dan hari, klik "Chat pengemudi" dicatat sebagai `OJEK_CHAT_CLICK` (ID pengemudi saja, tanpa nomor), dan ringkasan menampilkan klik, pengunjung, pengemudi tampil/tersembunyi, tren harian, dan pengemudi teratas. Metrik marketplace yang tidak dipakai dibuang. Simpan dan hapus Ojek kini memanggil `refreshCatalog()`. Ada indeks baru `analytics_events` (`event_type` + `createdAt`). Direktori Ojek lulus UAT nonprod.
- Superadmin mendapat tautan Panel admin di navbar pembeli.
- **Monitoring transaksi dan detail UMKM** ([rencana](plans/admin-transaksi-umkm-detail.md), Fase 1–6 di `main`): `/admin` menampilkan pesanan, GMV, batal/kedaluwarsa, dan seller aktif 7/30/90 hari. `/admin/umkm` mendapat kolom transaksi, kesiapan checkout, dan jumlah katalog aktif. Halaman baru `/admin/umkm/[id]` dengan tab Produk dan Jasa. Katalog toko berpemilik kini dikelola seller: Rules menolak tulisan superadmin kecuali `seo`, dan superadmin hanya bisa menonaktifkan dengan alasan (`admin_lock`) lalu membuka kunci. Menu Produk dan Jasa di sidebar dihapus. Rules baru aktif di nonprod dan lulus UAT nonprod ([hasil](uat-nonprod.md#monitoring-transaksi-dan-detail-umkm-1-desember-2026)); di prod harus ikut rilis bersama aplikasi.
- **Perapian tampilan panel** (hanya tampilan, tanpa perubahan server atau Rules):
  - Emoji diganti ikon `lucide-react` lewat `components/shared/Icon.tsx`.
  - Tombol utama jadi hijau tua (#05472B, hover #013020).
  - Reset tombol tema memakai `:where()` supaya gaya tombol CSS Module tidak hilang.
  - BOM di `umkm.module.css` dan `kategori.module.css` dibuang, sehingga jarak halaman kembali.
  - Tabel UMKM lebih lega, dan kesiapan checkout tampil per poin.
  - Halaman Ojek admin memakai tabel dengan pop-up Tambah/Edit dan konfirmasi Hapus.

  Dicek di browser ([catatan](uat-nonprod.md#perapian-tampilan-panel-dan-pop-up-ojek-1-desember-2026)).

## 29 November 2026

Kode siap rilis prod. Yang tersisa adalah langkah di luar kode (IAM, Doppler, gladi, rilis) di [checklist rilis](release-checklist.md).

- **Fase 8a** selesai di kode: superadmin menetapkan penjual untuk UMKM lama dari `/admin/umkm` (kolom Pemilik, tombol Tetapkan penjual, batalkan undangan), pemilik akun menerima atau menolak di Profil. Aturan satu seller satu toko dipakai bersama dengan approve (`lib/server/seller-applications.ts`). Akun tujuan harus berstatus email terverifikasi (dicek saat pratinjau, buat, dan terima), dan Profil punya tombol kirim email verifikasi. Claims seller yang tertinggal dipulihkan saat Profil dibuka. `owner_invites` hanya lewat server; indeks `uid` + `status` ditambahkan. Lulus UAT nonprod pada 1 Desember.
- **Admin SDK tanpa kunci:** di produksi tanpa `FIREBASE_SERVICE_ACCOUNT_JSON`, `lib/server/admin.ts` memakai identitas server dan menolak jalan bila project server berbeda dari `NEXT_PUBLIC_FIREBASE_PROJECT_ID`. Role IAM belum diberikan.
- **Pembeli:** detail produk menampilkan opsi pengiriman (ambil/antar + ongkir) dan pembayaran toko; Profil punya kartu Alamat pengantaran (`GET /api/marketplace/addresses`).
- **Katalog:** batas waktu cache daftar dinaikkan dari 5 ke 15 menit (perubahan tetap langsung membuang cache). Paginasi query asli belum dikerjakan; lihat batasan di checklist rilis.
- 149 tes lulus (50 rules, 80 server, 19 unit). TypeScript dan build lulus. Lint tetap 30 error dan 13 warning, semuanya di berkas lama.

## 25 November 2026

Fase 0–8, tampilan baru pembeli dan toko, serta penghematan baca analitik ada di `main` (`28e84e1`). Penghematan baca katalog selesai di kode; lihat [CHANGELOG](../CHANGELOG.md). Rules dan 9 indeks aktif di `palugada-nonprod`, dan service account nonprod tersedia untuk backend lokal. Prod (`ecommerce-banjarsari`) tidak disentuh.

- UAT nonprod bagian A dikerjakan pemilik, bagian B–G dijalankan di browser. Tiga belas temuan diperbaiki dan diuji ulang, lihat [hasil UAT](uat-nonprod.md).
- Pengajuan dan Setting Toko memakai pilihan Area dari `lib/marketplace/areas.ts`. Daftarnya harus sama dengan `firestore.rules`.
- 119 tes lulus (49 rules, 51 server, 19 unit). TypeScript dan build lulus. Lint `app components lib tests context` masih 30 error dan 13 warning.
- Kuota baca nonprod habis sekitar pukul 20.16 WIB; penyebab utamanya diperkirakan dashboard admin yang membaca ulang sampai 1.000 event tiap menit. Sekarang hanya event baru yang diambil; lulus tes dan dicoba di emulator.
- Daftar katalog halaman publik memakai cache server 5 menit yang langsung dibuang saat data diubah, dan tetap tampil saat kuota habis. Di emulator, 15 kunjungan ulang menghasilkan 0 baca.

### Yang masih terbuka (diperbarui 10 Desember 2026)

| Bagian | Yang belum |
|---|---|
| Data lama | Penautan (Fase 8a) lulus UAT nonprod 1 Desember, tetapi UMKM lama di prod belum ditautkan ke pemiliknya. Menu Produk dan Jasa lama sudah dipangkas; begitu toko ditautkan, katalognya otomatis dikelola seller. |
| Pesanan | Job Cloud Scheduler tiap jam belum dipasang; skripnya `scripts/setup-expire-scheduler.ps1`, dijalankan setelah rilis prod. Pesanan tunai tidak kedaluwarsa. Daftar pesanan dibatasi 50 terbaru. |
| Inventaris dan keuangan | Estimasi 14 hari kini ada di Penjualan. Angkanya dicocokkan dengan penjualan pada 10 Desember (H6, lulus), tetapi hanya untuk kasus terjual 0 karena tidak ada pesanan selesai dalam 14 hari terakhir. |
| Katalog | Satu muat ulang cache masih membaca seluruh katalog aktif dan kartu hanya ditampilkan bertahap di browser. Dengan cache 15 menit, batas paket gratis sekitar ±500 dokumen aktif; pemilik siap membayar baca tambahan, jadi paginasi query bukan penghalang rilis. |
| Belum diuji di nonprod | Menyimpan logo dan QRIS baru sampai ke server (upload dan Batalkan sudah lulus 10 Desember). Juga pembacaan analitik admin, dan cache katalog (dicoba di emulator), login Google, persetujuan pengajuan ber-area (lulus di emulator), reset password, kategori, dan SEO. CRUD jasa seller, alamat pengantaran di Profil, dan opsi pengiriman/pembayaran di detail produk lulus 10 Desember. |
| Rilis prod | Hosting: Firebase App Hosting. Admin SDK memakai identitas server tanpa kunci (kode `admin.ts` selesai 29 November; role IAM belum diberikan). Backup dan rollback, migrasi, serta rules, indeks, dan aplikasi dalam satu rilis. Password admin lama di prod perlu diganti. Penghematan baca analitik dan katalog ikut rilis. Setelah rilis, pantau grafik baca prod. Langkahnya di [checklist rilis](release-checklist.md). |

Data uji UAT masih ada di nonprod; daftarnya di [hasil UAT](uat-nonprod.md).

## 20 November 2026

Baseline Fase 3 masuk GitHub `main` pada `6bb7055` setelah 76 tes emulator, TypeScript, lint berkas terkait, dan smoke test. Harga modal disimpan pada `produk/{id}/internal/finance` dan hanya dikembalikan oleh API seller setelah pemeriksaan kepemilikan.

Storefront mengambil pola beranda, katalog, detail, dan navigasi responsif serta ilustrasi `public/illustrations/banjarsari-market.png` dari Capstone-Banjarsari `59ae9f3`. Firebase PALUGADA tetap digunakan untuk katalog, login, favorit, ulasan, dan transaksi. Login, registrasi, profil, dan shell admin yang digunakan sebelumnya tetap berlaku.

| Tahap | Implementasi |
|---|---|
| Fase 4 | Keranjang dan alamat, pesanan terpisah per toko, guard akun/toko, reservasi stok, serta retry idempoten. QRIS diberi 24 jam untuk mengirim bukti. Bukti yang masuk menunggu validasi seller. Refund dicatat setelah pengembalian manual. |
| Fase 5 | Promo nominal atau persen per produk dan toko. Pilihan dan total diverifikasi ulang saat checkout. Kontak ditautkan berdasarkan toko, nomor telepon, atau UID, serta menampilkan riwayat pesanan. |
| Fase 6 | Saldo produk dan cadangan, mutasi, penyesuaian dengan alasan, pembelian satu bahan per catatan, dan penerimaan idempoten. Forecast memakai penjualan selesai dalam 14 hari kalender WIB terakhir. Histori kurang dari 14 hari diberi label estimasi awal. |
| Fase 7 | Buku besar dan arus kas untuk pembayaran, pembelian, refund, serta pengeluaran manual. Pendapatan operasional diakui saat pesanan selesai. Estimasi laba disembunyikan jika ada harga modal yang belum tercatat. Biaya pembelian bahan dicatat sebagai kas keluar saat penerimaan. |
| Fase 8 | Direktori Ojek, metrik agregat, dan moderasi ulasan dengan alasan pada shell admin PALUGADA. GMV memakai nilai produk pesanan lunas setelah promo, di luar ongkir dan pesanan batal/kedaluwarsa. |

Data internal mencakup `checkout_requests`, `orders/{id}/private`, riwayat pesanan, pengenal kontak, operasi inventaris, jurnal, dan arsip moderasi. Endpoint memverifikasi token, peran, dan kepemilikan yang relevan. Rules sumber dan indeks dicatat pada repository.

Pada snapshot ini, 91 tes lulus pada Firestore/Auth Emulator. Build Next.js lulus dan 47 manifest penelusuran bundel mengecualikan file environment, kredensial, dan laporan. Smoke test memeriksa rute halaman HTTP 200 dan endpoint privat tanpa sesi HTTP 401. Edge memverifikasi beranda 1440 px dan empat halaman buyer 390 px.

Lint untuk berkas yang diubah lulus tanpa error maupun warning. Lint seluruh repository masih melaporkan 40 error dan 57 warning di berkas di luar perubahan. Perbaikan bundel lokal masuk `main` pada `6f9d8b1`. Kode Fase 4–8 kemudian masuk `main` lewat `af289bb` dan `c80195f`.

### Gerbang menuju rilis saat itu

Service account, rules, indeks, dan UAT sudah terpenuhi pada 25 November. Daftar terbaru ada di atas.

- `FIREBASE_SERVICE_ACCOUNT_PATH` untuk `palugada-nonprod` belum menunjuk file yang tersedia. UAT seller dan penulisan lewat backend nonprod menunggu file tersebut.
- Publikasi rules dan indeks memerlukan akses proyek Firebase. Seller perlu menautkan data katalog lama dan mencatat saldo sebelum checkout tersedia. CRUD admin lama masih melayani katalog lama sampai kepemilikan data dan alur seller tervalidasi.
- Scheduler perlu memanggil `GET /api/maintenance/expire-orders` dengan `Authorization: Bearer` berisi `CRON_SECRET`. Maksimal 50 pesanan diproses per panggilan. Pesanan QRIS dengan bukti yang sudah dikirim menunggu keputusan seller.
- Katalog menambah kartu yang ditampilkan bertahap di browser. Paginasi pada query Firestore, UAT browser seller, serta backup dan rollback untuk rilis produksi masih terbuka.

## 12 November 2026

Branch: `feat/execute-marketplace-plan`. Perubahan lokal, tidak ada push. Bagian ini menggambarkan kondisi 12 November.

### Implementasi dan hasil

Fase 3 mempunyai implementasi lokal untuk produk/jasa/settings Toko Saya, endpoint dengan ownership server-side, transaksi audit dan rules sumber stok/settings. Saldo awal hanya pada create; perubahan stok berikutnya menunggu modul inventaris. Penghapusan katalog dilakukan dengan nonaktifkan, bukan hard delete produk bersaldo. Tidak ada library aplikasi baru.

74 tes lulus di Firestore/Auth Emulator demo-palugada (45 rules, 23 server, 6 unit). Typecheck dan lint berkas terkait lulus; /toko HTTP 200, endpoint seller tanpa sesi HTTP 401. Keberhasilan ini tidak membuktikan rules sumber telah aktif di cloud atau UAT sudah selesai.

### Gate yang masih terbuka saat itu

Service account palugada-nonprod belum tersedia pada path yang dapat diverifikasi. Konfigurasi web .env.nonprod dan login aplikasi tidak menggantikan credential Admin SDK. User menyatakan key sudah disimpan, tetapi file belum ditemukan pada direktori proyek, .credentials, maupun unduhan bernama proyek yang cocok. Jangan mengklaim backend nyata siap sebelum file dan project_id-nya terverifikasi.

Akun uji buyer dan calon seller telah diregistrasikan pada nonprod; profil awal keduanya pelanggan. Calon seller belum diaktifkan. Tidak ada password/key yang dicatat di repository. Setelah credential tersedia, uji alur pengajuan/persetujuan dan UI seller, lalu tutup gate Fase 3 sebelum Fase 4.

K4–K11 sudah disepakati di PLAN_EKSEKUSI_PRD.md. Fase 4–9 saat itu belum diimplementasikan. Rules belum di-deploy; tidak ada migrasi, rilis produksi, commit baru atau push pada sesi eksekusi ini.

## Menjalankan tes

Firebase CLI 14.27.0 dipakai sementara dari cache tool, bukan dependency aplikasi. Java 23 tersedia. Port default 8080 digunakan proses lain; konfigurasi pengujian lokal terpisah memakai Firestore 18080 dan Auth 19099. Artifact CLI/emulator, log dan konfigurasi pengujian lokal berada di luar tracking; tidak memengaruhi server aplikasi nonprod di port 3000.

Gunakan project demo-palugada untuk tes; jangan menjalankan tes server terhadap nonprod/prod. Selesaikan unduhan emulator terlebih dahulu; CLI dapat gagal bila watcher rules mendeteksi perubahan ketika emulator belum selesai diunduh.
