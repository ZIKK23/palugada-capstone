# Catatan Perubahan — PALUGADA

Mencatat perubahan per fase dari [PLAN_EKSEKUSI_PRD.md](PLAN_EKSEKUSI_PRD.md). Entri terbaru di atas.

---

## 2026-12-11 — Redesain dasbor keputusan bisnis

- Halaman /admin menampilkan lima KPI, perbandingan periode setara dalam WIB, kunjungan serta interaksi, prioritas tindak lanjut, peringkat, kategori, dan aktivitas operasional.
- Filter area dan kategori memakai padanan katalog. Diskon GMV kategori dialokasikan proporsional per baris yang dapat diverifikasi. Kasus demo yang dikenali dikeluarkan dari statistik.
- Pencarian menelusuri UMKM, produk, dan jasa dalam cakupan. Laporan CSV mengunduh agregat yang sama dengan dasbor. Prakiraan penjualan besok tetap tersedia pada panel pendukung.
- Konversi menunggu pengaitan sesi dengan transaksi. Sumber dan satuan tiap metrik dijelaskan dalam [panduan analitik admin](docs/admin-dashboard-analytics.md).

---

## 2026-12-11 — Dasbor analitik superadmin dan prakiraan penjualan

- Dasbor menggabungkan tren pesanan dan GMV, antrean QRIS dan pengembalian, pengajuan toko, kesiapan checkout, katalog aktif, serta persediaan. Tautan tindak lanjut mengarahkan admin ke menu terkait.
- Prakiraan penjualan untuk besok memakai rata-rata unit yang dicatat saat pesanan selesai, dari paling banyak 14 hari kalender sebelum hari ini pada WIB. Produk memerlukan tujuh hari riwayat. Data yang dipakai untuk estimasi dan stok tersedia diperlihatkan per produk.
- Ringkasan operasional memakai koleksi serta indeks Firestore yang sudah tersedia. Endpoint memeriksa sesi superadmin dan memakai pembacaan dengan proyeksi, batas dokumen, dan cache server singkat. Respons tidak memuat foto QRIS, harga modal, atau identitas pembeli.

---

## 2026-12-11 — Persiapan hosting Vercel

- Hosting disiapkan di `sin1` (Singapura) karena Firestore produksi berada di Jakarta. Firebase Auth dan Firestore tetap memakai project dan paket Spark yang sama. Production dan Preview dipisah lewat konfigurasi project serta kondisi WIF.
- Firebase Admin mengambil token jangka pendek lewat Vercel OIDC dan Google WIF. Endpoint Edge membaca rahasia dari Sensitive Environment Variables Vercel. Doppler tersedia untuk rollback hosting lama.
- Katalog publik memakai Runtime Cache regional dengan versi yang diganti saat katalog diperbarui. Hasil query besar dipecah menjadi beberapa bagian agar muat dalam cache.
- Checkout dan daftar pesanan memproses QRIS lewat tenggat dalam lingkup toko atau pembeli. Cron harian menyapu pesanan lain dan membersihkan hingga 998 event analitik kedaluwarsa per hari. Konfigurasi TTL, App Hosting, dan skrip Cloud Scheduler dikeluarkan dari repo.
- Konfigurasi WIF di cloud, UAT Preview dan cutover produksi mengikuti [checklist rilis](docs/release-checklist.md).

---

## 2026-12-10 — Perbaikan temuan UAT `/toko`

