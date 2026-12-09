# Ringkasan Project — PALUGADA (Marketplace UMKM & Jasa Banjarsari)

> Diperbarui 9 Desember 2026 dari kode `adb86e0`. Kalau kode berubah, file ini bisa ketinggalan.

## 1. Ini project apa?

**PALUGADA** adalah marketplace UMKM dan penyedia jasa di Kelurahan Banjarsari.
Produk bisa dibeli lewat keranjang dan checkout, dengan pesanan terpisah per toko dan pembayaran tunai atau QRIS manual.
Tombol **WhatsApp** dan **link marketplace** tetap ada. Jasa dan Ojek hanya dihubungi lewat WhatsApp.

| Sisi | Siapa | Isi |
|---|---|---|
| **Publik** | Pengunjung / pelanggan | Beranda, katalog dan filter, detail, profil UMKM, favorit, ulasan, Ojek, keranjang, pesanan |
| **Seller** | Pemilik satu toko yang disetujui | Toko Saya: produk, jasa, setting, penjualan, promo, kontak, Manajemen Rantai Pasok (inventaris & pembelian/replenishment), keuangan |
| **Superadmin** | Pengelola kelurahan | Monitoring transaksi, pengajuan seller, UMKM (detail toko, produk/jasa, Tetapkan penjual, import), Ojek, kategori, ulasan, SEO |

## 2. Tech stack

| Bagian | Yang dipakai |
|---|---|
| Framework | Next.js 16.2.9 (App Router) + React 19 + TypeScript |
| Database | Firebase Firestore |
| Backend | Route Handler di `app/api`: endpoint Edge untuk akun dan data katalog, endpoint Node.js dengan `firebase-admin` untuk operasi sensitif. Di App Hosting, Admin SDK memakai identitas server tanpa kunci |
| Login | Firebase Auth (email+password dan Google) lewat endpoint Edge dan cookie HttpOnly |
| Styling | CSS biasa + CSS Modules (`*.module.css`) + inline style. **Tanpa Tailwind** |
| Ikon | `lucide-react`, `components/shared/Icons.tsx`, dan `components/shared/Icon.tsx` (pembungkus ikon sebaris di panel; tampilan tidak memakai emoji) |
| Excel | `xlsx` untuk import massal |
| Peta | Leaflet + OpenStreetMap, dimuat lewat CDN unpkg saat runtime (bukan dari npm) |
| Tes | Vitest + Firebase Emulator |

Cara menjalankan, konfigurasi, dan tes ada di [README.md](README.md).

## 3. Struktur folder

```
app/
├── layout.tsx              Root layout: metadata SEO global + AuthProvider
├── globals.css             Mengimpor styles/theme-dashboard.css + styles/theme-public.css
├── styles/                 CSS tema (theme-public, theme-dashboard, public-responsive)
├── (public)/               ← SISI PUBLIK (tema .davy-theme)
│   ├── layout.tsx          BuyerNav + Footer + FavoritesProvider
│   ├── page.tsx            Beranda
│   ├── katalog/            Katalog produk & jasa
│   ├── produk/[id]/, layanan/[id]/   Detail
│   ├── bisnis/, bisnis/[id]/         Daftar & profil UMKM
│   ├── ojek/               Direktori Ojek
│   ├── keranjang/          Keranjang, alamat, dan checkout
│   └── pesanan/            Pesanan Saya
├── (akun)/                 ← login/ register/ profile/ (tema .theo-theme)
├── (dashboard)/            ← PANEL (tema .theo-theme)
│   ├── admin/              Superadmin: pengajuan, marketplace (Ojek), umkm (+ detail [id], Tetapkan penjual), produk/jasa (hanya tambah, edit, import), kategori, ulasan, seo
│   └── toko/               Seller: ringkasan, produk/jasa (`CrudModal`), setting (`ShopSettings`), penjualan (`SellerOrders`, `SalesForecast`), promo, kontak, inventaris, pembelian, keuangan
└── api/                    account, catalog, marketplace, seller, admin, maintenance

components/marketplace/     BuyerNav, BuyerCatalog, BuyerDetail, BuyerOrders
components/shared/          Footer, AddToCart, ReviewSection, peta, ikon
context/                    AuthContext, FavoritesContext
lib/
├── account/, edge/         Sesi akun di browser dan endpoint Edge (cookie, rahasia Doppler)
├── firestore/              Akses data katalog: browser lewat `/api/catalog/data`, server langsung ke Firestore REST
├── marketplace/            Area, katalog buyer, promo, Ojek, tipe kontrak, klien API
├── server/                 Logika server: pesanan, stok, jurnal, kontak, promo, toko, pengajuan
├── auth.ts                 Helper dokumen users/{uid}
└── imageUtils.ts           Kompres gambar → WebP Base64
scripts/                    Migrasi Fase 1, seed demo, pembersih emulator
tests/                      rules/, server/, unit/
public/                     Logo, ilustrasi, dan template Excel untuk import
UI Katalog v1/              Prototype HTML/JSX lama, hanya referensi desain
```

