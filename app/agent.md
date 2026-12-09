# 🤖 Agent Guidebook — PALUGADA E-Commerce Banjarsari

> Dokumen ini adalah **panduan wajib** bagi AI agent sebelum memulai pengembangan fitur apapun.
> Baca seluruh dokumen ini terlebih dahulu sebelum menulis satu baris kode pun.

---

## 📌 Tentang Proyek

**Nama Proyek:** PALUGADA — Marketplace UMKM & Jasa Banjarsari  
**Deskripsi:** Marketplace untuk UMKM dan pelaku jasa di Kelurahan Banjarsari.  
**Referensi UI:** Folder `UI Katalog v1/` (HTML prototype sudah ada di `index.html`)  
**Framework:** Next.js (App Router)  
**Database:** Firebase (Firestore + Auth; gambar disimpan Base64 di Firestore)

---

## ⚠️ ATURAN WAJIB SEBELUM DEVELOP FITUR BARU

> **STOP! Sebelum mulai koding fitur baru, kamu HARUS:**
>
> 1. **Tanyakan kepada user** apa saja **aksi/action** yang bisa dilakukan dari fitur tersebut  
>    (contoh: bisa tambah, edit, hapus? siapa yang bisa melakukannya?)
> 2. **Konfirmasi struktur variabel/kolom tabel** di Firebase yang akan digunakan
> 3. Tunggu persetujuan user sebelum mulai implementasi
> 4. Catat semua perubahan framework/modul baru di bagian **[Tech Stack Log]** di bawah

---

## 🎨 Design System

### Color Palette (TIDAK BOLEH DIGANTI TANPA IZIN)

| Token          | Hex       | Nama         | Penggunaan                        |
|----------------|-----------|--------------|-----------------------------------|
| `--primary`    | `#05472B` | Dark Green   | Warna utama, CTA button, header   |
| `--secondary`  | `#AADCAB` | Light Green  | Aksen sekunder, highlight, badge  |
| `--dark`       | `#013020` | Dark Green   | Background gelap, footer          |
| `--accent-y`   | `#CDFF00` | Yellow Green | Aksen vibrant, hover, highlight   |
| `--aqua`       | `#00C0A3` | Aqua Green   | Ikon, status aktif, tag           |
| `--black`      | `#000000` | Black        | Teks utama, kontras tinggi        |
| `--white`      | `#FFFFFF` | White        | Background, surface, teks terang  |

> **Tombol di panel (`/admin`, `/toko`):** tombol utama memakai `--primary` dengan teks putih, dan `--dark` saat disorot. `--accent-y` tidak dipakai sebagai latar tombol, hanya untuk aksen kecil seperti titik logo, loading, dan badge (keputusan pemilik, 1 Desember 2026).
> **Ikon:** jangan pakai emoji di tampilan. Pakai `lucide-react` lewat `components/shared/Icon.tsx` (`<Icon icon={Pencil} />`). Emoji ikon kategori dikecualikan karena itu data.

> ⚠️ **DILARANG** menggunakan warna lain di luar tabel di atas tanpa persetujuan user.  
> Jangan mengambil warna dari prototype lama (`cream`, `clay`, `ochre`, `ink`, `palm`).  
> Semua CSS variable harus mengacu pada token di atas.

### Contoh CSS Variables yang Benar

```css
:root {
  --color-primary:   #05472B;
  --color-secondary: #AADCAB;
  --color-dark:      #013020;
  --color-accent:    #CDFF00;
  --color-aqua:      #00C0A3;
  --color-black:     #000000;
  --color-white:     #FFFFFF;
}
```

### Typography

| Elemen      | Font Family       | Import                                              |
|-------------|-------------------|-----------------------------------------------------|
| **Heading** | `JetBrains Mono`  | `@import` dari Google Fonts                        |
| **Body**    | `Plus Jakarta Sans` | `@import` dari Google Fonts                      |