Hasil UAT menyimpan data lewat tampilan baru `/toko` di nonprod ([catatan](docs/uat-nonprod.md#tampilan-baru-toko-10-desember-2026)). Perbaikan ada di `a22207d`; API, Rules, dan CSS `/admin` tidak berubah.

- **Bilah simpan Setting Toko menempel lagi:** area isi `/toko` memakai `.main` milik panel admin yang ber-`overflow-x: auto`, sehingga `position: sticky` tidak berfungsi. [layout.tsx](app/(dashboard)/toko/layout.tsx) menambah kelas `shellMain` dengan `overflow-x: clip` di [toko.module.css](app/(dashboard)/toko/toko.module.css). Menu samping Setting Toko di desktop ikut menempel.
- **Buat PO tidak membuka form ganda:** [pembelian/page.tsx](app/(dashboard)/toko/pembelian/page.tsx) menghapus `newPo`, `productId`, dan `qty` dari alamat setelah form PO terbuka, jadi muat ulang atau tombol Kembali tidak membuka form yang sama lagi.
- **Status promo:** [promo/page.tsx](app/(dashboard)/toko/promo/page.tsx) menampilkan Berlaku, Terjadwal, Berakhir, atau Nonaktif sesuai aturan potongan di server. Promo yang sudah berakhir tidak lagi dihitung di filter Aktif.
- **Verifikasi:** TypeScript, lint berkas terkait, 42 tes unit, dan build lulus. Dicek di nonprod pada 375/440 px dan 1280 px.

---

## 2026-12-10 — Setting Toko tidak lagi melebar ke samping di desktop

- **Perbaikan (`d20a5a4`):** di layar desktop (1280px), halaman Setting Toko bisa digeser ke samping (lebar 1599px untuk layar 1265px). Penyebabnya dua input file tersembunyi untuk upload logo dan QRIS: aturan `.workspace :is(input, select, textarea) { width: 100% }` mengalahkan `.hiddenFile { width: 1px }`, sehingga input itu selebar layar. Selektornya diubah jadi `.workspace .hiddenFile` di [toko.module.css](app/(dashboard)/toko/toko.module.css).
- **Verifikasi:** dicek di dev server. Lebar halaman kini sama dengan layar di desktop (1280px) dan ponsel (375px), tanpa error console. Tombol "Ubah logo" dan "Ganti QRIS" masih tersambung ke input file-nya; upload belum dicoba.

---

## 2026-12-09 — Perapian UI seller (`/toko`): CRUD pop-up, Setting Toko ala Google, estimasi di Penjualan, dan batas 10 mutasi

Diminta pemilik (hanya tampilan dan alur UI sisi seller `/toko`; API, Rules, struktur data Firestore, dan `/admin` tidak berubah).

- **Tata letak CRUD Produk, Jasa, Promo, dan Kontak (`ee7f453`):**
  - Menambahkan modal bersama [CrudModal.tsx](app/(dashboard)/toko/CrudModal.tsx) yang tampil sebagai pop-up terstruktur di desktop dan **bottom sheet** di ponsel (`<= 768px`), menutup lewat `Esc`/klik latar/tombol tutup, mengunci scroll latar, serta menampilkan error validasi di dalam pop-up.
  - Halaman [Produk & Jasa](app/(dashboard)/toko/page.tsx), [Promo Toko](app/(dashboard)/toko/promo/page.tsx), dan [Kontak Toko](app/(dashboard)/toko/kontak/page.tsx) kini memakai tabel **lebar penuh** di desktop dan **kartu terpisah** (`data-cards="true"`) di ponsel, lengkap dengan kotak pencarian cepat, filter status/jenis, tombol **+ Tambah** di header, daftar pilih produk berbatas tinggi pada Promo, serta pop-up **Riwayat Pesanan** pada Kontak pembeli.
- **Setting Toko bergaya Google Settings responsif (`2766732`):**
  - Memisahkan tab Setting Toko ke [ShopSettings.tsx](app/(dashboard)/toko/ShopSettings.tsx) dalam 5 kartu bersekat (**Profil & Identitas Toko**, **Kontak Toko**, **Metode Pembayaran**, **Pengiriman & Pengambilan**, dan **Keamanan Akun**), memakai toggle switch untuk pembayaran & pengiriman, pratinjau logo/QRIS, banner **Status Kesiapan Checkout** real-time, serta bilah simpan lengket (*sticky save bar*) dengan deteksi perubahan dan tombol **Batalkan**.
  - Responsif penuh: 2 kolom di desktop (`> 1080px`: rail navigasi kategori sticky `240px` + kartu fluid penuh) dan menyatu menjadi 1 kolom dengan pill navigasi horizontal di tablet/ponsel (`<= 1080px`).
- **Estimasi Kebutuhan Penjualan (14 Hari) di tab Penjualan & batas 10 baris mutasi (`adb86e0`):**
  - Memindahkan **Estimasi Kebutuhan Penjualan (14 Hari)** dari `/toko/inventaris` ke `/toko/penjualan` lewat [SalesForecast.tsx](app/(dashboard)/toko/penjualan/SalesForecast.tsx) dan [penjualan/page.tsx](app/(dashboard)/toko/penjualan/page.tsx) (termasuk filter *Hanya stok menipis* dan pemilih *Target hari stok*).
  - Menambahkan tombol **Buat PO** di kolom Aksi per produk pada estimasi yang langsung mengarah ke `/toko/pembelian?newPo=1&productId=...&qty=...` dan otomatis membuka serta mengisi pop-up **Buat Purchase Order** di [pembelian/page.tsx](app/(dashboard)/toko/pembelian/page.tsx) (produk, jumlah saran tambah, satuan, harga satuan, vendor default, dan referensi).
  - Membatasi tampilan **Mutasi Stok Terbaru** di [inventaris/page.tsx](app/(dashboard)/toko/inventaris/page.tsx) dan **Daftar Pesanan** di [SellerOrders.tsx](app/(dashboard)/toko/penjualan/SellerOrders.tsx) maksimal **10 baris per halaman** dengan navigasi *Sebelumnya / Berikutnya* bila data lebih dari 10.
- **Verifikasi:** `toko.module.css` disimpan UTF-8 tanpa BOM; `tsc --noEmit` lulus; ESLint pada semua berkas yang diubah lulus (0 error, 0 warning); 42/42 tes unit lulus; `npx next build --webpack` lulus.

---

## 2026-12-02 — Navigasi dan saringan katalog pembeli

- **Menu:** "Belanja" dan "Makanan" digabung jadi **Produk** di navbar, kotak Beranda, dan Footer. Tombol Semua/Produk/Makanan/Jasa di bawah judul katalog dihapus.
- **Saringan katalog** ([BuyerCatalog.tsx](components/marketplace/BuyerCatalog.tsx)) pindah dari samping ke atas halaman. Kotak "Cari nama" dihapus (pencarian lewat navbar; kata kunci tampil di jumlah hasil). Kategori diambil dari daftar `kategori` aktif sesuai jenis, bukan dari item yang ada. Dropdown Area dihapus karena di ponsel menutupi layar. Halaman katalog kini punya satu baris alat: tombol **Saring** (dengan jumlah saringan aktif), pilihan urutan, dan jumlah hasil. Saringan aktif tampil sebagai chip yang bisa dihapus satu per satu, plus "Hapus semua". Panel saringan tersembunyi sampai Saring diklik: laci dari kanan di desktop, pop-up dari bawah di ponsel. Panel berisi chip Kategori, Area, dan Pembayaran, tombol tutup, Esc menutup, scroll halaman dikunci, dan tombol **Reset** serta **Tampilkan N hasil**.
- **Pintasan Beranda** ([page.tsx](app/(public)/page.tsx)): tetap satu baris. Kiri: Produk, Jasa, Toko warga dengan jumlah isinya (Ojek sudah ada di kartu "Butuh ojek?"). Setelah garis pemisah: 6 kategori dengan item terbanyak beserta jumlahnya. Di ponsel baris digeser ke samping.
- **Beranda ponsel disamakan dengan desktop:** menu Beranda/Produk/Jasa/Ojek/Toko warga tetap tampil di ponsel sebagai baris geser di bawah pencarian, plus **Toko Saya** / **Panel admin** sesuai role (sebelumnya hilang di ponsel). Produk, Jasa, dan Tentang di Beranda jadi baris geser seperti Toko warga, bukan tumpukan. Footer ponsel memakai 3 kolom. Tinggi Beranda ponsel turun dari sekitar 4.845 px ke 2.467 px; desktop tidak berubah.
- **Audit UX ponsel (375 px):** tautan menu di ponsel kini setinggi 44 px agar mudah disentuh. Urutan judul diperbaiki di katalog dan profil toko dengan judul `h2` tersembunyi untuk pembaca layar (kelas `.srOnly`). "Produk/Jasa lain untukmu" di halaman detail jadi baris geser di ponsel, tinggi halaman produk turun dari sekitar 3.153 px ke 2.526 px. Tidak ada scroll ke samping di semua halaman pembeli.
- **Error 400 di halaman detail:** kueri ulasan ([reviews.ts](lib/firestore/reviews.ts)) memakai `orderBy('createdAt')` yang butuh indeks gabungan yang tidak ada, jadi satu permintaan selalu gagal sebelum cadangannya jalan. Kini langsung memakai kueri tanpa `orderBy` dan diurutkan di klien, jadi tidak perlu indeks baru atau deploy.
- **Saringan Pembayaran:** QRIS dan COD (bayar di tempat, `payment_cash`), dari pengaturan toko. QRIS hanya dihitung bila gambar QRIS ada. Hanya tampil bila ada produk; jasa tidak punya checkout.
- **Area:** Banjarsari Tengah, Utara, Barat, dan Selatan dihapus dari [areas.ts](lib/marketplace/areas.ts) dan `firestore.rules`; tersisa CIBODAS, CIJELEREUN, PALNUNJUK. Saringan Area katalog dan saringan Dusun di `/admin/umkm` (atas permintaan pemilik) hanya menawarkan area resmi. Toko lama yang memakai area itu tetap tersimpan, tetapi tidak muncul di saringan Area sampai areanya diganti.

---

## 2026-12-02 — Pengecekan sesi tiap 5 menit (sebelumnya 30 detik)

Bagian dari penelusuran lonjakan read. Tiap pengecekan sesi membaca 1 dokumen `users/{uid}`, jadi interval 30 detik memakan 120 read/jam per tab login yang terlihat; kini 12 read/jam.

- [context/AuthContext.tsx](context/AuthContext.tsx): interval `30_000` → `300_000`. Pengecekan langsung saat tab kembali terlihat dan setelah login, logout, atau aksi akun (`ACCOUNT_EVENT`) tetap ada.
- **Dampak:** keamanan tidak berubah. API server membaca role dari `users/{uid}` di tiap request, dan Rules memakai claim token yang diperbarui sendiri saat kedaluwarsa. Yang terasa: seller yang baru disetujui melihat menu Toko paling lama 5 menit kemudian, kecuali pindah tab atau muat ulang. [RINGKASAN_PROJECT.md](RINGKASAN_PROJECT.md) dan [docs/uat-nonprod.md](docs/uat-nonprod.md) (A7) disesuaikan.

---

## 2026-12-02 — Cache analitik `/admin` bertahan saat muat ulang (sessionStorage)

Diminta pemilik setelah tinjauan keamanan. Sebelumnya cache analitik hanya di memori, jadi F5 di `/admin` membaca ulang sampai 1.000 event.

- **Salinan per tab** ([lib/firestore/analytics-storage.ts](lib/firestore/analytics-storage.ts)): event, kursor, dan waktu baca terakhir disalin ke `sessionStorage` setelah tiap pembacaan. Muat ulang di tab yang sama langsung memakai salinan itu dan hanya meminta event baru sesuai jadwal 60 detik. Tab baru tetap memuat penuh sekali; salinan hilang saat tab ditutup.
- **Pengaman:**
  - Salinan terikat ke UID superadmin dan nomor versi; milik akun lain atau versi lama dibuang. `subscribeAnalytics` kini menerima UID dari dasbor.
  - `clearAnalyticsCache()` dipanggil saat logout dan saat akun yang login berganti atau sesi berakhir ([context/AuthContext.tsx](context/AuthContext.tsx)). Hasil baca yang selesai setelah akun berganti tidak disimpan.
  - Isi dianggap tidak tepercaya: bentuk tiap event diperiksa saat dimuat, dan salinan yang rusak atau diubah dibuang sehingga dasbor membaca ulang dari Firestore. Kalau penyimpanan penuh atau diblokir, dasbor tetap jalan dengan cache memori.
- **Verifikasi:** 4 tes unit baru (muat ulang tanpa baca ulang, salinan akun lain diabaikan, salinan rusak dibuang, logout menghapus), total 42 lulus. Di browser (nonprod, superadmin): salinan 11 event sekitar 3 KB tersimpan dengan UID; setelah F5, **0** permintaan ke `analytics_events` dan kartu tetap menampilkan 11 event.

**Lint donut chart:** `UMKMPieChart` di [app/(dashboard)/admin/page.tsx](app/(dashboard)/admin/page.tsx) tidak lagi mengubah variabel `accumulatedPercent` selama render (`react-hooks/immutability`); awal tiap segmen dihitung dari jumlah segmen sebelumnya. Hasil lint halaman itu tinggal 1 peringatan `<img>` (gambar Base64).

**Label donut:** angka di tengah donut "UMKM Terpopuler" kini berlabel **Total Interaksi** (sebelumnya "Total Klik"), karena yang dihitung adalah lihat profil toko, klik WhatsApp, klik marketplace, dan bagikan; lihat profil bukan klik.

---

## 2026-12-02 — Item populer `/admin` dari cache katalog

Diminta pemilik (pengecualian `/admin`). Kartu "Produk / Jasa Paling Populer" sebelumnya membaca **semua** produk, jasa, dan toko (termasuk nonaktif) dari browser setiap kali dasbor dibuka.

- **Endpoint baru** `GET /api/catalog/popular` ([app/api/catalog/popular/route.ts](app/api/catalog/popular/route.ts)) memakai cache katalog server yang juga dipakai halaman publik, lalu menyusun maksimal 6 produk dan 6 jasa paling sering diklik ([lib/marketplace/popular-items.ts](lib/marketplace/popular-items.ts)). Hanya item aktif milik **toko aktif**; produk dari toko nonaktif tidak lagi tampil. Gambar Base64 seluruh katalog tidak lagi dikirim ke browser.
- **Batasan yang disetujui pemilik:** angka klik bisa tertinggal sampai batas cache katalog (15 menit), karena klik sengaja tidak membuang cache. Perubahan produk/jasa/toko tetap langsung memperbarui daftar. Angka klik di `/admin/umkm/[id]` tetap dibaca langsung.
- **Verifikasi:** tes unit baru [tests/unit/popular-items.test.ts](tests/unit/popular-items.test.ts), total 38 lulus. Di browser (nonprod, superadmin): kartu menampilkan 6 item dengan nama toko dan angka klik, filter Jasa menampilkan 4 jasa aktif, satu-satunya permintaan `/api/catalog/data` di dasbor adalah analytics, tanpa error di console.

---

## 2026-12-02 — Cache agregat `/admin/umkm`

Diminta pemilik (pengecualian `/admin`). Setiap kali `/admin/umkm` dibuka, `shopAggregates` membaca semua produk aktif, jasa aktif, toko aktif, dan pesanan 30 hari.

- **Cache server 5 menit** (`cachedShopAggregates` di [lib/server/admin-monitoring.ts](lib/server/admin-monitoring.ts)), dipakai oleh `GET /api/admin/umkm`. Cache dibuang begitu penanda versi katalog berubah (`refreshCatalog`), yaitu saat produk/jasa/toko diubah lewat endpoint mana pun. Pesanan baru baru terlihat setelah paling lama 5 menit. Cache berlaku per instance server; permintaan yang gagal tidak disimpan.
- **Pemilik baru membuang cache:** terima undangan pemilik (`/api/account/owner-invites`, aksi `accept`) dan setujui pengajuan seller (`/api/admin/seller-applications/[uid]/approve`) kini memanggil `refreshCatalog()`, karena kesiapan checkout memeriksa pemilik. Persetujuan pengajuan juga bisa membuat toko baru, jadi katalog publik ikut diperbarui; sebelumnya toko baru baru muncul setelah cache katalog 15 menit habis.
- Daftar toko (`getAllBisnis`) dan ringkasan undangan pemilik tetap dibaca langsung tiap kali halaman dibuka.
- **Verifikasi:** tes baru di [tests/server/admin-monitoring.test.ts](tests/server/admin-monitoring.test.ts) (cache dipakai ulang, dibuang saat versi berubah dan setelah 5 menit); tes server admin-monitoring, owner-invites, dan seller-applications 63/63 lulus. Di browser (nonprod, superadmin): muat ulang `/admin/umkm` menurunkan respons agregat dari sekitar 1,2 detik menjadi sekitar 0,4 detik dengan kolom transaksi dan kesiapan tetap terisi, tanpa error di console.

---

## 2026-12-02 — Cache analitik `/admin` per tab

Diminta pemilik (pengecualian `/admin`) untuk mengurangi baca Firestore: sebelumnya setiap kali dashboard dibuka, sampai 1.000 event `analytics_events` dibaca ulang.

- **Cache di memori tab** ([lib/firestore/analytics.ts](lib/firestore/analytics.ts)): event, kursor, dan waktu baca terakhir disimpan di modul, bukan di komponen. Kembali ke `/admin` langsung menampilkan data itu dan hanya meminta event baru sejak kursor, paling cepat 60 detik setelah pembacaan terakhir. Pembacaan yang sedang berjalan dipakai bersama, sehingga pemasangan ganda React Strict Mode di dev tidak membaca dua kali. Muat ulang halaman (F5) tetap memuat penuh.
- **Sidebar admin memakai `Link`** ([app/(dashboard)/admin/layout.tsx](app/(dashboard)/admin/layout.tsx)): sebelumnya `<a>` biasa sejak commit awal, sehingga setiap klik menu memuat ulang seluruh halaman dan cache ikut hilang.
- **Verifikasi:** 2 tes unit baru (kembali ke dashboard tanpa baca ulang; dua pelanggan berbagi satu pembacaan), total 37 lulus. Di browser (nonprod, superadmin): `/admin` → Kategori → Dashboard membuat **0** permintaan ke `analytics_events`, dashboard tetap menampilkan datanya, tanpa error di console.

---

## 2026-12-02 — Tren aktivitas 7/30/90 hari dan TTL `analytics_events`

Diminta pemilik (pengecualian `/admin`) setelah lonjakan baca Firestore sekitar 15 ribu per jam.

- **Tren Aktivitas di `/admin`:** pilihan "Harian (30 hari) / Bulanan (12 bulan)" diganti tombol **7 / 30 / 90 hari**, sama seperti Transaksi. `aggregateEvents` kini menghasilkan tren harian 90 hari (`TREND_DAYS`); `monthlyStats` dihapus ([lib/firestore/analytics.ts](lib/firestore/analytics.ts)). Tren tetap dihitung dari paling banyak 1.000 event terbaru.
- **TTL:** setiap event baru menyimpan `expireAt` = waktu kirim + 90 hari. Kebijakan TTL pada `analytics_events.expireAt` dicatat di [firestore.indexes.json](firestore.indexes.json) (`fieldOverrides`, tanpa indeks), sehingga Firestore menghapus event setelah 90 hari, biasanya dalam 24 jam setelah lewat tanggal itu. Event lama tanpa `expireAt` tidak ikut terhapus; hapus manual bila perlu. Masa simpan tidak boleh lebih pendek dari rentang 90 hari di dasbor dan metrik Ojek.
- **Deploy TTL belum aktif:** `firebase deploy --only firestore:indexes --project palugada-nonprod` ditolak (403, *billing disabled*); TTL Firestore butuh paket Blaze. Prod akan memakai Blaze, jadi TTL dipasang saat rilis prod lewat langkah deploy indeks di [docs/release-checklist.md](docs/release-checklist.md). Sampai saat itu `expireAt` tetap tersimpan tetapi event tidak dihapus otomatis.
- **Dicek di browser:** tombol 7/30/90 hari di Tren Aktivitas mengubah rentang grafik (7 hari: 26 Nov–2 Des), tanpa error di console.

---

## 2026-12-02 — Manajemen Rantai Pasok (ERP Odoo: Inventaris, Pembelian & Replenishment)

Memperluas modul inventaris seller (`/toko`) mengikuti pola ERP Odoo tanpa mengubah `/admin` atau membuat koleksi baru di luar skema yang ada.

- **Navigasi `/toko`:** menu `Inventaris` diperluas menjadi grup **Manajemen Rantai Pasok** dengan 2 submenu: **Inventaris** (`/toko/inventaris`) dan **Pembelian** (`/toko/pembelian`). Tautan pembelian di `/toko/keuangan` kini mengarah ke `/toko/pembelian`.
- **Modul Inventaris (`/toko/inventaris`):**
  - Mendukung 3 kategori barang: **Bahan Mentah (`raw_material`)**, **Barang Setengah Jadi (`semi_finished`)**, dan **Barang Jadi (`finished_goods`)** lewat perluasan `materials` dan `produk` ([lib/marketplace/inventory.ts](lib/marketplace/inventory.ts), [lib/server/inventory.ts](lib/server/inventory.ts)).
  - Tambah & Edit barang lewat pop-up: Nama barang, kategori barang, satuan (dengan saran `kg`, `lembar`, `pcs`, dll.), jumlah awal opsional (dicatat sebagai mutasi `initial`), harga satuan/beli opsional, harga jual opsional, dan gambar WebP Base64 opsional (batas body `seller-inventory` dinaikkan ke 850 KB).
  - Penyesuaian stok manual ber-alasan, arsip barang non-katalog, estimasi kebutuhan penjualan 14 hari (tetap dipertahankan), dan riwayat mutasi stok.
- **Integrasi Barang Jadi ↔ Menu Produk (`/toko?tab=produk`):**
  - Semua `produk` katalog otomatis tampil di Inventaris sebagai `Finished Goods`.
  - `Finished Goods` baru dari Inventaris awalnya tersimpan internal (`product_id: null`). Di menu **Produk**, seller memilih mana yang ingin ditampilkan ke katalog (`from_material_id` di [lib/server/seller-workspace.ts](lib/server/seller-workspace.ts)); stok, satuan, harga modal privat, dan aturan replenishment berpindah atomik ke `produk` sebagai satu sumber kebenaran.
- **Modul Pembelian & Replenishment (`/toko/pembelian`):**
  - **Purchase Order multi-item (2 tahap):** 1 PO dari 1 vendor dapat memuat banyak baris barang (dari Inventaris dengan harga satuan otomatis terisi, atau buat barang baru langsung di baris PO yang otomatis masuk Inventaris berstok 0). Tahap `menunggu` → **Terima Barang** (menambah stok semua baris + mencatat kas keluar ke `ledger_entries`) atau **Batalkan** dengan alasan.
  - **Replenishment semi-otomatis (semua tipe barang):** pengaturan per barang (aktif/nonaktif, batas minimum `min_stock`, jumlah pesan tetap `reorder_qty`, vendor default). Daftar rekomendasi menampilkan barang `stok <= min_stock` beserta **info tambahan estimasi penjualan 14 hari** dan tombol buat PO per item atau gabung otomatis per vendor (`create_replenishment_pos`).
- **Firestore Rules:** field baru pada `produk` (`unit`, `material_id`, `replenishment_enabled`, `reorder_qty`, `default_vendor_id`) dikunci hanya lewat server ([firestore.rules](firestore.rules)). Tidak ada indeks komposit baru.
- **Verifikasi:** `tsc --noEmit`, ESLint pada semua berkas yang diubah (0 error, 0 warning), `npm run build` (rute `/toko/inventaris` & `/toko/pembelian` terkompilasi), dan 35 tes unit lulus.
- **Perbaikan penerimaan PO (2026-12-02):** bila Barang Jadi dipajang ke katalog setelah PO dibuat, `receive` kini menambah stok ke `produk` tertaut (bukan ke `materials` yang sudah tidak dipakai) dan mencatat mutasinya ke produk itu. Jumlah terima desimal untuk barang tersebut ditolak dengan pesan untuk membuat ulang PO. Tes baru di [tests/server/inventory-erp.test.ts](tests/server/inventory-erp.test.ts).
- **Tes emulator & deploy (2026-12-02, dijalankan dari host lain dengan Java 25):** `tests/rules` 59/59 lulus dan `tests/server/inventory-erp.test.ts` 6/6 lulus. Percobaan pertama sempat gagal karena hook timeout 10 detik saat emulator baru menyala; lulus setelah diulang dengan `--hookTimeout 60000`. `firestore.rules` di-deploy ke `palugada-nonprod`: CLI melaporkan isinya sudah sama dengan versi aktif (kemungkinan sudah di-deploy sebelumnya), lalu merilisnya, sehingga field inventaris/replenishment di `produk` sudah terkunci di nonprod. Prod (`ecommerce-banjarsari`) belum di-deploy.

---

## 2026-12-01 — Perapian tampilan panel dan pop-up Ojek

Diminta pemilik setelah Fase 7. Hanya tampilan; logika server, Rules, dan data tidak berubah.

- **Emoji diganti ikon.** Komponen baru [components/shared/Icon.tsx](components/shared/Icon.tsx) membungkus ikon `lucide-react` (dekoratif, `aria-hidden`, sejajar teks). Dipakai di semua halaman `/admin` (UMKM, detail toko, tambah/edit/import produk, jasa, UMKM, kategori, SEO, ulasan, dashboard) dan [MapSelector](components/shared/MapSelector.tsx). Emoji ikon kategori tetap, karena itu data yang diisi admin.
- **Tombol panel kembali bergaya.** Reset `a` dan `button` di [theme-dashboard.css](app/styles/theme-dashboard.css) kini ditulis `:where(.theo-theme a)` dan `:where(.theo-theme button)` (bobot nol). Sebelumnya reset itu mengalahkan kelas CSS Module, sehingga latar, garis, dan padding tombol seperti `.btnPrimary`, `.btnSecondary`, dan `.kebab` hilang.
- **Warna tombol utama.** Tombol utama panel (`.btnPrimary` di form, import, UMKM, dan kategori; `.btn-primary` tema; `.primaryBtn` di `/toko`) sekarang `--color-primary` #05472B dengan teks putih. Saat disorot warnanya `--color-dark` #013020, menggantikan latar `--color-accent` #CDFF00 dan hover #d6ff2e. Aksen #CDFF00 masih dipakai untuk titik logo, animasi loading, dan badge.
- **Jarak antarbagian.** `umkm.module.css` dan `kategori.module.css` diawali BOM UTF-8, sehingga aturan pertama di file itu (`.page` dengan `gap: 20px`) tidak pernah cocok di browser. BOM sudah dibuang. Tabel UMKM mendapat padding sel yang lebih lega, lebar minimum kolom Pemilik dan Kesiapan checkout, serta tombol header yang bisa turun baris. Tautan kembali di detail toko juga diberi jarak.
- **Kesiapan checkout per poin.** Di `/admin/umkm`, badge menjadi "Belum siap · N" dan kekurangannya tampil satu per baris dengan ikon X. Labelnya memakai `READINESS_SHORT_LABELS` yang lebih pendek ([admin-metrics.ts](lib/marketplace/admin-metrics.ts)). Halaman detail toko tetap memakai `READINESS_LABELS`.
- **Ojek lewat pop-up.** Di `/admin/marketplace`, Direktori Ojek menjadi tabel (Nama + deskripsi, Jam operasional, WhatsApp, Status, ikon Edit/Hapus) dengan tombol **+ Tambah Ojek**.
  - Tambah dan Edit memakai satu pop-up yang bisa ditutup dengan Esc, Batal, atau klik di luar.
  - Kalau simpan gagal, isian dan pesan error tetap di pop-up.
  - Setelah berhasil, muncul notifikasi selama 3 detik.
  - Hapus memakai pop-up konfirmasi, bukan `window.confirm`.
  - Endpoint Ojek tidak berubah.
- Ikon dropzone Import Produk sebelumnya hanya teks "xls", sekarang ikon.
- Tampilan dicek di browser: Ojek di `localhost:3000` (nonprod, hanya dilihat), halaman lain di emulator. `tsc` dan `next build` lolos. Jumlah lint di folder admin sama dengan sebelum perubahan.

---

## 2026-12-01 — Monitoring transaksi dan detail UMKM superadmin

Rencana: [docs/plans/admin-transaksi-umkm-detail.md](docs/plans/admin-transaksi-umkm-detail.md).

- `/admin` membuka dengan angka transaksi 7/30/90 hari WIB: pesanan, GMV, batal/kedaluwarsa, seller aktif, dan tren harian ([lib/server/admin-monitoring.ts](lib/server/admin-monitoring.ts), `GET /api/admin/monitoring`). GMV hanya pesanan lunas yang tidak batal, `max(0, subtotal − diskon)`, tanpa ongkir. Pesanan demo ikut dihitung. Analitik pengunjung pindah ke bagian "Minat pengunjung" di bawahnya.
- `/admin/umkm` mendapat kolom Pesanan & GMV 30 hari, Kesiapan checkout (dengan daftar kekurangan), dan Produk/Jasa aktif, plus tombol Import Produk dan Import Jasa. Nama toko menuju halaman detail.
- Halaman baru `/admin/umkm/[id]`: ringkasan toko, tab Produk (harga, status, total klik, terjual 30 hari dari pesanan selesai) dan tab Jasa. Respons tidak memuat stok, harga modal, atau gambar QRIS. Superadmin hanya melihat pesanan dan GMV per toko; pengeluaran dan laba tetap privat milik seller.
- **Toko berpemilik dikelola seller.** Rules: superadmin hanya menulis katalog toko tanpa pemilik, kecuali field `seo`, dan tidak bisa menghapus toko berpemilik. Superadmin menonaktifkan produk/jasa toko berpemilik dengan alasan 5–500 karakter lewat `POST /api/admin/umkm/{id}/deactivate`. Item mendapat `admin_lock {reason, at}`. Seller melihat alasannya di Toko Saya dan tidak bisa mengaktifkan, mengarsipkan, atau menghapus item itu sampai superadmin memakai "Buka kunci" (`/unlock`, item tetap nonaktif). Audit: `admin.{produk,jasa}.deactivate` dan `.unlock`.
- Menu Produk dan Jasa di sidebar superadmin dihapus. `/admin/produk` dan `/admin/jasa` redirect ke `/admin/umkm`. Form tambah membaca `?business=` dan hanya menawarkan toko tanpa pemilik. Form edit menolak item toko berpemilik. Import menolak baris untuk toko berpemilik.
- Rules baru di-deploy ke `palugada-nonprod` dan lulus UAT nonprod ([hasil](docs/uat-nonprod.md#monitoring-transaksi-dan-detail-umkm-1-desember-2026)). Prod belum.
- Tes baru: rules (toko berpemilik, `admin_lock`, hapus toko), server (metrik, agregat toko, detail toko, nonaktifkan/buka kunci, kunci di sisi seller), dan unit (fungsi metrik).

---

## 2026-12-01 — UAT Fase 8a dan halaman Ojek superadmin

- Fase 8a lulus UAT di `palugada-nonprod` ([hasil](docs/uat-nonprod.md#fase-8a-1-desember-2026)). Modal Tetapkan penjual kini bisa di-scroll di layar pendek, dan kolom konfirmasi nama toko setinggi 40 px.
- `/admin/marketplace` menjadi halaman Ojek: pemilih jam dan hari menggantikan jam operasional yang diketik bebas, klik "Chat pengemudi" dicatat sebagai `OJEK_CHAT_CLICK` (ID pengemudi saja, tanpa nomor), dan ringkasan menampilkan klik, pengunjung, pengemudi tampil/tersembunyi, tren harian, serta pengemudi teratas. Metrik marketplace yang tidak dipakai dibuang. Indeks baru `analytics_events` (`event_type` + `createdAt`).
- Simpan dan hapus Ojek di admin memanggil `refreshCatalog()`, jadi `/ojek` langsung berubah. Direktori Ojek lulus UAT nonprod.
- Superadmin mendapat tautan Panel admin di navbar pembeli.

---

## 2026-11-29 — Fase 8a, Admin SDK tanpa kunci, siap rilis

- Fase 8a: [lib/server/owner-invites.ts](lib/server/owner-invites.ts) dengan endpoint [admin](app/api/admin/owner-invites/route.ts) dan [akun](app/api/account/owner-invites/route.ts). Superadmin memeriksa akun lewat email, mengonfirmasi dengan mengetik ulang nama toko, dan bisa membatalkan; pemilik akun menerima dalam 7 hari. Terima berjalan dalam satu transaksi dan mencatat `business.assign_owner`; buat, batal, tolak, dan kedaluwarsa juga diaudit. 29 tes server baru dan 1 tes rules.
- Aturan satu seller satu toko dipisah menjadi `assertSellerCandidate`, `assertUnownedBusiness`, dan `writeOwnership`, dipakai approve dan undangan.
- [lib/server/admin.ts](lib/server/admin.ts): produksi tanpa kunci memakai identitas server (ADC) dengan pengaman project.
- Detail produk menampilkan pengiriman dan pembayaran toko; kartu Alamat pengantaran di Profil.
- Cache daftar katalog 15 menit (sebelumnya 5).
- [docs/release-checklist.md](docs/release-checklist.md): langkah rilis prod, verifikasi, dan rollback.

---

## Status saat ini (diperbarui 2026-12-01)

| Fase | Status |
|---|---|
| Fase 0–2 | Selesai. Rules dan indeks aktif di nonprod, alur pengajuan sudah dicoba di browser. Menautkan UMKM lama dikerjakan di Fase 8a. |
| Fase 3–5 | Selesai dan lulus UAT nonprod, kecuali jasa seller dan reset password yang tidak termasuk UAT. Sejak 29 November, detail produk menampilkan ambil/antar dan pembayaran toko, dan alamat juga dikelola di Profil. |
| Fase 6–7 | Kode lengkap. Alur utama lulus UAT nonprod; tambahan 25 November (dasar estimasi, tanggal dan referensi pembelian, koreksi pengeluaran, dashboard `/toko`) lulus UAT nonprod, kecuali estimasi dengan penjualan. |
| Fase 8 | Selesai. Halaman Ojek superadmin lulus UAT nonprod 1 Desember. Monitoring transaksi dan detail UMKM superadmin lulus UAT nonprod 1 Desember; menu Produk dan Jasa lama dipangkas. |
| Fase 8a | Kode dan tes 29 November, lulus UAT nonprod 1 Desember. |
| Fase 9 | Sebagian. Uji ponsel dan UAT selesai. Baca katalog sudah dihemat. Admin SDK tanpa kunci selesai di kode. IAM, scheduler, dan rilis prod belum; lihat [checklist rilis](docs/release-checklist.md). |

Fase 0–8a, tampilan baru pembeli dan toko, penghematan baca analitik dan katalog, serta Admin SDK tanpa kunci ada di `main`. Prod (`ecommerce-banjarsari`) belum disentuh.

**Yang masih perlu dilakukan**

1. Ganti password akun admin lama di prod, karena pernah terkirim ke browser. Belum ada catatan bahwa ini sudah dilakukan.
2. Setelah rilis prod, pasang job scheduler dengan `scripts/setup-expire-scheduler.ps1 -Apply`. Pesanan tunai belum punya tenggat otomatis.
3. Tautkan UMKM lama ke pemiliknya lewat Tetapkan penjual (Fase 8a). Katalog toko yang sudah berpemilik otomatis dikelola seller.
4. Paginasi query katalog bila biaya baca mulai terasa (pemilik siap membayar baca tambahan). Daftar pesanan masih dibatasi 50 terbaru.
5. Cek estimasi dengan penjualan di nonprod mulai 26 November (H6).
6. Rilis prod ke Firebase App Hosting (K2) mengikuti [checklist rilis](docs/release-checklist.md): role IAM untuk Admin SDK tanpa kunci, backup, rules dan indeks, migrasi, dan aplikasi dalam satu rilis.
7. Uji login Google, persetujuan pengajuan ber-area, jasa seller, reset password, kategori, dan SEO di nonprod.
8. Coba tampilan baru toko, dashboard admin, dan cache katalog di nonprod. Ketiganya baru dicoba di emulator.

---

## 2026-11-29 — Skrip scheduler pesanan kedaluwarsa

**Keputusan pemilik:** scheduler jalan tiap jam. Sekali sehari hanya menghemat sekitar 95 baca per hari, tetapi stok pesanan yang lewat tenggat bisa tertahan hampir sehari.

- `scripts/setup-expire-scheduler.ps1` membuat atau memperbarui job Cloud Scheduler `expire-orders` di `ecommerce-banjarsari` (`asia-southeast2`, `0 * * * *` WIB) yang memanggil `GET /api/maintenance/expire-orders` dengan `CRON_SECRET`. Tanpa `-Apply` hanya menampilkan rencana. Skrip menolak jalan bila endpoint belum menjawab 401, jadi baru bisa dipakai setelah rilis prod.
- **Keputusan pemilik:** prod di-hosting di Firebase App Hosting (K2), dan scheduler hanya dipasang di prod sebagai langkah terakhir rilis, tidak di nonprod.
- Endpoint dicoba sekali ke nonprod dengan `CRON_SECRET` sementara, yang langsung dihapus dari `.env.local`: 200 `{"expired":0,"skipped":0}`, dan 401 tanpa token. Kode aplikasi tidak berubah.

## 2026-11-25 — Pembacaan katalog dihemat

Sebelumnya setiap kunjungan ke beranda, `/katalog`, `/bisnis`, dan `/ojek` membaca seluruh data aktif. Sekarang jumlah baca tidak lagi mengikuti jumlah pengunjung.

- Query katalog di server dipakai ulang sampai 5 menit (`lib/firestore/catalog-cache.ts`); permintaan bersamaan digabung. Halaman detail menyimpan dokumennya hanya 5 detik supaya harga dan stok tetap baru.
- Perubahan lewat `/api/catalog/data`, API seller, dan inventaris langsung membuang cache (`refreshCatalog` di `catalog-version.ts`). Pesanan, persetujuan pengajuan, dan data Ojek dari panel admin terlihat di daftar paling lama 5 menit. Keranjang dan checkout tetap memeriksa stok langsung.
- Kalau kuota habis atau Firestore terganggu, daftar memakai data terakhir (maksimal 24 jam) dan mencoba lagi tiap 30 detik.
- Halaman login mengambil dua angka dari `GET /api/catalog/stats`, tidak lagi membaca seluruh toko dan kategori dari browser. Penghitung klik dan suka tidak lagi membaca dokumen sebelum menambah angka.
- **Batas:** cache ada di memori tiap instance server, jadi instance baru memuat sekali. Pembuangan langsung antar-instance bergantung pada cache Next milik hosting; tanpa itu berlaku batas 5 menit. Satu instance yang terus ramai membaca paling banyak 288 kali seluruh katalog per hari, sehingga 50 ribu baca mulai terlampaui di sekitar 170 dokumen aktif. Query dari browser lewat `/api/catalog/data` tidak memakai cache.
- 119 tes lulus (49 rules, 51 server, 19 unit), TypeScript dan build lulus. Di emulator, 15 kunjungan ulang menghasilkan 0 baca, satu perubahan menghasilkan tepat satu muat ulang, dan halaman tetap tampil saat Firestore dimatikan. Pembuangan dari endpoint Edge dan Node juga dicoba di build produksi lewat aplikasi kecil terpisah. Rules, indeks, dan kode admin tidak berubah.

## 2026-11-25 — Pembacaan analitik dashboard admin dihemat

Kuota baca gratis nonprod (50 ribu per hari) habis sekitar pukul 20.16 WIB; katalog dan dashboard ditolak dengan status 429.

**Penyebab:** `c80195f` memindahkan akses Firestore dari client SDK ke endpoint server. Pengganti `onSnapshot` di sana menjalankan ulang seluruh query (sampai 1.000 event) tiap 60 detik, termasuk saat tab tersembunyi, sedangkan listener SDK hanya membaca dokumen yang berubah. Satu tab `/admin` yang terbuka bisa memakai sampai 60 ribu baca per jam. Pembagian pemakaian hari itu diperkirakan dari grafik dan log: sekitar 28 ribu setelah pukul 19.00 cocok dengan tab admin, sisanya UAT dan pemakaian lain.


- `subscribeAnalytics` memuat penuh sekali, lalu hanya meminta event sejak `createdAt` terakhir (`>=`). Pembacaan berhenti saat tab tersembunyi dan langsung jalan saat tab dibuka lagi. Tanpa event baru, biayanya sekitar satu baca per menit.
- `lib/firestore/wire.ts` menerima filter `>=`; operator lain ditolak dengan 400. `onSnapshot` di `lib/firestore/client.ts` dihapus karena tidak dipakai lagi.
- Event yang ditulis dengan `createdAt` mundur baru muncul setelah halaman dimuat ulang. Event dari aplikasi selalu memakai waktu server.
- 111 tes lulus (49 rules, 51 server, 11 unit). Dashboard dicoba di Firebase Emulator. Kode halaman `/admin`, login, rules, dan indeks tidak berubah.

## 2026-11-25 — Tampilan toko seller mengikuti panel admin

**Keputusan pemilik:** tampilan `/toko` dibuat mirip dashboard admin. Menggantikan pembekuan tampilan seller di entri bawah; fungsi seller tetap dan `/admin` tidak diubah.

- `/toko` memakai sidebar seperti admin (laci di ponsel) dengan penanda menu aktif, Laman User, dan Keluar. Tab Produk, Jasa, dan Setting Toko menjadi menu dengan alamat `/toko?tab=`.
- Ringkasan memakai empat kartu angka, grafik garis tren penjualan, dan bilah keuangan. Sumber angkanya sama.
- Produk, jasa, penjualan, promo, kontak, inventaris, dan buku besar tampil sebagai tabel dengan label status; di ponsel tiap baris menjadi tumpukan.
- `OrderWorkspace` diganti `toko/penjualan/SellerOrders.tsx` tanpa cabang pembeli yang tidak terpakai. Label status pindah ke `lib/marketplace/order-labels.ts`.
- 105 tes, TypeScript, ESLint berkas toko, dan build lulus. Pindah menu, edit produk, promo, dan pesanan tunai sampai selesai dicoba di browser dengan Firebase Emulator, termasuk 390 px. API, rules, dan data tidak berubah.

## 2026-11-25 — Tampilan baru sisi pembeli

**Keputusan pemilik:** hanya sisi pembeli yang boleh berubah. Tampilan dan fungsi seller (`/toko`) dan superadmin (`/admin`) tidak boleh diubah.

- Beranda, katalog, detail produk/jasa, toko warga, Ojek, keranjang, pesanan, profil, login, dan daftar memakai gaya toko online: kepala hijau dengan lidah tenda kios, kartu produk rapat, dan bilah beli yang menempel di ponsel. Warna tetap dari palet.
- Navbar memakai logo `app/icon.png` (versi 144 px di `public/logo-palugada.webp`) dan lencana jumlah keranjang. Menu akun menaut ke Toko Saya atau Panel admin sesuai role.
- Keranjang dan pesanan menampilkan langkah belanja, pilihan bayar/terima berbentuk kartu, tab status, dan garis kemajuan. Rincian pesanan bisa dibuka lewat `/pesanan?id=`.
- Peta hanya tampil bila toko punya koordinat (sebelumnya memakai lokasi bawaan). Tautan mati di footer diganti. Nomor WhatsApp toko dinormalkan ke 62.
- Pesanan pembeli dipisah ke `BuyerOrders`. `OrderWorkspace` hanya menambah `export`; alur seller sama.
- 105 tes lulus (49 rules, 50 server, 6 unit). TypeScript dan build lulus. Alur masuk, keranjang, alamat, checkout QRIS, unggah bukti, proses seller sampai selesai, dan ulasan dicoba di browser dengan Firebase Emulator. Rules, indeks, API, dan data tidak berubah.
- `apphosting.yaml` ditambahkan: konfigurasi Firebase App Hosting untuk prod tanpa nilai rahasia. Belum dipakai untuk rilis.

## 2026-11-25 — Melengkapi Fase 6–7

**Keputusan pemilik:** tanggal pembelian wajib dan referensi opsional; pengeluaran salah dibatalkan lewat jurnal balik lalu dicatat ulang; dashboard menjadi tab Ringkasan di `/toko`.

- Inventaris menampilkan periode 14 hari, rumus, jumlah terjual, rata-rata per hari, dan label estimasi awal beserta lama histori. Rata-rata dibagi hari kalender yang benar-benar tercatat (sebelumnya bisa meleset dua kali lipat pada produk baru, dan jauh lebih besar pada produk lama yang baru disesuaikan). Ada filter stok menipis.
- Pembelian bahan menyimpan `purchasedAt` (awal hari WIB, dari 2020 sampai hari ini) dan `reference` (maks 200 karakter atau `null`). Referensi ikut di keterangan jurnal. Kas keluar tetap dicatat saat bahan diterima. Pembelian lama tetap tampil tanpa tanggal.
- Pengeluaran manual bisa dibatalkan dengan alasan. Server membuat `ledger_entries/{id}_reversal` bernilai negatif bertanggal hari itu (`reversal_of`, `reason`) dan audit `expense.reverse`. Entri asal tidak berubah dan hanya bisa dibatalkan satu kali.
- `/toko` dibuka di tab Ringkasan: pesanan baru dan aktif, produk aktif, stok menipis, pemasukan, pengeluaran, penjualan selesai, dan tren harian untuk 7/30/90 hari. Data dari endpoint `seller-summary`, yang memakai perhitungan buku besar yang sama; tiap angka menaut ke daftarnya. Bila jurnal periode itu lebih dari 1.000 baris, angka keuangan diganti pesan, tetapi jumlah pesanan dan produk tetap tampil.
- Penjualan menambah filter "Semua yang aktif" dan menerima `?status=`. Pesanan terbuka diambil lengkap dari server sehingga cocok dengan ringkasan; status selesai, batal, dan kedaluwarsa tetap dari 50 terbaru. Keuangan menerima `?start=&end=`.
- UAT nonprod bagian H dijalankan; tanpa temuan yang perlu diperbaiki. 14 dari 15 langkah lulus; H6 sebagian ([panduan UAT](docs/uat-nonprod.md)).
- Review kritis jurnal uang: tidak ada temuan Critical atau High; 3 Medium dan 6 Low sudah diperbaiki.
- 105 tes lulus (49 rules, 50 server, 6 unit). TypeScript dan build lulus. Alur dicoba di browser pada 390 px dengan Firebase Emulator. Rules dan indeks tidak berubah.

## 2026-11-25 — Perapian dokumentasi

- Status, plan, keterlacakan kebutuhan, README, ringkasan project, dan panduan agent disesuaikan dengan kode di `87ed71a`. Empat dokumen asesmen 12 November ditandai sebagai catatan historis.

## 2026-11-25 — Perbaikan temuan UAT nonprod (`87ed71a`)

- Rules dan 9 indeks di-deploy ke `palugada-nonprod` untuk pertama kali. Rules di-deploy ulang setelah Area ditambahkan.
- UAT nonprod bagian A dikerjakan pemilik dan bagian B–G dijalankan di browser. Tiga belas temuan diperbaiki dan diuji ulang.
- Seller tidak bisa membeli produk tokonya sendiri. Server menolak di keranjang, tinjauan, dan checkout.
- Daftar dan detail pesanan seller menampilkan nama pembeli dari kontak toko. Daftar pesanan tetap tampil saat detail ditolak.
- Mutasi stok menampilkan nama barang. Mutasi dan buku besar menampilkan nomor pesanan atau pembelian beserta tautannya.
- Estimasi laba selalu dihitung dari semua sumber; filter sumber hanya mengubah arus kas dan daftar jurnal.
- Formulir pengajuan dan Setting Toko menambah pilihan Area wajib dari tujuh area katalog. Area tersalin ke toko baru saat pengajuan disetujui. Rules memvalidasi pilihan ini dan sudah di-deploy ke `palugada-nonprod`. Filter katalog memakai label Area.
- Pembatalan, penyelesaian, validasi QRIS, pencatatan tunai, dan refund meminta konfirmasi. Baris promo menampilkan nilai, periode, dan produk.
- Tampilan ponsel: daftar seller, navigasi toko, dan bintang ulasan. Tombol utama di `/toko` tidak lagi transparan.
- 98 tes lulus (49 rules, 43 server, 6 unit). TypeScript dan build lulus.
- Hasil UAT ada di [docs/uat-nonprod.md](docs/uat-nonprod.md).

## 2026-11-20 — Landing page, checkout, dan demo Ojek

- Beranda menjelaskan PALUGADA Banjarsari dan memberi akses ke katalog, Ojek, serta pengajuan toko.
- Buyer meninjau barang, harga, ongkir, alamat, dan metode bayar dari server sebelum konfirmasi. Konfirmasi memeriksa ulang harga dan stok dalam transaksi. Pesanan menampilkan petunjuk tunai atau QRIS serta riwayat status.
- Kontak pengemudi membuka WhatsApp dengan pesan awal untuk titik jemput dan tujuan. Profil contoh menampilkan simulasi pesan.
- Seed berulang menambahkan toko, kategori, produk, jasa, dan Ojek demo tanpa mengubah dokumen yang sudah ada. Auth dan Firestore Emulator mendukung demo buyer, seller, dan admin pada proyek `demo-palugada`.
- Login Firebase memakai endpoint Edge dan cookie HttpOnly. Konfigurasi hosting membaca rahasia dari Doppler. Tombol profil dan formulir akun mendapat perbaikan kontras.
- Build Next.js, 93 tes dengan Firebase Emulator, dan satu tes tautan Ojek lulus. Skenario browser mencakup checkout tunai, unggah bukti QRIS, dan verifikasi pembayaran oleh seller.
- Saat itu seed cloud dan UAT nonprod menunggu service account Firebase `palugada-nonprod`. Data demo lokal berisi 13 dokumen yang diverifikasi melalui seed ulang.

## 2026-11-20 — Storefront buyer dan alur marketplace lokal

- Memindahkan pola beranda, navigasi desktop/ponsel, katalog, kartu, serta detail produk/jasa dari checkout Capstone-Banjarsari `59ae9f3`. Storefront memakai katalog, akun, ulasan, dan favorit Firebase PALUGADA serta ilustrasi kampanye dari proyek referensi.
- Fase 4–5 menambahkan keranjang, checkout atomik per toko, ongkir tetap, QRIS, penjualan, refund manual, promo per pesanan, dan kontak buyer/vendor dengan riwayat pesanan.
- Fase 6–7 menambahkan mutasi stok, stok minimum, pembelian bahan, estimasi penjualan 14 hari, buku besar, arus kas, dan harga modal privat.
- Fase 8 menambahkan Marketplace & Ojek pada shell admin PALUGADA, direktori publik, metrik agregat 7/30/90 hari, dan audit moderasi ulasan.
- Baseline Fase 3 `6bb7055` dan perbaikan privasi bundel `6f9d8b1` terverifikasi di `main`. Implementasi Fase 4–8 dikerjakan di branch `feat/execute-marketplace-plan`, lalu masuk `main` lewat `af289bb` dan `c80195f`.
- Verifikasi lokal mencakup 91 tes Firestore/Auth Emulator, build Next.js, pemeriksaan TypeScript, dan smoke test 11 rute. Beranda diperiksa pada 1440 px. Beranda, katalog, detail produk, dan keranjang juga diperiksa pada 390 px tanpa overflow horizontal.
- Saat itu Fase 9 masih membutuhkan service account nonprod, rules dan indeks aktif, UAT dengan akun seller, scheduler tenggat, serta pemetaan pemilik untuk pengalihan menu katalog lama.

## 2026-11-20 — Fase 3 Toko Saya

- Seller bisa menambah, mengubah, mengaktifkan, dan menonaktifkan produk serta jasa milik tokonya. Toko Saya juga memuat pengaturan tunai, QRIS, ambil, dan antar.
- Server memeriksa kepemilikan toko, menjaga saldo stok, dan menyimpan perubahan beserta audit dalam satu transaksi. Harga modal disimpan pada dokumen privat `produk/{id}/internal/finance`. Jika produk lama masih memiliki harga modal pada dokumen katalog, perubahan melalui Toko Saya memindahkannya ke dokumen privat.
- Pembaruan ini mencakup kode dan rules dalam repository. Aktivasi seller, pemeriksaan rules aktif, serta uji alur tulis nonprod memerlukan kredensial Admin SDK proyek tersebut.

## 2026-11-12 — Asesmen persiapan dan startup lokal

- Menambahkan lima dokumen di `docs/`: pemahaman proyek, asesmen repository, asesmen Firebase, keterlacakan kebutuhan, dan roadmap. Kesimpulan membedakan bukti kode, observasi terbatas, rencana, dan konflik dokumen.
- Memvalidasi startup Next.js terhadap `palugada-nonprod`: `/login` dan `/register` merespons HTTP 200; endpoint approve tanpa token ditolak HTTP 401; `tsc --noEmit` lulus. Instalasi memakai `npm ci --ignore-scripts --legacy-peer-deps`; manifest dan lockfile tidak berubah.
- Inspeksi Firestore hanya empat query publik berfilter aktif, masing-masing limit 1; dokumentasi hanya memuat nama field dan tipe. Tidak ada mutasi Firebase oleh proses inspeksi, deploy rules, seed, atau migrasi.
- Menambah pengecualian Git untuk folder `Laporan` tanpa membedakan kapitalisasi. Proposal, laporan Word/PDF, environment aktual, dan observasi lokal tetap di luar tracking.
- Batas verifikasi: credential server belum ditemukan; rules/indeks aktif dan UAT belum diperiksa; akses push/PR terminal belum tersedia. Tidak ada perubahan kode aplikasi.

---

## 2026-11-11 — Fase 2: Pengajuan seller

**Keputusan:** logo Base64 (K1); superadmin memilih apakah pengajuan yang ditolak boleh diajukan ulang; toko baru dari pengajuan langsung aktif.

**Struktur data**

| Koleksi | Field | Keterangan |
|---|---|---|
| `seller_applications/{uid}` | `business_name`, `business_phone`, `business_address`, `business_logo_url` | Data usaha dari form. Nomor: `08`/`62`, 10–15 digit. Logo: Base64 WebP/PNG/JPEG, maks ±300 KB. |
| | `status` | `menunggu` \| `disetujui` \| `ditolak` |
| | `decision_note`, `can_reapply`, `business_id`, `submittedAt`, `decidedAt`, `decidedBy` | Field keputusan, hanya server. |
| `audit_logs/{id}` | `action`, `actor_uid`, `target`, `createdAt`, + detail | Baru. Hanya server; browser tidak bisa baca/tulis. |

**Alur**
- Profil → kartu **Mulai Berjualan**: form (nama, WhatsApp, alamat, logo) dengan validasi, lalu status Menunggu / Disetujui / Ditolak + alasan. Tombol ajukan ulang hanya muncul bila diizinkan superadmin.
- Superadmin → menu **Pengajuan Seller** (`/admin/pengajuan`): filter status, detail, setujui (toko baru atau tautkan UMKM lama yang belum punya pemilik), tolak dengan alasan wajib + centang "boleh mengajukan ulang".
- Endpoint server `POST /api/admin/seller-applications/{uid}/approve|reject` ([lib/server/seller-applications.ts](lib/server/seller-applications.ts)). Approve dalam satu transaksi: cek status, akun belum punya toko, toko tujuan belum punya pemilik → buat/tautkan `bisnis`, `users.role = seller` + `business_id`, status pengajuan, audit. Custom claims diisi setelahnya; approve yang diulang mengisinya lagi tanpa membuat toko kedua.
- Menu **Toko Saya** (`/toko`) di dropdown navbar dan menu ponsel untuk seller. Isinya masih ringkasan toko; modul produk & setting di Fase 3.
- Sesi browser memuat ulang token bila claim `business_id` belum sama dengan dokumen users.

**Rules:** pemohon hanya bisa membuat pengajuan atas namanya sendiri berstatus `menunggu`, tidak bisa menyentuh field keputusan, tidak bisa mengubah selama menunggu, dan hanya bisa mengajukan ulang bila ditolak dengan `can_reapply = true`. Seller/superadmin tidak bisa mengajukan. Superadmin pun tidak bisa memutuskan dari browser.

**Tes**
- `npm run test:rules`: 43 tes (+11 untuk pengajuan dan audit).
- `npm run test:server` (baru): 11 tes logika approve/reject di Firestore + Auth Emulator, termasuk dua approve bersamaan (tetap satu toko, satu audit) dan dua akun berebut UMKM lama yang sama (hanya satu berhasil).

---

## 2026-11-11 — Fase 1: Role, kepemilikan, dan Rules dasar

### Satu seller satu toko (`368ede0`)
- Akses seller ke toko/produk/jasa wajib cocok dengan **dua** hal: `bisnis.owner_uid` dan claim `business_id` (satu nilai). Toko kedua yang tidak sengaja tertaut tetap tidak bisa dikelola.
- `bisnis.owner_uid` **tidak bisa diisi/diubah dari browser oleh siapa pun**, termasuk superadmin. Toko baru dari panel admin selalu tanpa pemilik. Penautan pemilik hanya lewat endpoint server di Fase 2, yang menolak bila akun sudah punya toko atau toko sudah punya pemilik.
- +3 tes. Ketiganya gagal terhadap Rules sebelumnya, jadi celahnya terbukti tertutup.

### Role baru dan Rules berbasis kepemilikan (`95da9be`)

**Struktur data**

| Koleksi | Field | Keterangan |
|---|---|---|
| `users/{uid}` | `role` | `pelanggan` \| `seller` \| `superadmin` (dulu `admin` \| `pelanggan`). Hanya server yang boleh mengubah. |
| `users/{uid}` | `business_id` | Baru. ID toko untuk seller, `null` untuk lainnya. Hanya server. |
| `bisnis/{id}` | `owner_uid` | Baru. UID pemilik toko; `null` = belum ditautkan. |
| Custom claims | `role`, `business_id` | Salinan role/toko di akun login, dibaca oleh Rules. |

**Rules** ([firestore.rules](firestore.rules))

| Data | Baca | Tulis |
|---|---|---|
| `users` | pemilik, superadmin | pemilik (profil saja, bukan `role`/`business_id`); dokumen baru wajib `pelanggan` |
| `produk`, `jasa` | publik bila aktif; pemilik toko & superadmin semua | superadmin, atau seller untuk tokonya sendiri |
| `bisnis` | publik bila aktif; pemilik & superadmin semua | buat/hapus: superadmin; ubah: superadmin atau pemilik; `owner_uid` terkunci |
| `kategori` | publik bila aktif | superadmin |
| `ulasan` | publik | buat: user login atas nama sendiri, rating 1–5; ubah: penulis (rating & komentar); hapus: superadmin |
| `analytics_events` | superadmin | siapa pun hanya boleh menambah |
| `clickCount` / `like_count` | – | pengunjung +1 klik; user login ±1 suka; field lain tidak boleh ikut berubah |
| Koleksi lain | ditolak | ditolak |

**Kode**
- Login Google **tidak lagi menimpa role**. Dulu admin yang login lewat Google turun jadi pelanggan. Dokumen `users` sekarang hanya dibuat untuk akun baru ([lib/auth.ts](lib/auth.ts)).
- Guard `/admin` dan redirect setelah login memakai `superadmin`. Tampilan dashboard tidak berubah.
- Query publik memakai `where('is_active', '==', true)`, karena Rules menolak query tanpa filter itu ([lib/firestore/data-loader.ts](lib/firestore/data-loader.ts)).
- Statistik halaman login dibaca dari jalur data publik (hanya UMKM/kategori aktif).
- Sesi browser memuat ulang role otomatis bila role di server berubah ([context/AuthContext.tsx](context/AuthContext.tsx)).

**Tes** ([tests/rules/](tests/rules/firestore.rules.test.ts))
- `npm run test:rules` menjalankan Firebase Emulator (butuh Java + Firebase CLI) tanpa menyentuh nonprod/prod.
- Total 32 tes lintas role dan lintas toko. Terhadap Rules lama, 19 dari 29 tes awal gagal.
- Temuan sampingan: di Rules lama, klik dari pengunjung yang belum login diam-diam ditolak. Sekarang sudah tercatat.
- `scripts/stop-emulators.mjs` membersihkan emulator sisa sebelum dan sesudah tes (di Windows proses Java-nya kadang tertinggal).

**Migrasi** ([scripts/migrate-fase1.mjs](scripts/migrate-fase1.mjs))
- `admin` → `superadmin`, isi `business_id: null`, samakan custom claims, isi `bisnis.owner_uid: null`.
- Tanpa `--apply` hanya menampilkan rencana; aman diulang.
- **Sudah dijalankan di nonprod** (21 perubahan). Prod menyusul saat rilis (Fase 9).

**Library baru** (hanya untuk develop): `vitest` 4.1.12, `@firebase/rules-unit-testing` 5.0.2. Versi terbaru tidak cocok dengan firebase 12 / `@types/node` 20.

> ⚠️ Setelah migrasi, akun superadmin perlu **logout lalu login ulang** agar role baru terbaca.

---

## 2026-11-11 — Fase 0: Fondasi lingkungan

### Kerangka admin SDK (`824d2c5`, `90ad4cb`)
- [lib/server/admin.ts](lib/server/admin.ts) menyalakan `firebase-admin`. Kredensialnya dibaca dari file env yang sama dengan pilihan `FIREBASE_ENV` di `next.config.ts` (`FIREBASE_SERVICE_ACCOUNT_PATH`), atau dari `FIREBASE_SERVICE_ACCOUNT_JSON` di hosting (Vercel).
- Server menolak jalan bila project service account beda dengan project browser, sehingga tidak bisa diam-diam menulis ke prod.
- [lib/server/session.ts](lib/server/session.ts) memverifikasi ID token di endpoint server; role diambil dari data server, bukan dari isi request.
- Sudah dites ke nonprod: request tanpa token atau dengan token palsu ditolak (401).

### Data contoh dihapus (`824d2c5`)
- `lib/firestore/mock-data.ts` dihapus. Data asli sudah disalin dari prod ke nonprod.
- Firestore kosong/error sekarang tampil sebagai daftar kosong atau 404, tidak lagi tersamar data palsu. Errornya dicatat di console.
- Daftar wilayah di filter katalog murni dari `bisnis.area_name`.

### Rules masuk repo (`3958ef9`)
- `firestore.rules`, `firestore.indexes.json`, `firebase.json`, dan `.firebaserc` (default `palugada-nonprod`, alias `prod`).
- Rules tidak lagi diedit di Firebase Console; sumbernya file di repo.

### Commit awal (`3ab110a`)
- Struktur `app/` dirapikan per fungsi: `(public)` halaman publik, `(akun)` login/register/profile, `(dashboard)` panel admin, `styles/` CSS tema. URL tidak berubah, dan CSS dashboard admin identik dengan sebelumnya (dibuktikan dengan perbandingan hasil build).
- Kredensial prod dihapus **sebelum** commit pertama, jadi tidak ada di riwayat git: `lib/seedAdmin.ts` (password admin, dulu terkirim ke browser semua pengunjung halaman login), `testAuth.mjs`, `testLogin.mjs`, `scripts/clear-analytics.mjs`.
