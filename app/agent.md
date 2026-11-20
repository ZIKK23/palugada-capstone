# 🤖 Agent Guidebook — PALUGADA E-Commerce Banjarsari

> Dokumen ini adalah **panduan wajib** bagi AI agent sebelum memulai pengembangan fitur apapun.
> Baca seluruh dokumen ini terlebih dahulu sebelum menulis satu baris kode pun.

---

## 📌 Tentang Proyek

**Nama Proyek:** PALUGADA — Katalog UMKM & Jasa Banjarsari  
**Deskripsi:** Platform e-commerce / katalog digital untuk UMKM dan pelaku jasa di Kelurahan Banjarsari.  
**Referensi UI:** Folder `UI Katalog v1/` (HTML prototype sudah ada di `index.html`)  
**Framework:** Next.js (App Router)  
**Database:** Firebase (Firestore + Storage + Auth)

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
├── app/                        # App Router Next.js
│   ├── layout.tsx              # Root layout (font, metadata global)
│   ├── page.tsx                # Halaman utama / Home
│   ├── katalog/
│   │   └── page.tsx            # Halaman katalog produk
│   ├── produk/
│   │   └── [id]/page.tsx       # Detail produk
│   ├── toko/
│   │   └── [id]/page.tsx       # Profil toko / pelaku usaha
│   └── admin/
│       ├── layout.tsx          # Admin layout (sidebar)
│       ├── page.tsx            # Dashboard admin
│       ├── produk/page.tsx     # Manajemen produk
│       └── toko/page.tsx       # Manajemen toko
├── components/                 # Komponen reusable
│   ├── ui/                     # Komponen UI dasar
│   └── shared/                 # Komponen yang dipakai di banyak halaman
├── lib/
│   ├── firebase.ts             # Konfigurasi Firebase
│   └── firestore/              # Helper functions Firestore
├── public/                     # Asset statis
└── styles/
    └── globals.css             # CSS global + design tokens