```css
/* Import fonts */
@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap');

:root {
  --font-heading: 'JetBrains Mono', ui-monospace, monospace;
  --font-body:    'Plus Jakarta Sans', system-ui, sans-serif;
}

h1, h2, h3, h4, h5, h6 {
  font-family: var(--font-heading);
}

body, p, span, input, button {
  font-family: var(--font-body);
}
```

---

## 🏗️ Arsitektur Proyek (Next.js)

```
/
├── app/
│   ├── layout.tsx              # Root layout (font, metadata global, AuthProvider)
│   ├── styles/                 # CSS tema public dan dashboard
│   ├── (public)/               # Beranda, katalog, detail, bisnis, ojek, keranjang, pesanan
│   ├── (akun)/                 # Login, register, profile
│   ├── (dashboard)/
│   │   ├── admin/              # Panel superadmin
│   │   └── toko/               # Toko Saya (seller)
│   └── api/                    # account, catalog, marketplace, seller, admin, maintenance
├── components/
│   ├── marketplace/            # Storefront pembeli (storefront.module.css, checkout.module.css)
│   └── shared/                 # Komponen yang dipakai di banyak halaman
├── context/                    # AuthContext, FavoritesContext
├── lib/
│   ├── account/, edge/         # Sesi akun dan endpoint Edge
│   ├── firestore/              # Akses data katalog
│   ├── marketplace/            # Area, promo, Ojek, kontrak
│   └── server/                 # Logika server (firebase-admin)
├── scripts/                    # Migrasi, seed demo, pembersih emulator
├── tests/                      # rules, server, unit
└── public/                     # Asset statis
```

> **Batas perubahan (25 November 2026):** tampilan dan fungsi `/admin` dibekukan. Tampilan `/toko` mengikuti panel admin atas permintaan pemilik; fungsinya tetap. Kerangka sidebar toko memakai `admin/admin.module.css`, isi halaman memakai `toko/toko.module.css`. Pesanan seller ada di `toko/penjualan/SellerOrders.tsx`, pesanan pembeli di `BuyerOrders.tsx`, label status bersama di `lib/marketplace/order-labels.ts`.
>
> **Pengecualian 1 Desember 2026:** pembekuan dibuka sekali untuk monitoring transaksi di `/admin`, kolom baru dan detail toko `/admin/umkm/[id]`, serta pemangkasan menu Produk dan Jasa ([rencana](../docs/plans/admin-transaksi-umkm-detail.md)). Setelah pekerjaan itu pembekuan berlaku lagi. Katalog toko berpemilik dikelola seller; superadmin hanya menonaktifkan dengan alasan (`admin_lock`).
>
> **Perapian tampilan 1 Desember 2026 (atas permintaan pemilik, hanya tampilan):** emoji diganti ikon, tombol utama hijau tua, jarak dan tabel `/admin/umkm` dirapikan, kesiapan checkout ditampilkan per poin, dan tambah/edit/hapus Ojek dipindah ke pop-up. Reset `a`/`button` di `theme-dashboard.css` memakai `:where()`, jadi jangan menulis ulang reset elemen tanpa `:where()`. Kelas CSS Module akan kalah. Simpan CSS tanpa BOM.
>
> **Perapian tampilan `/toko` 9 Desember 2026 (atas permintaan pemilik, hanya UI seller):** CRUD Produk, Jasa, Promo, dan Kontak memakai pop-up/bottom-sheet (`app/(dashboard)/toko/CrudModal.tsx`), tabel lebar penuh di desktop, kartu terpisah (`data-cards="true"`) di ponsel, serta pencarian dan filter. Setting Toko dipisah ke `ShopSettings.tsx` bergaya Google Settings responsif (2 kolom di desktop `> 1080px`, 1 kolom di tablet/ponsel). **Estimasi Kebutuhan Penjualan (14 Hari)** dipindah ke `/toko/penjualan` (`SalesForecast.tsx`) dengan tombol `Buat PO` per produk (auto-prefill ke `/toko/pembelian?newPo=1&productId=...&qty=...`), dan **Mutasi Stok Terbaru** serta **Daftar Pesanan** dibatasi maksimal 10 baris per halaman dengan paginasi. Tidak ada perubahan API, Rules, struktur data, maupun `/admin`.