`(public)`, `(akun)`, dan `(dashboard)` adalah **route group** Next.js: nama dalam kurung tidak muncul di URL.
Ada dua CSS tema (`styles/theme-public.css` dan `styles/theme-dashboard.css`); `app/agent.md` melarang mengubah CSS tema lain.
Reset `a` dan `button` di `theme-dashboard.css` dibungkus `:where()` supaya kelas CSS Module tetap menang. Tombol utama panel berwarna `--color-primary` dengan teks putih, dan berubah ke `--color-dark` saat disorot.

## 4. Peta URL

| URL | Catatan |
|---|---|
| `/` | Beranda |
| `/katalog?type=product\|service&search=...&category=...` | Filter di browser oleh `BuyerCatalog` |
| `/produk/[id]`, `/layanan/[id]` | Metadata SEO di server, isi dari `BuyerDetail` |
| `/bisnis`, `/bisnis/[id]` | Daftar & profil UMKM + peta lokasi |
| `/ojek` | Kontak Ojek lewat WhatsApp |
| `/keranjang`, `/pesanan` | Wajib login |
| `/login`, `/register`, `/profile` | Profil memuat **Mulai Berjualan**, Alamat pengantaran, dan undangan mengelola toko |
| `/toko`, `/toko?tab={produk,jasa,settings}`, `/toko/{penjualan,promo,kontak,inventaris,pembelian,keuangan}` | Hanya role `seller` |
| `/admin` dan turunannya | Hanya role `superadmin` |
| `/admin/umkm/[id]` | Detail toko: ringkasan, pesanan & GMV 30 hari, tab Produk dan Jasa |

## 5. Data (Firestore)

