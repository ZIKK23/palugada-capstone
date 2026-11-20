# Ringkasan Project — PALUGADA (Katalog UMKM & Jasa Banjarsari)

> Dibuat 2026-11-11 dari hasil baca kode. Kalau kode berubah, file ini bisa ketinggalan.

## 1. Ini project apa?

**PALUGADA** adalah katalog digital UMKM dan penyedia jasa di Kelurahan Banjarsari.
Walaupun nama foldernya "Ecommerce", **tidak ada keranjang, checkout, atau pembayaran**.
Alurnya: pengunjung lihat produk/jasa → klik tombol **WhatsApp** atau **link marketplace** → transaksi terjadi di luar website.

Ada dua sisi:

| Sisi | Siapa | Isi |
|---|---|---|
| **Publik** | Pengunjung / pelanggan | Home, katalog + filter, detail produk/jasa, profil UMKM, favorit, ulasan |
| **Admin** | Pengelola kelurahan | Dashboard analitik, CRUD UMKM/produk/jasa/kategori, import Excel, moderasi ulasan, SEO |

## 2. Tech stack

| Bagian | Yang dipakai |
|---|---|
| Framework | Next.js 16.2.9 (App Router) + React 19 + TypeScript |
| Database | Firebase Firestore (diakses langsung dari client SDK, **tidak ada API route / backend sendiri**) |
| Login | Firebase Auth (email+password dan Google) |
| Styling | CSS biasa + CSS Modules (`*.module.css`) + banyak inline style. **Tanpa Tailwind** |
| Ikon | `lucide-react` (admin) dan `components/shared/Icons.tsx` (publik) |
| Excel | `xlsx` untuk import massal |
| Peta | Leaflet + OpenStreetMap, dimuat lewat CDN unpkg saat runtime (bukan dari npm) |

Menjalankan:

```bash
npm install
npm run dev
```