---

## 🔥 Firebase Setup

### Layanan Firebase yang Digunakan

| Layanan          | Kegunaan                                |
|------------------|-----------------------------------------|
| Firestore        | Database utama                          |
| Firebase Auth    | Akun pelanggan, seller, dan superadmin  |

### Konfigurasi Firebase

Isi proyek dan URL publik di `.env.nonprod` atau `.env.prod` sesuai pilihan di `next.config.ts`.
Untuk pengembangan lokal, simpan `FIREBASE_API_KEY` di `.env.local` yang diabaikan Git.
Untuk hosting, gunakan konfigurasi Doppler dan variabel runtime server pada [panduan konfigurasi](../README.md).

---

## 📄 Halaman & Screens (Referensi UI Katalog v1)

Prototipe awal ada di folder `UI Katalog v1/screens/`. Tampilan pembeli didesain ulang bergaya toko online pada 25 November 2026 (lihat CHANGELOG).

| File Prototype           | Halaman di Next.js         | Keterangan                         |
|--------------------------|----------------------------|------------------------------------|
| `screens/home.jsx`       | `app/(public)/page.tsx`    | Beranda                            |
| `screens/catalog.jsx`    | `app/(public)/katalog/page.tsx` | Katalog + filter + search     |
| `screens/details.jsx`    | `app/(public)/produk/[id]/`, `app/(public)/layanan/[id]/` | Detail |
| `screens/business.jsx`   | `app/(public)/bisnis/[id]/` | Profil UMKM                       |
| `screens/admin-dashboard.jsx` | `app/(dashboard)/admin/page.tsx` | Dashboard superadmin    |
| `screens/admin-master.jsx`    | `app/(dashboard)/admin/umkm/[id]/page.tsx` | Tabel produk/jasa per toko (`/admin/produk` kini redirect ke `/admin/umkm`) |
| `screens/admin-edit.jsx`      | `app/(dashboard)/admin/produk/[id]/edit/page.tsx` | Form produk |

> Selalu jadikan file di `screens/` sebagai referensi visual utama saat membangun halaman.

---

## 🔑 Aturan Coding

### 1. CSS & Styling
- Gunakan **Vanilla CSS** (CSS Modules di Next.js: `*.module.css`) atau **inline style** dengan CSS variables
- **DILARANG** menggunakan Tailwind CSS kecuali diminta
- Semua warna harus melalui CSS variable yang sudah didefinisikan
- Jaga konsistensi spacing menggunakan kelipatan `8px` (8, 16, 24, 32, 48, 64...)

### 1a. 🗂️ Struktur Folder & Aturan CSS Tema — Wajib Cek Folder Sebelum Edit

> ⚠️ **WAJIB DILAKUKAN** sebelum menyentuh file CSS tema manapun.

Halaman dikelompokkan per fungsi (route group; nama dalam kurung tidak muncul di URL).
Ada **dua tema terpisah**, masing-masing punya file CSS sendiri di `app/styles/`:

| Folder Route Group | Isi | Tema (class) | File CSS yang Boleh Diubah |
|--------------------|-----|--------------|----------------------------|
| `app/(public)/`    | Beranda, katalog, detail, bisnis, ojek, keranjang, pesanan (BuyerNav + Footer) | `.davy-theme` | `app/styles/theme-public.css`, `app/styles/public-responsive.css` |
| `app/(akun)/`      | Login, register, profile | `.theo-theme` | `app/styles/theme-dashboard.css` |
| `app/(dashboard)/` | Panel superadmin dan Toko Saya | `.theo-theme` | `app/styles/theme-dashboard.css` |

`app/globals.css` hanya mengimpor kedua file tema (urutan: dashboard dulu, lalu public). Jangan isi aturan di sana.