Tipe katalog ada di [lib/firestore/types.ts](lib/firestore/types.ts), kontrak marketplace di [lib/marketplace/contracts.ts](lib/marketplace/contracts.ts). Daftar koleksi lengkap ada di [plan bagian 4](PLAN_EKSEKUSI_PRD.md#4-model-data).

| Koleksi | Isi | Field penting |
|---|---|---|
| `bisnis` | UMKM / toko | `business_name`, `business_phone`, `area_name`, `owner_uid`, `payment_*`, `fulfillment_*`, `delivery_fee`, `is_active` |
| `produk` | Produk | `business_id`, `category_id`, `product_name`, `product_price`, `stock_available`, `stock_reserved`, `min_stock`, `thumbnail_url`, `seo{}` |
| `jasa` | Jasa | seperti produk tanpa stok + `price_type`, `minimum_price`, `maximum_price`, `availability_type` |
| `kategori` | Kategori | `category_name`, `category_type` (PRODUCT / SERVICE), `icon` |
| `users` | Profil + role | `role` (`pelanggan` / `seller` / `superadmin`), `business_id`; subkoleksi `addresses`, `cart_items` |
| `seller_applications` | Pengajuan seller | data usaha, `area_name`, `status`, keputusan |
| `orders` | Satu pesanan per toko | snapshot item dan aturan toko, dua status; subkoleksi `private`, `history` |
| `stock_movements`, `materials`, `purchases` | Stok dan pembelian | referensi ke sumbernya |
| `ledger_entries` | Jurnal | tertaut ke pesanan atau pembelian |
| `promos`, `contacts` | Promo dan kontak per toko | `business_id` |
| `owner_invites` | Undangan pemilik untuk UMKM lama, satu per toko | `uid`, `status`, `expiresAt`; hanya server |
| `ojek`, `ulasan`, `analytics_events`, `audit_logs` | Ojek, ulasan, kunjungan dan klik, audit | - |

Ada **tiga jalur data**:

- **Publik** → [data-loader.ts](lib/firestore/data-loader.ts) dan [buyer-catalog.ts](lib/marketplace/buyer-catalog.ts). Hanya yang `is_active`.
- **Admin lama** → `produk.ts`, `jasa.ts`, `bisnis.ts`, `kategori.ts`. Tanpa filter status, dan delete-nya **hapus permanen**. Produk yang sudah punya saldo stok ditolak Rules.
- **Marketplace dan seller** → `app/api/{marketplace,seller,admin}` ke `lib/server/`. Role dan kepemilikan toko diperiksa di server.

**Browser tidak memakai client SDK Firebase.** Dua jalur pertama, bila dipanggil dari browser, lewat `POST /api/catalog/data` (Edge). Endpoint memeriksa origin, mengambil token dari cookie HttpOnly, membatasi koleksi dan operasi, lalu meneruskan ke Firestore REST memakai token pengguna sehingga Rules tetap berlaku. Konsekuensinya tidak ada listener realtime: data yang perlu segar harus diambil ulang, dan tiap dokumen yang diambil dihitung sebagai baca.

**Cache katalog di server.** Pembacaan katalog oleh halaman publik lewat `lib/firestore/catalog-cache.ts`: query dipakai ulang sampai 15 menit, dokumen tunggal 5 detik, dan data terakhir dipakai saat Firestore terganggu. Endpoint yang mengubah katalog memanggil `refreshCatalog()` dari `catalog-version.ts`. Query dari browser tidak memakai cache. `GET /api/catalog/stats` memberi angka untuk halaman login.

## 6. Cara kerja fitur utama

**Login & role** — [context/AuthContext.tsx](context/AuthContext.tsx)
Sesi disimpan sebagai cookie HttpOnly. Browser memeriksa sesi dan role setiap 5 menit saat halaman terlihat, juga langsung saat tab kembali dibuka atau setelah aksi akun.
Register selalu membuat role `pelanggan`; role hanya diubah server (dokumen `users` + custom claims). Setelah login: superadmin → `/admin`, lainnya → `/`.
Penjaga halaman `/admin` dan `/toko` adalah redirect di browser; data dijaga Rules dan pemeriksaan server.

**Pengajuan seller** — [lib/server/seller-applications.ts](lib/server/seller-applications.ts)
Pelanggan mengisi data usaha dan memilih Area. Superadmin menyetujui (toko baru atau menautkan UMKM lama) atau menolak. Satu akun satu toko.
Pilihan Area ada di [lib/marketplace/areas.ts](lib/marketplace/areas.ts) dan harus sama dengan `firestore.rules`.

**Tetapkan penjual untuk UMKM lama** — [lib/server/owner-invites.ts](lib/server/owner-invites.ts)
Superadmin membuka `/admin/umkm`, memeriksa akun lewat email, lalu mengetik ulang nama toko untuk mengirim undangan. Akun tujuan harus pelanggan dengan email terverifikasi. Pemilik akun menerima atau menolak di Profil dalam 7 hari; superadmin bisa membatalkan selama masih menunggu. Terima berjalan dalam satu transaksi dengan aturan satu seller satu toko yang sama dengan approve, lalu custom claims disamakan. Semua langkah diaudit.

**Monitoring transaksi dan detail UMKM** — [lib/server/admin-monitoring.ts](lib/server/admin-monitoring.ts)
`/admin` menampilkan pesanan, GMV, batal/kedaluwarsa, dan seller aktif untuk 7/30/90 hari WIB. GMV hanya pesanan lunas yang tidak batal, tanpa ongkir. `/admin/umkm` menambah angka 30 hari dan kesiapan checkout per toko; `/admin/umkm/[id]` membuka produk dan jasa toko tanpa stok atau harga modal.
Katalog toko berpemilik dikelola seller. Superadmin hanya bisa menonaktifkan item dengan alasan; item dikunci (`admin_lock`) sampai superadmin membuka kunci. Toko tanpa pemilik tetap dikelola superadmin penuh.
Di daftar UMKM, kekurangan kesiapan checkout tampil satu per baris dengan label pendek (`READINESS_SHORT_LABELS`). Halaman detail memakai kalimat lengkap (`READINESS_LABELS`).

**Ojek (superadmin)** — [app/(dashboard)/admin/marketplace/page.tsx](app/(dashboard)/admin/marketplace/page.tsx)
Bagian atas berisi ringkasan klik chat. Di bawahnya ada tabel direktori. Tambah dan Edit lewat satu pop-up (nama, deskripsi, WhatsApp, jam dan hari operasional, tampil/sembunyi), dan Hapus lewat pop-up konfirmasi. Simpan dan hapus memanggil `refreshCatalog()`, jadi `/ojek` langsung berubah.

**Katalog** — [components/marketplace/BuyerCatalog.tsx](components/marketplace/BuyerCatalog.tsx)
Server mengambil semua produk/jasa/UMKM/kategori aktif, lalu filter dan urutan dikerjakan di browser. Kartu tampil 24 per langkah.

**Checkout dan pesanan** — [lib/server/marketplace.ts](lib/server/marketplace.ts), [lib/server/orders.ts](lib/server/orders.ts)
Detail produk menampilkan opsi ambil/antar, ongkir, dan pembayaran toko. Alamat pengantaran dikelola di keranjang dan di Profil.
Harga, stok, dan promo diperiksa ulang dalam transaksi, lalu stok dicadangkan. Status bayar dan status pemenuhan terpisah. QRIS diberi 24 jam untuk mengirim bukti, lalu seller memvalidasi.
Seller tidak bisa membeli produk tokonya sendiri.

**Inventaris, penjualan, dan keuangan** — [lib/server/inventory.ts](lib/server/inventory.ts), [lib/server/finances.ts](lib/server/finances.ts)
Perubahan stok dan jurnal memakai ID tetap agar tindakan berulang tidak tercatat dua kali. Pengeluaran manual yang salah dibatalkan dengan jurnal balik. Halaman Ringkasan `/toko` memakai perhitungan keuangan yang sama. Harga modal disimpan privat di `produk/{id}/internal/finance`. CRUD **Produk, Jasa, Promo, dan Kontak** memakai pop-up/bottom-sheet (`CrudModal`) dengan pencarian dan filter; **Setting Toko** memakai tata letak kartu bersekat bergaya Google Settings responsif (`ShopSettings`). **Estimasi Kebutuhan Penjualan (14 Hari)** berada di tab **Penjualan** (`/toko/penjualan`) dengan tombol **Buat PO** per produk yang langsung membuka dan mengisi pop-up Purchase Order di `/toko/pembelian`. **Mutasi Stok Terbaru** dan **Daftar Pesanan** ditampilkan maksimal 10 baris per halaman dengan paginasi.

**Favorit** — [context/FavoritesContext.tsx](context/FavoritesContext.tsx)
Wajib login. Daftarnya disimpan di **localStorage browser**; yang masuk Firestore hanya `like_count`. Favorit tidak ikut pindah perangkat.

**Ulasan** — [lib/firestore/reviews.ts](lib/firestore/reviews.ts)
Satu user satu ulasan per item, bisa diedit. Superadmin menghapus lewat server dengan alasan; salinannya masuk `review_archive`.

**Analitik** — [lib/firestore/analytics.ts](lib/firestore/analytics.ts)
`trackClickEvent()` menulis ke `analytics_events`. Dashboard admin membaca sampai 1.000 event terakhir saat dibuka, lalu tiap 60 detik hanya mengambil event yang lebih baru. Klik "Chat pengemudi" Ojek dicatat sebagai `OJEK_CHAT_CLICK` dan hanya dibaca ringkasan di halaman Ojek admin. Pembacaan berhenti saat tab tersembunyi. Grafiknya SVG buatan sendiri.

**Gambar** — [lib/imageUtils.ts](lib/imageUtils.ts)
Foto dikompres di browser lalu disimpan sebagai **Base64 di dokumen Firestore**, termasuk logo, QRIS, dan bukti bayar. Firebase Storage tidak dipakai.

**Import Excel** — `admin/{umkm,produk,jasa}/import` (tombolnya di `/admin/umkm`)
Admin unduh template dari `public/`, isi, unggah. Baris divalidasi dan ditampilkan sebagai pratinjau sebelum disimpan. Baris produk/jasa untuk toko berpemilik ditolak.

**SEO** — [lib/firestore/seo.ts](lib/firestore/seo.ts)
Meta per produk/jasa disimpan di field `seo`. Kalau kosong, dibuat dari nama + deskripsi + nama UMKM.

## 7. Hal yang perlu diwaspadai

1. **Prod belum disentuh.** Rules, indeks, migrasi, dan aplikasi harus dirilis bersama. Password admin lama di prod pernah terkirim ke browser dan perlu diganti.
2. **Area diketik bebas di form UMKM admin lama.** Filter katalog mencocokkan tulisan persis, jadi samakan dengan `areas.ts`.
3. **Gambar Base64** membuat dokumen besar (batas 1 MB per dokumen), dan halaman publik mengunduh seluruh katalog aktif.
4. **Kuota baca Firestore** pada paket gratis 50 ribu per hari per project, direset tengah malam waktu Pasifik (15.00 WIB pada November). Kalau habis, baca gagal dengan 429 dan tampil sebagai "Data Firebase belum dapat diproses." Jangan mengulang query penuh secara berkala. Daftar katalog di halaman publik memakai cache 15 menit; satu instance ramai baru melampaui kuota di sekitar ±500 dokumen aktif. Pemilik siap membayar baca tambahan, jadi paginasi query dikerjakan bila biayanya mulai terasa.
5. **Kode yang tidak lagi dipakai:** `components/shared/{CatalogContainer,Navbar,MostFavoriteSection,RankRow,ProductCard,ServiceCard}.tsx` dan folder `UI Katalog v1/`. Nama package masih `temp-next`.
6. **Ada dua panduan agent**, `agent.md` dan `app/agent.md`. Ubah keduanya bersamaan.
7. **Simpan CSS sebagai UTF-8 tanpa BOM.** BOM di awal file CSS Module membuat aturan pertama di file itu tidak pernah cocok di browser. Ini pernah membuat jarak halaman UMKM dan Kategori hilang.

Pekerjaan yang masih terbuka ada di [docs/execution-status.md](docs/execution-status.md).

## 8. Urutan baca yang disarankan

1. [lib/firestore/types.ts](lib/firestore/types.ts) dan [lib/marketplace/contracts.ts](lib/marketplace/contracts.ts) — bentuk datanya
2. [firestore.rules](firestore.rules) dan [lib/server/session.ts](lib/server/session.ts) — hak akses
3. [app/(public)/page.tsx](<app/(public)/page.tsx>) → [katalog](<app/(public)/katalog/page.tsx>) → [keranjang](<app/(public)/keranjang/page.tsx>) — alur pembeli
4. [lib/server/marketplace.ts](lib/server/marketplace.ts) dan [lib/server/orders.ts](lib/server/orders.ts) — checkout dan pesanan
5. [app/(dashboard)/toko/](<app/(dashboard)/toko/page.tsx>) dan [lib/server/seller-workspace.ts](lib/server/seller-workspace.ts) — Toko Saya
6. [app/(dashboard)/admin/](<app/(dashboard)/admin/layout.tsx>) — superadmin