Isi `NEXT_PUBLIC_FIREBASE_PROJECT_ID` dan `NEXT_PUBLIC_SITE_URL` sesuai [.env.example](.env.example).
Simpan `FIREBASE_API_KEY` di `.env.local` untuk pengembangan atau di Doppler untuk hosting.
Lihat [konfigurasi Firebase](README.md#konfigurasi-firebase) untuk akses akun dan konfigurasi hosting.

## 3. Struktur folder

```
app/
├── layout.tsx              Root layout: metadata SEO global + AuthProvider
├── globals.css             Mengimpor styles/theme-dashboard.css + styles/theme-public.css
├── styles/                 CSS tema (theme-public, theme-dashboard, public-responsive)
├── (public)/               ← SISI PUBLIK (tema .davy-theme)
│   ├── layout.tsx          Navbar + Footer + FavoritesProvider
│   ├── page.tsx            Home
│   ├── katalog/            Katalog produk & jasa
│   ├── produk/[id]/        Detail produk
│   ├── layanan/[id]/       Detail jasa
│   └── bisnis/, bisnis/[id]/   Daftar & profil UMKM
├── (akun)/                 ← login/ register/ profile/ (tema .theo-theme)
└── (dashboard)/            ← PANEL (tema .theo-theme)
    └── admin/
        ├── layout.tsx      Sidebar + penjaga akses admin
        ├── page.tsx        Dashboard analitik
        ├── umkm/ produk/ jasa/     list, tambah, [id]/edit, import
        ├── kategori/               list, tambah, [id]/edit
        ├── ulasan/                 moderasi ulasan
        └── seo/                    edit meta tag per produk/jasa

components/shared/          Komponen publik (Navbar, CatalogContainer, ReviewSection, peta, kartu)
context/                    AuthContext, FavoritesContext
lib/
├── firestore/client.ts    Klien data Firestore lewat endpoint Edge
├── auth.ts                 Helper dokumen users/{uid}
├── imageUtils.ts           Kompres gambar → WebP Base64
├── storage.ts              Upload ke Firebase Storage (TIDAK dipakai)
└── firestore/              Semua akses data (lihat bagian 5)
public/                     Logo + 3 template Excel untuk import
UI Katalog v1/              Prototype HTML/JSX lama, hanya referensi desain
(skrip bantu lama berisi kredensial sudah dihapus 2026-11-11)
```

`(public)`, `(akun)`, dan `(dashboard)` adalah **route group** Next.js: nama dalam kurung tidak muncul di URL.
Kelihatannya nama dua developer yang membagi kerja; masing-masing punya CSS global sendiri
(`styles/theme-public.css` vs `styles/theme-dashboard.css`) dan `app/agent.md` melarang mengedit CSS milik tema lain.

## 4. Peta URL

| URL | File | Catatan |
|---|---|---|
| `/` | `app/(public)/page.tsx` | Hero, statistik, produk/jasa unggulan, terfavorit |
| `/katalog?type=product\|service&search=...&category=...` | `app/(public)/katalog/page.tsx` | Filter dilakukan di browser oleh `CatalogContainer` |
| `/produk/[id]` | `app/(public)/produk/[id]/` | `page.tsx` (server, metadata SEO) + `ProductDetailClient.tsx` |
| `/layanan/[id]` | `app/(public)/layanan/[id]/` | Sama, untuk jasa |
| `/bisnis`, `/bisnis/[id]` | `app/(public)/bisnis/` | Daftar & profil UMKM + peta lokasi |
| `/login`, `/register`, `/profile` | `app/(akun)/...` | |
| `/admin` dan turunannya | `app/(dashboard)/admin/...` | Hanya role `superadmin` |

## 5. Data (Firestore)

Tipe lengkapnya ada di [lib/firestore/types.ts](lib/firestore/types.ts).

| Koleksi | Isi | Field penting |
|---|---|---|
| `bisnis` | UMKM / penyedia jasa | `business_name`, `business_phone`, `area_name`, `latitude`, `longitude`, `business_logo_url`, `is_active` |
| `produk` | Produk | `business_id`, `category_id`, `product_name`, `product_price`, `whatsapp_number`, `marketplace`, `thumbnail_url`, `like_count`, `clickCount`, `seo{}` |
| `jasa` | Jasa | seperti produk + `price_type` (FIXED / STARTING_FROM / RANGE / CONTACT_PROVIDER), `minimum_price`, `maximum_price`, `availability_type`, `is_negotiable` |
| `kategori` | Kategori | `category_name`, `category_type` (PRODUCT / SERVICE), `icon` |
| `users` | Profil + role | `email`, `role` (`pelanggan` / `seller` / `superadmin`), `business_id`, `displayName`, `photoURL`, `alamat`, `noTelepon` |
| `ulasan` | Ulasan & rating | `item_id`, `item_type`, `user_id`, `rating`, `comment` |
| `analytics_events` | Log klik/kunjungan | `session_id`, `event_type`, `product_id` / `service_id` / `business_id` |

Relasi: `produk` dan `jasa` → `bisnis` (lewat `business_id`) dan → `kategori` (lewat `category_id`).

Ada **dua jalur baca data** yang perlu dibedakan:

- **Publik** → [lib/firestore/data-loader.ts](lib/firestore/data-loader.ts): `getProducts()`, `getServices()`, `getBusinesses()`, `getCategories()`, dst.
  Hanya mengembalikan yang `is_active`. Kalau Firestore kosong atau error: daftar kosong / 404 (data palsu sudah dihapus 2026-11-11).
- **Admin** → `produk.ts`, `jasa.ts`, `bisnis.ts`, `kategori.ts`: `getAll…`, `get…ById`, `create…`, `update…`, `delete…`.
  Tanpa filter status, tanpa mock. Delete-nya **hapus permanen**.

## 6. Cara kerja fitur utama

**Login & role** — [context/AuthContext.tsx](context/AuthContext.tsx)
Firebase Auth menyimpan sesi; role dibaca realtime dari `users/{uid}`. Hook `useAuth()` memberi `user`, `role`, `loading`, `logout`.
Register selalu membuat role `pelanggan`; role hanya diubah server (Rules + custom claims). Setelah login: superadmin → `/admin`, lainnya → `/`.
Penjagaan admin ada di [app/(dashboard)/admin/layout.tsx](app/(dashboard)/admin/layout.tsx) dan sifatnya **redirect di sisi browser saja**.

**Katalog** — [components/shared/CatalogContainer.tsx](components/shared/CatalogContainer.tsx)
Server mengambil semua produk/jasa/UMKM/kategori sekaligus, lalu filter (kategori, wilayah, rentang harga, kata kunci) dan sort (populer / harga) dikerjakan di browser.
Kalau URL tidak menyebut `type`, halaman menebak apakah kata kunci lebih cocok ke produk atau jasa.

**Detail produk/jasa**
Saat halaman dibuka: `clickCount` +1 dan event `view_item` dicatat.
Tombol WhatsApp membuka `wa.me/<nomor>` dengan pesan otomatis; tombol marketplace membuka link toko. Keduanya dicatat ke analitik.
Di bawahnya ada peta lokasi UMKM dan bagian ulasan.

**Favorit** — [context/FavoritesContext.tsx](context/FavoritesContext.tsx)
Wajib login. Daftar favorit per user disimpan di **localStorage browser** (bukan Firestore); yang masuk Firestore hanya angka `like_count` di produk/jasa.
Artinya favorit tidak ikut pindah ke perangkat lain.

**Ulasan** — [lib/firestore/reviews.ts](lib/firestore/reviews.ts)
Satu user satu ulasan per item, bisa diedit. Admin bisa menghapus dari `/admin/ulasan`.

**Analitik** — [lib/firestore/analytics.ts](lib/firestore/analytics.ts)
`trackClickEvent()` menulis ke `analytics_events` dengan `session_id` dari sessionStorage.
Dashboard admin berlangganan realtime ke 1000 event terakhir lalu menghitung sendiri: jumlah sesi, klik WA/marketplace, produk & UMKM teratas, tren harian/bulanan. Grafiknya SVG buatan sendiri, tanpa library chart.

**Gambar** — [lib/imageUtils.ts](lib/imageUtils.ts)
Foto dikompres di browser (maks lebar 800px, WebP 60%) lalu disimpan sebagai **string Base64 langsung di dokumen Firestore** (`thumbnail_url`, `business_logo_url`). Firebase Storage tidak dipakai.

**Import Excel** — `admin/{umkm,produk,jasa}/import`
Admin unduh template dari `public/`, isi, unggah. Baris divalidasi dulu (misal nama UMKM harus sudah ada di database), ditampilkan sebagai pratinjau, baru disimpan satu per satu.

**SEO** — [lib/firestore/seo.ts](lib/firestore/seo.ts)
Meta title/description per produk/jasa disimpan di field `seo` dokumennya. Kalau kosong, dibuat otomatis dari nama + deskripsi + nama UMKM.

## 7. Hal yang perlu diwaspadai

1. **`agent.md` sebagian sudah usang.** Bagian arsitektur dan struktur data di sana (koleksi `toko`, field `nama`/`harga`, folder `app/toko`) tidak cocok dengan kode sekarang. Yang benar: `types.ts` dan bagian 5 di atas. Aturan desainnya (palet hijau, font, larangan Tailwind, pemisahan CSS tema public/dashboard) masih berlaku. Ada dua salinan: `agent.md` dan `app/agent.md` (yang kedua lebih baru).
2. **Password admin tertulis di kode.** [lib/seedAdmin.ts](lib/seedAdmin.ts) berisi email + password admin dan dipanggil dari halaman login, jadi ikut terkirim ke browser semua pengunjung. `testLogin.mjs` juga berisi daftar tebakan password.
3. **Keamanan bergantung penuh pada Firestore Rules.** Semua baca/tulis terjadi dari browser dan penjaga admin hanya redirect. `scripts/clear-analytics.mjs` menghapus data tanpa login, yang mengisyaratkan rules-nya masih terbuka. Rules tidak ada di repo ini, jadi perlu dicek di Firebase Console.
4. ~~Mock data bisa menipu.~~ Sudah dihapus 2026-11-11.
5. **Gambar Base64 di Firestore** membuat dokumen besar (batas 1 MB per dokumen), dan halaman publik selalu mengunduh seluruh koleksi.
6. **Kode mati / sisa:** `lib/storage.ts`, `lib/seedAnalytics.ts`, dependensi `firebase-admin`, folder `UI Katalog v1/`, serta README yang masih bawaan create-next-app. Nama package masih `temp-next`.
7. Folder ini **bukan git repository** dan tidak punya `.env.local`.

## 8. Urutan baca yang disarankan

1. [lib/firestore/types.ts](lib/firestore/types.ts) — bentuk datanya
2. [lib/firestore/data-loader.ts](lib/firestore/data-loader.ts) — cara data sampai ke halaman publik
3. [app/(public)/page.tsx](app/(public)/page.tsx) → [katalog/page.tsx](app/(public)/katalog/page.tsx) → [produk/[id]/](app/(public)/produk/[id]/page.tsx) — alur pengunjung
4. [context/AuthContext.tsx](context/AuthContext.tsx) + [app/(akun)/login/page.tsx](app/(akun)/login/page.tsx) — login & role
5. [app/(dashboard)/admin/layout.tsx](app/(dashboard)/admin/layout.tsx) → [admin/produk/](app/(dashboard)/admin/produk/page.tsx) (list, tambah, edit) — pola CRUD; UMKM, jasa, kategori mengikuti pola yang sama
6. [lib/firestore/analytics.ts](lib/firestore/analytics.ts) + [app/(dashboard)/admin/page.tsx](app/(dashboard)/admin/page.tsx) — analitik & dashboard