**Prosedur wajib sebelum mengubah CSS tema:**

```
1. Identifikasi folder dari file yang sedang dikerjakan:
   - Path mengandung `(public)/`                → hanya boleh ubah theme-public.css / public-responsive.css
   - Path mengandung `(akun)/` atau `(dashboard)/` → hanya boleh ubah theme-dashboard.css
   - File di luar folder di atas                → tidak boleh ubah CSS tema tanpa konfirmasi

2. DILARANG mengubah CSS tema lain,
   meskipun class name atau variable-nya sama (keduanya punya variabel bernama sama dengan nilai berbeda).

3. Jika perubahan diperlukan di kedua tema, lakukan secara eksplisit
   dan informasikan kepada user bahwa kedua file akan diubah.

4. Tampilan dashboard admin TIDAK BOLEH berubah tanpa izin user.
```

**Contoh:**
- Sedang mengerjakan `app/(public)/katalog/page.tsx` dan perlu mengubah `.btn` → edit `theme-public.css` ✅
- Sedang mengerjakan `app/(akun)/login/page.tsx` dan perlu mengubah `.input` → edit `theme-dashboard.css` ✅
- Sedang mengerjakan `app/(public)/page.tsx` lalu mengubah `theme-dashboard.css` → ❌ DILARANG

### 2. Komponen
- Semua komponen ditulis dalam **TypeScript** (`.tsx`)
- Gunakan **functional component** dengan arrow function
- Props harus dideklarasikan dengan **interface** TypeScript
- Contoh:
  ```tsx
  interface ProductCardProps {
    id: string;
    name: string;
    price: number;
    imageUrl: string;
    category: string;
  }
  
  const ProductCard = ({ id, name, price, imageUrl, category }: ProductCardProps) => {
    return (/* JSX */);
  };
  
  export default ProductCard;
  ```

### 3. Firebase / Data Fetching
- Browser tidak memakai client SDK Firebase. Operasi Firestore dari browser dibungkus di `lib/firestore/` dan lewat `/api/catalog/data`; operasi sensitif lewat `app/api` dan `lib/server/`
- Tidak ada listener realtime. Jangan mengulang query penuh secara berkala; ambil hanya data baru dan berhenti saat tab tersembunyi (contoh: `subscribeAnalytics`). Kuota gratis 50 ribu baca per hari
- Halaman publik membaca katalog lewat cache server (`lib/firestore/catalog-cache.ts`). Endpoint baru yang mengubah `produk`, `jasa`, `bisnis`, `kategori`, atau `ojek` harus memanggil `refreshCatalog()` dari `catalog-version.ts`. Modul itu server-only; jangan diimpor dari komponen browser
- Gunakan **Server Components** Next.js untuk fetching data yang tidak butuh interaktivitas
- Gunakan **Client Components** (`'use client'`) hanya jika perlu state atau event handler
- Jangan expose Firebase config di client-side yang tidak perlu

### 4. Naming Convention
- **File:** `kebab-case` untuk file CSS, `PascalCase` untuk komponen
- **Variable/fungsi:** `camelCase`
- **Konstanta:** `UPPER_SNAKE_CASE`
- **Koleksi Firestore:** `snake_case`, mengikuti yang sudah ada (misal: `produk`, `seller_applications`, `stock_movements`)

---

## 🗂️ Struktur Data Firebase (akan diupdate per fitur)

> ⚠️ Bagian ini wajib diisi/dikonfirmasi sebelum develop setiap fitur baru.

### Koleksi katalog: `produk`, `jasa`, `bisnis`, `kategori`

Field lengkap ada di `lib/firestore/types.ts`. Relasi: `produk` dan `jasa` ke `bisnis` lewat `business_id`, dan ke `kategori` lewat `category_id`. Pengunjung hanya membaca yang `is_active`.

### Koleksi marketplace