```

---

## 🔥 Firebase Setup

### Layanan Firebase yang Digunakan

| Layanan          | Kegunaan                                |
|------------------|-----------------------------------------|
| Firestore        | Database utama (produk, toko, kategori) |
| Firebase Storage | Upload foto produk dan toko             |
| Firebase Auth    | Autentikasi admin / pemilik toko        |

### Konfigurasi Firebase

Simpan konfigurasi di file `.env.local` (JANGAN di-commit ke git):

```env
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
```

---

## 📄 Halaman & Screens (Referensi UI Katalog v1)

Berikut adalah daftar halaman yang sudah ada prototipenya di folder `screens/`:

| File Prototype           | Halaman di Next.js         | Keterangan                         |
|--------------------------|----------------------------|------------------------------------|
| `screens/home.jsx`       | `app/page.tsx`             | Landing page + hero + produk unggulan |
| `screens/catalog.jsx`    | `app/katalog/page.tsx`     | Grid produk + filter + search      |
| `screens/details.jsx`    | `app/produk/[id]/page.tsx` | Detail produk lengkap              |
| `screens/business.jsx`   | `app/toko/[id]/page.tsx`   | Profil toko / UMKM                 |
| `screens/admin-dashboard.jsx` | `app/admin/page.tsx`  | Dashboard statistik admin          |
| `screens/admin-master.jsx`    | `app/admin/produk/page.tsx` | Tabel manajemen produk          |
| `screens/admin-edit.jsx`      | `app/admin/produk/[id]/page.tsx` | Form edit / tambah produk   |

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
| `app/(public)/`    | Home, katalog, produk, layanan, bisnis (pakai Navbar + Footer) | `.davy-theme` | `app/styles/theme-public.css`, `app/styles/public-responsive.css` |
| `app/(akun)/`      | Login, register, profile | `.theo-theme` | `app/styles/theme-dashboard.css` |
| `app/(dashboard)/` | Panel admin (nanti juga Toko Saya) | `.theo-theme` | `app/styles/theme-dashboard.css` |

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
- Semua operasi Firestore dibungkus dalam fungsi helper di `lib/firestore/`
- Gunakan **Server Components** Next.js untuk fetching data yang tidak butuh interaktivitas
- Gunakan **Client Components** (`'use client'`) hanya jika perlu state atau event handler
- Jangan expose Firebase config di client-side yang tidak perlu

### 4. Naming Convention
- **File:** `kebab-case` untuk file CSS, `PascalCase` untuk komponen
- **Variable/fungsi:** `camelCase`
- **Konstanta:** `UPPER_SNAKE_CASE`
- **Koleksi Firestore:** `camelCase` (misal: `produk`, `kategoris`, `pelakuUsaha`)

---

## 🗂️ Struktur Data Firebase (akan diupdate per fitur)

> ⚠️ Bagian ini wajib diisi/dikonfirmasi sebelum develop setiap fitur baru.

### Koleksi: `produk`
> *(Akan dikonfirmasi dengan user sebelum implementasi)*

```
produk/{produkId}
├── nama          : string
├── deskripsi     : string
├── harga         : number
├── kategori      : string (ref ke koleksi kategori)
├── tokoId        : string (ref ke koleksi toko)
├── fotoUrls      : string[]
├── status        : 'aktif' | 'nonaktif'
├── createdAt     : Timestamp
└── updatedAt     : Timestamp
```

### Koleksi: `toko`
> *(Akan dikonfirmasi dengan user sebelum implementasi)*

```
toko/{tokoId}
├── nama          : string
├── pemilik       : string
├── deskripsi     : string
├── kategori      : string
├── alamat        : string
├── noWA          : string
├── fotoUrl       : string
├── status        : 'aktif' | 'nonaktif'
├── createdAt     : Timestamp
└── updatedAt     : Timestamp
```

### Koleksi: `kategori`
> *(Akan dikonfirmasi dengan user sebelum implementasi)*

```
kategori/{kategoriId}
├── nama          : string
├── slug          : string
└── icon          : string
```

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

---

## 📦 Tech Stack Log

> Setiap kali menambahkan framework, library, atau modul baru, **WAJIB** mencatatnya di sini.

| Tanggal    | Paket / Library             | Versi    | Alasan Penambahan                         |
|------------|-----------------------------|----------|-------------------------------------------|
| 2026-06-30 | `next`                      | 16.2.9   | Framework utama (App Router)              |
| 2026-06-30 | `react` + `react-dom`       | 19.2.4   | UI library                                |
| 2026-06-30 | `typescript`                | ^5       | Type safety                               |
| 2026-06-30 | `firebase`                  | ^12.15.0 | Backend: Firestore, Auth, Storage         |
| 2026-06-30 | `eslint` + `eslint-config-next` | ^9 / 16.2.9 | Linting                          |
| 2026-06-30 | `Plus Jakarta Sans` (font)  | -        | Font body (via next/font/google)          |
| 2026-06-30 | `JetBrains Mono` (font)     | -        | Font heading (via next/font/google)       |
| 2026-07-02 | Google Auth & Register      | -        | Integrasi Google Sign-in & Register Page  |
| 2026-11-11 | `vitest` (dev)              | 4.1.12   | Test runner untuk tes Firestore Rules (Fase 1) |
| 2026-11-11 | `@firebase/rules-unit-testing` (dev) | 5.0.2 | Tes Rules di Firebase Emulator (versi 6 butuh firebase 13) |

---

## 🗂️ File Baru yang Sudah Dibuat

| File | Keterangan |
|---|---|
| `app/globals.css` | Design system dengan color palette PALUGADA (hijau) |
| `app/layout.tsx` | Root layout: font JetBrains Mono + Plus Jakarta Sans + AuthProvider |
| `app/page.tsx` + `page.module.css` | Homepage publik |
| `app/login/page.tsx` + `login.module.css` | Halaman login (path: `/login`) |
| `app/register/page.tsx` + `register.module.css` | Halaman registrasi (path: `/register`) |
| `app/profile/page.tsx` + `profile.module.css` | Halaman profil pengguna (path: `/profile`) |
| `app/admin/layout.tsx` + `admin.module.css` | Admin layout dengan sidebar + auth guard |
| `app/admin/page.tsx` + `dashboard.module.css` | Admin dashboard (kosong) |
| `context/AuthContext.tsx` | React Context: user state + role dari Firestore |
| `lib/auth.ts` | Helper: `getUserRole()`, `createUserDocument()`, `updateUserDocument()`, `getUserDocument()` |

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
- ✅ Selalu simpan credential Firebase di `.env.local`
- ✅ **Selalu cek path folder (`(public)/`, `(akun)/`, `(dashboard)/`) sebelum menyentuh file CSS tema**
- ✅ **Hanya ubah CSS tema yang sesuai dengan folder yang sedang dikerjakan**

---

*Dokumen ini diperbarui terakhir: 2026-07-13*  
*Jika ada perubahan requirement atau design, update dokumen ini juga.*

## Fase 3 ? Kontrak disetujui 12 November 2026

- Seller mengelola produk dan jasa sendiri (tanpa checkout jasa), melalui `/api/seller/produk`, `/api/seller/jasa`, `/api/seller/settings`.
- Ownership diturunkan dari `users.business_id` dan diverifikasi terhadap `bisnis.owner_uid`, termasuk pemeriksaan ulang dalam transaksi. Role seller diperiksa di server.
- `produk`: tambah `stock_available`, `stock_reserved`, `min_stock`, `cost_price` (number nonnegatif; stok/batas minimum bilangan bulat). Stok awal diterima server saat create, reserved selalu 0; patch produk tidak menerima perubahan saldo. Saldo, harga modal dan batas minimum tidak boleh ditulis langsung dari browser.
- `bisnis`: `email`, `payment_cash`, `payment_qris`, `qris_image_url`, `fulfillment_pickup`, `fulfillment_delivery`. Seller mengubah setting sensitif melalui server agar audit tidak dilewati. Minimal satu metode pembayaran dan satu pemenuhan; QRIS aktif mensyaratkan gambar.
- Gambar logo/foto Base64 dibatasi 400.000 karakter; QRIS di UI maksimal 280 KB dan disimpan utuh. Audit menyimpan metadata perubahan gambar, bukan salinan gambar yang dapat memperbesar dokumen.
- Perubahan dilakukan dalam transaksi bersama `audit_logs` (before/after, changed_fields, actor_uid, business_id, target, waktu). Produk dengan saldo dinonaktifkan, bukan dihapus dari browser.
- UI Toko Saya menambahkan panel produk/jasa/settings dan reset password melalui Firebase Auth. Tidak ada library aplikasi baru.
- Rules sumber berubah secara lokal; deployment, data produksi dan push GitHub tidak dilakukan.