Daftar koleksi dan siapa yang boleh menulis ada di `PLAN_EKSEKUSI_PRD.md` bagian 4; tipe datanya di `lib/marketplace/contracts.ts`. Pesanan, stok, pembelian, jurnal, promo, kontak, dan Ojek HANYA ditulis server.

### Koleksi: `users`
```
users/{uid}
├── email           : string
├── role            : 'pelanggan' | 'seller' | 'superadmin'  (HANYA server yang boleh ubah)
├── business_id     : string | null  (ID toko di `bisnis`, khusus seller; HANYA server)
├── displayName     : string (opsional)
├── photoURL        : string (opsional)
├── alamat          : string (opsional)
├── kewarganegaraan : string (opsional)
├── noTelepon       : string (opsional)
├── createdAt       : Timestamp
└── updatedAt       : Timestamp
```

### Koleksi: `seller_applications` (Fase 2) dan `audit_logs`
Lihat `agent.md` di root untuk field lengkap. Keputusan pengajuan dan `audit_logs` HANYA ditulis server.

Aksi superadmin atas katalog toko berpemilik: `admin.produk.deactivate`, `admin.jasa.deactivate` (dengan `reason` 5–500 karakter) dan `admin.produk.unlock`, `admin.jasa.unlock`. Kuncinya disimpan di item sebagai `admin_lock: null | { reason, at }`; pelaku hanya dicatat di `actor_uid` audit. `admin_lock` hanya ditulis server.

---

## 📦 Tech Stack Log

> Setiap kali menambahkan framework, library, atau modul baru, **WAJIB** mencatatnya di sini.

| Tanggal    | Paket / Library             | Versi    | Alasan Penambahan                         |
|------------|-----------------------------|----------|-------------------------------------------|
| 2026-06-30 | `next`                      | 16.2.9   | Framework utama (App Router)              |
| 2026-06-30 | `react` + `react-dom`       | 19.2.4   | UI library                                |
| 2026-06-30 | `typescript`                | ^5       | Type safety                               |
| 2026-06-30 | `firebase`                  | ^12.15.0 | Sekarang hanya untuk tes Rules           |
| 2026-06-30 | `eslint` + `eslint-config-next` | ^9 / 16.2.9 | Linting                          |
| 2026-06-30 | `Plus Jakarta Sans` (font)  | -        | Font body (via next/font/google)          |
| 2026-06-30 | `JetBrains Mono` (font)     | -        | Font heading (via next/font/google)       |
| 2026-07-02 | Google Auth & Register      | -        | Integrasi Google Sign-in & Register Page  |
| 2026-11-11 | `vitest` (dev)              | 4.1.12   | Test runner untuk tes Firestore Rules (Fase 1) |
| 2026-11-11 | `@firebase/rules-unit-testing` (dev) | 5.0.2 | Tes Rules di Firebase Emulator (versi 6 butuh firebase 13) |

---

## 🗂️ Berkas Penting

Struktur dan cara kerja tiap fitur ada di `RINGKASAN_PROJECT.md`.

| File | Keterangan |
|---|---|
| `app/globals.css` + `app/styles/` | Design system; `globals.css` hanya mengimpor file tema |
| `context/AuthContext.tsx` | Sesi dan role dari endpoint akun |
| `lib/server/session.ts` | Verifikasi sesi dan role di endpoint server |
| `lib/server/marketplace.ts`, `lib/server/orders.ts` | Keranjang, checkout, dan pesanan |
| `lib/server/seller-workspace.ts` | Produk, jasa, dan setting toko |
| `lib/marketplace/areas.ts` | Pilihan area; harus sama dengan `firestore.rules` |

## 🔐 Firestore Rules — sumbernya `firestore.rules` di repo

- Rules TIDAK lagi diedit di Firebase Console. Ubah `firestore.rules`, lalu jalankan `npm run test:rules` (Firebase Emulator, butuh Java + Firebase CLI).
- Setiap aturan baru WAJIB punya tes di `tests/rules/` (yang diizinkan dan yang ditolak).
- Deploy: `firebase deploy --only firestore:rules` (nonprod, default `.firebaserc`). Prod hanya saat rilis: `-P prod`.
- Role dibaca Rules dari custom claims `role`; kepemilikan toko dari `bisnis/{id}.owner_uid`.
- Query publik ke `produk`/`jasa`/`bisnis`/`kategori` WAJIB memakai `where('is_active', '==', true)`; tanpa itu query ditolak.

---

## 🔄 Alur Kerja Standar (Wajib Diikuti)

```
1. User minta fitur baru
        ↓
2. Agent WAJIB tanya:
   a. Apa saja aksi yang bisa dilakukan? (CRUD? siapa yang bisa?)
   b. Apa variabel/kolom yang dibutuhkan di database?
        ↓
3. Tunggu konfirmasi user
        ↓
4. Buat implementation plan (jika kompleks)
        ↓
5. Implement fitur sesuai design system ini
        ↓
6. Update agent.md jika ada perubahan tech stack / struktur data
        ↓
7. Laporkan perubahan yang dilakukan kepada user
```

---

## 🚫 Larangan (DO NOT)

- ❌ Jangan gunakan warna di luar color palette yang sudah ditentukan
- ❌ Jangan install library baru tanpa memberitahu user dan mencatatnya di Tech Stack Log
- ❌ Jangan langsung coding fitur tanpa konfirmasi action + struktur data
- ❌ Jangan gunakan Tailwind CSS (kecuali diminta)
- ❌ Jangan hardcode nilai konfigurasi Firebase di kode sumber
- ❌ Jangan buat koleksi Firestore baru tanpa konfirmasi user
- ❌ Jangan ubah font yang sudah ditetapkan
- ❌ **Jangan ubah `styles/theme-public.css` jika file yang dikerjakan ada di folder `(akun)/` atau `(dashboard)/`**
- ❌ **Jangan ubah `styles/theme-dashboard.css` jika file yang dikerjakan ada di folder `(public)/`**
- ❌ Jangan ubah `globals.css` (root) sebagai pengganti globals tema

## ✅ Keharusan (MUST DO)

- ✅ Selalu tanya action dan struktur data sebelum develop fitur
- ✅ Selalu gunakan color palette yang sudah ditentukan
- ✅ Selalu catat perubahan tech stack di tabel Tech Stack Log
- ✅ Selalu referensikan UI prototype di `screens/` saat membangun halaman
- ✅ Selalu gunakan TypeScript dengan type yang proper
- ✅ Simpan rahasia lokal di `.env.local` dan rahasia hosting di Doppler.
- ✅ **Selalu cek path folder (`(public)/`, `(akun)/`, `(dashboard)/`) sebelum menyentuh file CSS tema**
- ✅ **Hanya ubah CSS tema yang sesuai dengan folder yang sedang dikerjakan**

---

*Dokumen ini diperbarui terakhir: 2026-12-09*  
*Jika ada perubahan requirement atau design, update dokumen ini juga.*

## Fase 3 — Kontrak disetujui 12 November 2026

- Seller mengelola produk dan jasa sendiri (tanpa checkout jasa), melalui `/api/seller/produk`, `/api/seller/jasa`, `/api/seller/settings`.
- Ownership diturunkan dari `users.business_id` dan diverifikasi terhadap `bisnis.owner_uid`, termasuk pemeriksaan ulang dalam transaksi. Role seller diperiksa di server.
- `produk`: tambah `stock_available`, `stock_reserved`, `min_stock` (bilangan bulat nonnegatif). Harga modal `cost_price` disimpan privat di `produk/{id}/internal/finance`. Stok awal diterima server saat create, reserved selalu 0; patch produk tidak menerima perubahan saldo. Saldo, harga modal dan batas minimum tidak boleh ditulis langsung dari browser.
- `bisnis`: `email`, `area_name`, `payment_cash`, `payment_qris`, `qris_image_url`, `fulfillment_pickup`, `fulfillment_delivery`, `delivery_fee`. Seller mengubah setting sensitif melalui server agar audit tidak dilewati. Minimal satu metode pembayaran dan satu pemenuhan; QRIS aktif mensyaratkan gambar.
- Gambar logo/foto Base64 dibatasi 400.000 karakter; QRIS di UI maksimal 280 KB dan disimpan utuh. Audit menyimpan metadata perubahan gambar, bukan salinan gambar yang dapat memperbesar dokumen.
- Perubahan dilakukan dalam transaksi bersama `audit_logs` (before/after, changed_fields, actor_uid, business_id, target, waktu). Produk dengan saldo dinonaktifkan, bukan dihapus dari browser.
- UI Toko Saya menambahkan panel produk/jasa/settings dan reset password melalui Firebase Auth. Tidak ada library aplikasi baru.
- Rules dan indeks aktif di nonprod sejak 25 November 2026. Prod belum disentuh.

## Fase 6–7 — Kontrak disetujui 25 November 2026

- `purchases`: tambah `purchasedAt` (number, awal hari WIB, wajib, 2020 sampai hari ini) dan `reference` (string maks 200 atau null). Kas keluar dicatat saat penerimaan.
- `ledger_entries/{id}_reversal`: jurnal balik pengeluaran manual. `direction: 'keluar'`, `amount` negatif, `reversal_of`, `reason`, `createdAt` saat pembatalan. Entri asal tidak diubah; satu entri hanya dibatalkan sekali; audit `expense.reverse`.
- Dashboard toko adalah halaman Ringkasan di `/toko` dan membaca `GET seller-summary`, yang memakai perhitungan yang sama dengan `seller-finances`. `GET seller-orders?status=` untuk status terbuka atau `aktif` mengembalikan semua pesanan terbuka.
- `lib/marketplace/dates.ts` adalah tempat konversi tanggal WIB untuk modul baru.

## Manajemen Rantai Pasok (ERP Odoo) — Kontrak disetujui 2 Desember 2026

- Sidebar `/toko` menambah grup **Manajemen Rantai Pasok** dengan submenu **Inventaris** (`/toko/inventaris`) dan **Pembelian** (`/toko/pembelian`). Hanya role `seller` untuk tokonya sendiri (lewat server/Admin SDK).
- `materials`: diperluas untuk menampung `item_type` (`raw_material` | `semi_finished` | `finished_goods`), `unit_cost` (opsional), `selling_price` (opsional), `image_url` (WebP Base64 opsional maks 400 KB), `archived`, `product_id`, `min_stock`, `replenishment_enabled`, `reorder_qty`, `default_vendor_id`.
- `produk`: diperluas dengan `unit`, `material_id`, `replenishment_enabled`, `reorder_qty`, `default_vendor_id` (semua dikunci di `firestore.rules`, hanya ditulis server). Semua `produk` katalog otomatis tampil di Inventaris sebagai `Finished Goods`. `Finished Goods` baru dari Inventaris dapat dipilih di menu Produk (`/toko?tab=produk`) untuk ditampilkan ke katalog (`from_material_id`), memindahkan stok secara atomik ke `produk` agar tetap satu sumber kebenaran.
- `purchases`: diperluas mendukung multi-item (`items[]` dari 1 vendor), pembuatan barang baru langsung di form pembelian (masuk `materials` dengan stok 0 sampai PO diterima), alur 2 tahap (`menunggu` → `diterima` yang menambah stok & mencatat kas keluar ke `ledger_entries`, atau `dibatalkan` dengan alasan), dan `source` (`manual` | `replenishment`).
- Replenishment (di `/toko/pembelian`): semi-otomatis untuk semua tipe barang setelah aturan per barang diaktifkan (`min_stock`, `reorder_qty`, `default_vendor_id`), dilengkapi info estimasi penjualan 14 hari sebagai acuan tambahan; pembuatan PO otomatis mengelompokkan item ber-vendor sama ke satu PO multi-item.
