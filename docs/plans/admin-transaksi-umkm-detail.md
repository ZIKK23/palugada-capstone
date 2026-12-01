# Plan — Transaksi di panel superadmin dan detail UMKM

> Disusun 1 Desember 2026 dari kode `045c008`. Pembekuan `/admin` dibuka pemilik khusus untuk pekerjaan ini.
> Keputusan pemilik (1–6) sudah tetap. Pertanyaan terbuka dijawab pemilik 1 Desember 2026, lihat bagian 11.

## 1. Tujuan

- `/admin` menampilkan kartu transaksi di atas: pesanan, GMV, batal/kedaluwarsa, seller aktif. Ada tren harian dan pilihan 7/30/90 hari. Analitik pengunjung lama pindah ke bawah sebagai bagian "Minat pengunjung".
- `/admin/umkm` mendapat kolom Pesanan & GMV 30 hari, Kesiapan checkout, dan Jumlah produk/jasa aktif. Nama toko membuka `/admin/umkm/[id]`.
- `/admin/umkm/[id]` berisi ringkasan toko serta tab Produk dan Jasa milik toko itu.
- Menu Produk dan Jasa di sidebar dihapus.
- Toko berpemilik: superadmin hanya bisa menonaktifkan produk/jasa dengan alasan. Aturan ini dijaga Rules dan server, bukan hanya tombol.

Yang tidak dikirim ke superadmin: pengeluaran, pembelian, harga modal (`produk/{id}/internal/finance` dan field lama `cost_price`), jurnal, laba, dan stok.

## 2. Temuan dari kode

- `platformMetrics(days)` yang dihapus di `f3bd6bb` bisa dilihat dengan `git show f3bd6bb^:lib/server/platform-marketplace.ts` (baris 75–98). Logikanya dipakai ulang.
- `orders.createdAt` berupa angka (ms), bukan Timestamp (`lib/marketplace/contracts.ts` baris 41).
- Pesanan lunas yang dibatalkan berubah menjadi `refund_pending` (`lib/server/orders.ts` baris 105). Jadi filter `paymentStatus == 'lunas'` sudah menyingkirkan sebagian besar pesanan batal. Pengecualian `dibatalkan`/`kedaluwarsa` tetap ditulis eksplisit sesuai K11.
- `stock_available` sudah dikurangi saat stok dicadangkan (`lib/server/marketplace.ts` baris 353). "Produk dengan stok" berarti `stock_available > 0`.
- Opsi checkout toko dibangun di `shopOptions()` (`lib/server/marketplace.ts` baris 123–146). QRIS hanya muncul bila ada gambar. Antar hanya muncul bila `delivery_fee` valid.
- **Rules saat ini mengizinkan superadmin menulis produk/jasa toko mana pun**, termasuk toko berpemilik (`firestore.rules` baris 65–87). Admin lama menulis langsung lewat `/api/catalog/data`. Jadi Rules harus diubah (Fase 4).
- Halaman SEO (`lib/firestore/seo.ts` baris 57–63) menulis field `seo` ke produk/jasa semua toko. Tes rules baris 219–223 juga mengandalkan ini untuk `p-b` (toko berpemilik).
- `toBusiness()` di `lib/firestore/bisnis.ts` baris 23–43 tidak memetakan field pembayaran. Kesiapan checkout dihitung di server, bukan di browser.
- Seller bisa mengubah `is_active` sendiri lewat `/api/seller/produk` (`lib/server/seller-workspace.ts` baris 39–40). Tanpa perubahan, seller bisa langsung mengaktifkan lagi produk yang dinonaktifkan admin.
- Indeks `orders` `businessId` ASC + `createdAt` DESC dan `bisnis` `is_active` + `owner_uid` sudah ada.

## 3. Data

Tidak ada koleksi baru. Tidak ada field baru di `orders` atau `bisnis`. Ada satu field baru di `produk` dan `jasa` (keputusan bagian 11).

### `produk/{id}.admin_lock` dan `jasa/{id}.admin_lock` (baru)

```
admin_lock : null | {
  reason : string   (5–500 karakter, sama dengan audit)
  by     : string   (uid superadmin)
  at     : number   (Date.now())
}
```

- Ditulis HANYA oleh server (Admin SDK) saat superadmin menonaktifkan item toko berpemilik, dan dikosongkan (`null`) saat superadmin membuka kunci.
- Selama terisi, item tetap `is_active: false`. Seller melihat alasannya di Toko Saya dan tidak bisa mengaktifkan item itu.
- Buka kunci hanya mengosongkan `admin_lock`. Item tetap nonaktif; seller yang memutuskan mengaktifkan lagi.
- Dokumen lama tanpa field ini dianggap `null`.

### `audit_logs` untuk penonaktifan oleh superadmin

Ditulis server dalam transaksi yang sama dengan perubahan `is_active`. Bentuknya mengikuti audit seller (`seller-workspace.ts` baris 160).

```
audit_logs/{auto}
├── action         : 'admin.produk.deactivate' | 'admin.jasa.deactivate'
├── actor_uid      : string           (uid superadmin)
├── business_id    : string
├── owner_uid      : string | null    (pemilik saat aksi, untuk jejak)
├── target         : string           ('produk/{id}' atau 'jasa/{id}')
├── reason         : string           (5–500 karakter, sudah di-trim)
├── changed_fields : ['is_active']
├── before         : { is_active: true }
├── after          : { is_active: false }
└── createdAt      : number           (Date.now(), sama seperti platform-marketplace.ts)
```

Dokumen produk/jasa diubah `is_active: false`, `admin_lock: { reason, by, at }`, dan `updatedAt: serverTimestamp()`. `changed_fields` di audit menjadi `['is_active','admin_lock']`.

Buka kunci menulis audit `admin.produk.unlock` / `admin.jasa.unlock` dengan bentuk yang sama: `reason` tidak wajib, `before.admin_lock` berisi kunci lama, `after.admin_lock: null`, `changed_fields: ['admin_lock']`.

## 4. Definisi angka

- **Rentang hari**: hari WIB. `end` = awal besok WIB, `start` = `end − days × 1 hari`. Hari ini ikut dihitung. Sama dengan `platformMetrics` lama.
- **Pesanan**: semua dokumen `orders` dengan `createdAt` dalam rentang.
- **Batal/kedaluwarsa**: `fulfillmentStatus` `dibatalkan` atau `kedaluwarsa`.
- **GMV (K11)**: pesanan `paymentStatus == 'lunas'` dan bukan `dibatalkan`/`kedaluwarsa`. Nilainya `max(0, subtotal − discount)`. Ongkir tidak dihitung.
- **Pesanan demo** (`demo == true`) ikut dihitung di semua angka (keputusan pemilik). Sebelum rilis prod, pastikan tidak ada pesanan demo di prod (butir di `docs/release-checklist.md`).
- **Seller aktif**: `bisnis` dengan `is_active == true` dan `owner_uid > ''` (query `count()`, indeks sudah ada).
- **Terjual 30 hari**: jumlah `items[].quantity` per `productId` dari pesanan toko itu dengan `fulfillmentStatus == 'selesai'` dan `createdAt` dalam 30 hari. Waktu yang dipakai adalah waktu pesanan dibuat, bukan waktu selesai. Ini dicatat di UI sebagai keterangan kecil.
- **Kesiapan checkout**: siap bila semua terpenuhi. Kode kekurangan dikembalikan sebagai daftar.
  - `pemilik`: `owner_uid` terisi.
  - `pembayaran`: `payment_cash` aktif, atau `payment_qris` aktif dengan gambar.
  - `qris`: `payment_qris` aktif tetapi gambar kosong.
  - `pemenuhan`: `fulfillment_pickup` aktif, atau `fulfillment_delivery` aktif dengan `delivery_fee` valid.
  - `produk`: minimal satu produk `is_active == true`, tanpa `deletedAt`, dengan `stock_available > 0`.
  - `toko_nonaktif`: `bisnis.is_active` bukan `true`.

## 5. Berkas

### Berkas baru

| Berkas | Isi |
|---|---|
| `lib/marketplace/admin-metrics.ts` | Fungsi murni tanpa `server-only`: `orderGmv(order)`, `isCancelled(order)`, `emptyTrend(start,end)`, `addToTrend(trend,order)`, `checkoutReadiness(shop, stockedProducts)` → `{ ready, missing: ReadinessGap[] }`, tipe `ReadinessGap`, label Indonesia per kode. |
| `lib/server/admin-monitoring.ts` | `server-only`. `platformMetrics(days)`, `shopAggregates()`, `shopDetail(businessId)`, `deactivateCatalogItem(session, businessId, input)`. |
| `app/api/admin/monitoring/route.ts` | `GET ?days=7\|30\|90` |
| `app/api/admin/umkm/route.ts` | `GET` agregat semua toko |
| `app/api/admin/umkm/[id]/route.ts` | `GET` detail satu toko |
| `app/api/admin/umkm/[id]/deactivate/route.ts` | `POST` nonaktifkan produk/jasa |
| `lib/account/admin-shops.ts` | Klien browser (`'use client'`, pola `lib/account/owner-invites.ts`) untuk empat endpoint di atas. |
| `app/(dashboard)/admin/TrendChart.tsx` | Grafik SVG dari `RealChart` (`admin/page.tsx` baris 41–315) yang menerima daftar seri `{ key, label, color }` dan format angka. Tampilan tetap sama. |
| `app/(dashboard)/admin/umkm/[id]/page.tsx` | Halaman detail toko. |
| `app/(dashboard)/admin/umkm/[id]/DeactivateModal.tsx` | Modal alasan 5–500 karakter dengan penghitung karakter. |
| `app/(dashboard)/admin/umkm/[id]/detail.module.css` | Gaya ringkasan dan tab. Mengambil pola `umkm.module.css` dan `dashboard.module.css`. Hanya warna dari palet `agent.md`. |
| `tests/unit/admin-metrics.test.ts` | Tes fungsi murni. |
| `tests/server/admin-monitoring.test.ts` | Tes server di emulator. |

### Berkas yang diubah

| Berkas | Baris | Perubahan |
|---|---|---|
| `lib/marketplace/dates.ts` | setelah 11 | Tambah `jakartaDayWindow(days, now)` → `{ start, end }`. |
| `lib/server/marketplace.ts` | 128–134 | Pisahkan pembentukan `paymentOptions`/`fulfillmentOptions` menjadi fungsi murni yang menerima data toko. `shopOptions()` dan `checkoutReadiness()` memakai fungsi yang sama agar aturan tidak bercabang. Tes `marketplace.test.ts` jadi pengaman. |
| `firestore.rules` | 16–49, 65–87 | Helper baru `unownedBusiness(id)`. Superadmin hanya menulis produk/jasa toko tanpa pemilik (Fase 4). |
| `tests/rules/firestore.rules.test.ts` | 58–80, 194–234 | Data uji toko tanpa pemilik, tes baru, sesuaikan tes baris 219–223. |
| `app/(dashboard)/admin/page.tsx` | 41–315, 506–836 | Pakai `TrendChart`. Tambah bagian transaksi di atas, bungkus isi lama sebagai "Minat pengunjung". |
| `app/(dashboard)/admin/dashboard.module.css` | tambah di akhir, sebelum `@media` baris 505 | Kelas judul bagian dan pilihan rentang. Pakai `.filterPills` (baris 340) bila cukup. |
| `app/(dashboard)/admin/umkm/page.tsx` | 34–58, 184–208, 283–329, 371–377 | Muat agregat, tombol Import produk/jasa, kolom baru, nama toko jadi tautan. |
| `app/(dashboard)/admin/umkm/umkm.module.css` | tambah, dan `@media` baris 468, 540 | Gaya tautan nama, sel ringkas, lencana kesiapan. |
| `app/(dashboard)/admin/layout.tsx` | 9–23, 51–61 | Hapus item Produk dan Jasa serta impor ikon `Package`, `Wrench`. |
| `app/(dashboard)/admin/produk/page.tsx` | seluruh berkas | Ganti dengan komponen server yang `redirect('/admin/umkm')`. |
| `app/(dashboard)/admin/jasa/page.tsx` | seluruh berkas | Sama, `redirect('/admin/umkm')`. |
| `app/(dashboard)/admin/produk/tambah/page.tsx` | 26, 111, 125–138, 153, 166, 217–224 | Baca `?business=`, isi otomatis, kunci pilihan toko. Daftar toko hanya yang tanpa pemilik. Setelah simpan dan Batal kembali ke `/admin/umkm/{business_id}`. |
| `app/(dashboard)/admin/jasa/tambah/page.tsx` | 28, 60, 105, 132–153, 167, 183, sekitar 260–269 | Sama dengan produk. |
| `app/(dashboard)/admin/produk/[id]/edit/page.tsx` | 56–61, 157, 183, 195, 207, 254–261 | Bila toko produk punya pemilik, tampilkan pesan dan tombol kembali, tanpa form. Pilihan toko hanya yang tanpa pemilik. Kembali ke halaman detail toko. |
| `app/(dashboard)/admin/jasa/[id]/edit/page.tsx` | 63–72, 185, 208, 219, 235, sekitar 310–321 | Sama dengan produk. |
| `app/(dashboard)/admin/produk/import/page.tsx` | 138–148, 330, 344, 607 | Baris yang tokonya berpemilik ditolak dengan pesan "Toko sudah punya pemilik; produk dikelola seller." Tautan kembali ke `/admin/umkm`. |
| `app/(dashboard)/admin/jasa/import/page.tsx` | 147–157, 441, 456, 729 | Sama dengan produk. |

Keputusan rute (keputusan 5): rute tambah, edit, dan import lama **dipakai ulang**. Hanya halaman daftar `/admin/produk` dan `/admin/jasa` yang di-redirect ke `/admin/umkm`. Alasannya: form dan import sudah teruji, dan perubahan cukup di parameter toko dan tautan kembali.

## 6. Endpoint

Semua endpoint memakai `requireSession(request, ['superadmin'])`, `Cache-Control: no-store`, dan pola error `MarketplaceError` seperti `app/api/admin/marketplace/[resource]/route.ts`. Uang dalam rupiah bulat. Waktu dalam ms.

### `GET /api/admin/monitoring?days=7|30|90`

Nilai lain → 400. Respons:

```json
{
  "days": 30, "start": 0, "end": 0,
  "orders": 12, "gmv": 450000, "cancelled": 2, "activeSellers": 5,
  "trend": [{ "date": "2026-11-02", "orders": 1, "cancelled": 0, "gmv": 15000 }]
}
```

Query: `orders` `createdAt >= start` dan `< end`, `select('businessId','subtotal','discount','paymentStatus','fulfillmentStatus','createdAt')`, `limit(20001)`. Lebih dari 20.000 → 400 "Pilih rentang lebih pendek". `bisnis` seller aktif lewat `count()`.

### `GET /api/admin/umkm`

Rentang tetap 30 hari. Respons:

```json
{
  "start": 0, "end": 0,
  "shops": {
    "<businessId>": {
      "orders30": 4, "gmv30": 120000,
      "activeProducts": 6, "activeServices": 1,
      "readiness": { "ready": false, "missing": ["qris", "produk"] }
    }
  }
}
```

Bacaan, semuanya dengan `select()` supaya gambar Base64 tidak ikut terunduh kecuali QRIS:

1. `orders` 30 hari seperti di atas, dikelompokkan per `businessId` di memori.
2. `produk` `is_active == true`, `select('business_id','stock_available','deletedAt')`.
3. `jasa` `is_active == true`, `select('business_id','deletedAt')`.
4. `bisnis` `is_active == true`, `select('owner_uid','payment_cash','payment_qris','qris_image_url','fulfillment_pickup','fulfillment_delivery','delivery_fee','deletedAt')`. Gambar QRIS tetap terbaca di server. Hanya `Boolean(qris_image_url)` yang dipakai.

Toko nonaktif tidak ada di `shops`. Halaman menampilkan "—" untuk toko itu.

### `GET /api/admin/umkm/{id}`

`id` divalidasi seperti `docId()`. Toko tidak ada → 404. Respons:

```json
{
  "shop": {
    "id": "...", "name": "...", "area": "...", "isActive": true,
    "owner": { "uid": "...", "email": "..." },
    "payment": { "cash": true, "qris": true, "qrisImage": true },
    "fulfillment": { "pickup": true, "delivery": false, "deliveryFee": 0 },
    "readiness": { "ready": true, "missing": [] }
  },
  "stats": { "start": 0, "end": 0, "orders30": 4, "gmv30": 120000, "cancelled30": 1 },
  "products": [{ "id": "...", "name": "...", "thumbnail": "...", "categoryId": "...", "price": 15000,
                 "isActive": true, "clickCount": 10, "sold30": 3 }],
  "services": [{ "id": "...", "name": "...", "thumbnail": "...", "categoryId": "...", "priceType": "RANGE",
                 "minimumPrice": 10000, "maximumPrice": 20000, "isActive": true, "clickCount": 4 }]
}
```

- `owner` null bila toko tanpa pemilik. Email diambil dari Auth (`adminAuth().getUser`), seperti `adminInviteOverview()` di `owner-invites.ts` baris 182–186.
- Pesanan: `where('businessId','==',id).where('createdAt','>=',start).where('createdAt','<',end).orderBy('createdAt','desc').limit(2001)`. `orderBy desc` wajib supaya indeks yang sudah ada terpakai. Lebih dari 2.000 → 400.
- Produk/jasa: `where('business_id','==',id)`, tanpa `deletedAt`. Field disalin satu per satu (whitelist). `stock_*`, `min_stock`, `cost_price`, dan subkoleksi `internal` tidak pernah dibaca atau dikirim.

### `POST /api/admin/umkm/{id}/deactivate`

Body maksimal 8 KB: `{ "kind": "produk" | "jasa", "itemId": "...", "reason": "..." }`. Respons `{ "ok": true }`.

Transaksi di `deactivateCatalogItem()`:

1. Baca `users/{session.uid}`, item, dan `bisnis/{id}`.
2. Role bukan `superadmin` → 403.
3. Item tidak ada, `deletedAt` terisi, atau `business_id` bukan `id` → 404.
4. Item sudah nonaktif → 409, tanpa audit.
5. Update item, buat `audit_logs` (bagian 3).

Alasan di luar 5–500 karakter → 400. Setelah sukses panggil `refreshCatalog()`. Endpoint juga menerima toko tanpa pemilik. UI hanya memakainya untuk toko berpemilik. Untuk toko berpemilik, transaksi juga menulis `admin_lock`; untuk toko tanpa pemilik `admin_lock` tidak ditulis.

### `POST /api/admin/umkm/{id}/unlock`

Body `{ "kind": "produk" | "jasa", "itemId": "..." }`. Respons `{ "ok": true }`. Transaksi: role superadmin, item milik toko `id`, `admin_lock` terisi (bila kosong → 409 tanpa audit). Kosongkan `admin_lock` dan tulis audit unlock. `is_active` tidak diubah. Panggil `refreshCatalog()`.

### Perubahan di sisi seller (`lib/server/seller-workspace.ts`)

- Patch produk/jasa yang mengubah `is_active` menjadi `true` ditolak 409 "Dinonaktifkan superadmin: {alasan}" bila `admin_lock` terisi (dicek di dalam transaksi yang sama).
- `admin_lock` tidak pernah diterima dari body seller.
- Daftar produk/jasa seller mengembalikan `admin_lock` (alasan dan waktu, tanpa `by`) supaya Toko Saya bisa menampilkannya.
- Toko Saya: item terkunci menampilkan label "Dinonaktifkan superadmin" dengan alasannya, dan tombol aktifkan dinonaktifkan. Tampilan `/toko` dibekukan; perubahan ini hanya label dan status tombol di tabel produk/jasa yang sudah ada.

## 7. Rules (Fase 4)

Helper baru:

```
function unownedBusiness(businessId) {
  return businessId is string && businessId != ''
    && (!exists(/databases/$(database)/documents/bisnis/$(businessId))
        || get(/databases/$(database)/documents/bisnis/$(businessId)).data.get('owner_uid', null) == null);
}
```

`produk` dan `jasa`:

- `create`: `(isSuperadmin() && unownedBusiness(request.resource.data.get('business_id', null))) || ownsBusiness(...)`.
- `update`: superadmin hanya bila toko lama **dan** toko baru tanpa pemilik. Ini juga mencegah produk dipindah ke toko berpemilik. Pengecualian sempit: superadmin boleh mengubah hanya `seo` di toko berpemilik (`changed().hasOnly(['seo'])`), menunggu jawaban pertanyaan 1. `counterUpdate()` dan cabang seller tidak berubah.
- `delete`: superadmin hanya bila `unownedBusiness(resource.data.business_id)`. Larangan hapus produk bersaldo tetap.
- `admin_lock` tidak boleh ditulis dari browser oleh siapa pun (create harus tanpa field ini atau `null`; update tidak boleh mengubahnya). Cabang seller juga menolak `is_active` menjadi `true` bila `resource.data.get('admin_lock', null) != null`.
- `bisnis` `delete`: superadmin hanya bila `owner_uid` null. Edit `bisnis` berpemilik oleh superadmin tetap boleh seperti sekarang (keputusan pemilik); `owner_uid` tetap terkunci seperti sekarang.
- Larangan field stok di `produk` tetap berlaku di semua cabang.

Penonaktifan toko berpemilik lewat Admin SDK, jadi tidak terhalang Rules.

Tes rules baru (`describe('katalog: toko berpemilik dikelola seller')`):

- Superadmin gagal update, delete, dan create produk/jasa di `toko-a`.
- Superadmin gagal memindahkan produk `toko-lama` ke `toko-a`.
- Superadmin berhasil create, update, delete produk/jasa di `toko-lama`.
- Superadmin berhasil mengubah hanya `seo` di `p-b`, tetapi gagal mengubah `seo` bersama `is_active`.
- Siapa pun gagal menulis `admin_lock` dari browser. Seller A gagal mengaktifkan produk yang `admin_lock`-nya terisi, tetapi berhasil mengubah field lain yang diizinkan.
- Superadmin gagal menghapus `bisnis/toko-a` (berpemilik), berhasil menghapus `bisnis/toko-lama`, dan tetap berhasil mengedit `bisnis/toko-a`.
- Seller A dan penghitung publik tetap seperti tes baris 195–208 dan 255–270.
- Seed baru di `beforeEach` (baris 60–79): `produk/p-lama` dan `jasa/j-lama` dengan `business_id: 'toko-lama'`.

## 8. Fase

Urutan: 1 → 2, 1 → 3, 4 boleh paralel dengan 1–3, 5 butuh 3 dan 4, 6 butuh 5, 7 terakhir. Rules Fase 4 **jangan dideploy ke nonprod sebelum Fase 6 selesai**. Kalau dideploy lebih dulu, halaman edit lama gagal dengan "Akses data ditolak" untuk toko berpemilik.

### Fase 1 — Logika metrik dan endpoint Monitoring

- Tulis `jakartaDayWindow`, `lib/marketplace/admin-metrics.ts`, dan pemisahan fungsi opsi di `lib/server/marketplace.ts` baris 128–134.
- Tulis `platformMetrics(days)` di `lib/server/admin-monitoring.ts`, berdasarkan versi lama (`git show f3bd6bb^:lib/server/platform-marketplace.ts`, baris 75–98). Batasnya dinaikkan dari 5.000 ke 20.000 seperti `ojekMetrics`. Pengajuan seller tidak lagi dihitung.
- Tulis `app/api/admin/monitoring/route.ts`.
- Tes unit: GMV mengabaikan ongkir, diskon dikurangi, tidak negatif. Pesanan `refund_pending`, `menunggu`, `dibatalkan`, dan `kedaluwarsa` tidak masuk GMV. Pesanan 23.30 WIB dan 00.30 WIB masuk hari yang berbeda. Panjang tren 7/30/90.
- Tes server: angka dari seed campuran, pesanan di luar rentang diabaikan, `days=14` ditolak, seller aktif hanya toko aktif berpemilik, route tanpa sesi 401 dan pelanggan 403.

**Selesai bila:** `npx vitest run tests/unit` dan `npm run test:server` lulus, `npx tsc --noEmit` lulus, tes `marketplace.test.ts` lama tetap lulus.

### Fase 2 — Monitoring di `/admin`

- Pindahkan `RealChart` ke `TrendChart.tsx` dengan seri sebagai props. Grafik lama tetap memakai seri Pengunjung dan Klik Item.
- Bagian baru di atas: judul "Transaksi", pilihan rentang 7/30/90 (gaya `.filterPills`), empat `StatCard`: Pesanan, GMV (format Rupiah), Batal/kedaluwarsa, Seller aktif.
- Satu `TrendChart` dengan pil "Pesanan" (pesanan dan batal) dan "GMV". Dua skala berbeda tidak digabung dalam satu grafik.
- Data diambil saat halaman dibuka dan saat rentang diganti. Tidak ada pengambilan berkala.
- Isi lama (baris 574–832) dibungkus bagian "Minat pengunjung" dengan catatan pendek bahwa jasa dan Ojek masih lewat WhatsApp. Logika `subscribeAnalytics` tidak diubah.
- Error endpoint tampil di kartu transaksi saja. Minat pengunjung tetap jalan.

**Selesai bila:** halaman tampil benar di emulator dengan data seed, ganti rentang hanya memanggil satu endpoint, tampilan 1440 px dan 390 px rapi (kartu 4 → 2 → 1 kolom lewat `@media` baris 126–127), dan build lulus.

### Fase 3 — Kolom baru di `/admin/umkm`

- Tulis `shopAggregates()` dan `app/api/admin/umkm/route.ts`.
- Di `umkm/page.tsx`: panggil `getAdminShops()` bersama `loadData()` (baris 46–58). Bila gagal, kolom baru menampilkan "—" dan tabel tetap tampil, seperti `ownerError`.
- Kolom baru setelah Pemilik: "Pesanan & GMV 30 hari" (`4 · Rp120.000`), "Kesiapan checkout" (lencana Siap / Belum siap, kekurangan sebagai teks kecil), "Produk/Jasa aktif" (`6 / 1`).
- Nama toko (baris 315) jadi `Link` ke `/admin/umkm/{id}`.
- Header (baris 184–208): tambah tombol "Import produk" ke `/admin/produk/import` dan "Import jasa" ke `/admin/jasa/import`.
- Tes server: agregat per toko benar dan tidak bocor antar toko. Tiap kode kesiapan punya satu kasus: tanpa pemilik, tanpa pembayaran, QRIS tanpa gambar, antar tanpa ongkir valid, tanpa produk berstok, toko siap. Produk `deletedAt` tidak dihitung.

**Selesai bila:** tes lulus, angka di tabel sama dengan tes server untuk data seed, dan tabel bisa digeser horizontal di 390 px tanpa memotong kolom Aksi.

### Fase 4 — Rules toko berpemilik dan endpoint nonaktifkan

- Ubah `firestore.rules` sesuai bagian 7. Tulis tes rules.
- Tulis `deactivateCatalogItem()` dan `app/api/admin/umkm/[id]/deactivate/route.ts`.
- Tes server:
  - Superadmin menonaktifkan produk dan jasa toko berpemilik. Dokumen berubah, satu audit dengan field persis bagian 3.
  - Toko tanpa pemilik juga bisa. Audit `owner_uid: null`.
  - Alasan 4 dan 501 karakter → 400. Spasi saja → 400.
  - Sesi seller dan pelanggan → 403 di route. `users/{uid}.role` bukan superadmin → 403 di transaksi.
  - Item toko lain → 404. Item sudah nonaktif → 409 tanpa audit kedua.
  - `refreshCatalog()` dipanggil sekali (pakai `vi.mock('@/lib/firestore/catalog-version')`).
  - Item toko berpemilik mendapat `admin_lock`; item toko tanpa pemilik tidak.
  - Seller gagal mengaktifkan item terkunci lewat `/api/seller/produk` dan `/api/seller/jasa` (409), dan berhasil setelah superadmin membuka kunci.
  - Buka kunci: superadmin berhasil, audit unlock tertulis, `is_active` tetap false. Item tanpa kunci → 409. Seller → 403.
  - Daftar produk seller berisi `admin_lock.reason` tanpa `by`.
- Toko Saya: label dan tombol nonaktif untuk item terkunci di tabel produk dan jasa.
- `/admin/umkm`: tombol Hapus disembunyikan untuk toko berpemilik (Rules juga menolak).

**Selesai bila:** `npm run test:rules` dan `npm run test:server` lulus. Jumlah tes rules naik, dan tes baris 219–223 disesuaikan, bukan dihapus.

### Fase 5 — Halaman `/admin/umkm/[id]`

- Tulis `shopDetail()` dan `app/api/admin/umkm/[id]/route.ts`.
- Halaman: tautan kembali ke `/admin/umkm`. Ringkasan dalam kartu: pemilik (email atau "Belum ada pemilik"), area, pembayaran, pemenuhan dan ongkir, kesiapan checkout dengan daftar kekurangan, pesanan dan GMV 30 hari.
- Tab Produk: kolom Produk, Harga, Status, Total klik, Terjual 30 hari, Aksi. Tidak ada kolom stok.
- Tab Jasa: kolom Jasa, Harga (rentang/mulai/hubungi), Status, Total klik, Aksi.
- Aksi toko **tanpa pemilik**: Tambah produk/jasa ke `/admin/produk/tambah?business={id}` atau `/admin/jasa/tambah?business={id}`, Edit, Hapus (lewat `deleteProduk`/`deleteJasa` lama), Aktifkan/Nonaktifkan (lewat `updateProduk`/`updateJasa` lama). Pesan Rules untuk produk bersaldo ditampilkan apa adanya.
- Aksi toko **berpemilik**: "Nonaktifkan" untuk item aktif, membuka `DeactivateModal`; "Buka kunci" untuk item yang `admin_lock`-nya terisi, dengan alasan kunci tampil di baris. Tidak ada Tambah, Edit, atau Hapus. Ada catatan "Produk dikelola seller."
- Setelah aksi, ambil ulang detail sekali.
- Tes server: `sold30` hanya dari `selesai`, pesanan toko lain tidak ikut, respons tidak berisi `stock_available`, `stock_reserved`, `min_stock`, atau `cost_price` (cek kunci tiap item), toko tidak ada → 404.

**Selesai bila:** tes lulus. Di emulator, toko berpemilik hanya punya tombol Nonaktifkan. Edit langsung lewat URL ke produk toko berpemilik ditolak Rules. 390 px: ringkasan satu kolom, tab bisa digeser, tabel di `tableScroll`, modal selebar layar.

### Fase 6 — Sidebar, rute lama, form, dan import

- Hapus Produk dan Jasa dari `NAV_ITEMS` (`layout.tsx` baris 56–57).
- `/admin/produk` dan `/admin/jasa` → `redirect('/admin/umkm')`.
- Form tambah: baca `?business=` dengan `useSearchParams` di dalam `<Suspense>` (Next 16 menolak build tanpa ini). Bila toko berpemilik atau tidak ditemukan, tampilkan pesan dan tombol kembali.
- Form edit dan import sesuai tabel bagian 5.
- Cari sisa tautan `'/admin/produk'` dan `'/admin/jasa'` dengan grep. Yang tersisa hanya rute tambah, edit, dan import.

**Selesai bila:** tidak ada tautan mati, build dan lint berkas yang diubah lulus, dan alur tambah → simpan → kembali ke detail toko jalan di emulator.

### Fase 7 — Dokumen, deploy nonprod, dan UAT

- `CHANGELOG.md`: entri baru di atas.
- `RINGKASAN_PROJECT.md`: baris Superadmin (bagian 1), folder admin (bagian 3), URL `/admin/umkm/[id]` (bagian 4), fitur Monitoring transaksi dan detail UMKM (bagian 6), dan hapus "menu lama UMKM/produk/jasa".
- `agent.md` dan `app/agent.md` bersamaan: catatan pembekuan baris 116 (pembekuan dibuka untuk pekerjaan ini, lalu berlaku lagi), action audit baru, dan baris `admin-master.jsx` di tabel halaman yang menunjuk `/admin/produk`.
- `docs/execution-status.md`: entri tanggal kerja dan baris "Data lama" di tabel terbuka.
- `docs/release-checklist.md`: Rules baru ikut rilis bersama aplikasi, dan butir baru "Pastikan tidak ada pesanan demo (`orders.demo == true`) di prod" sebelum deploy aplikasi.
- Berkas dokumen di atas sedang punya perubahan lokal yang belum di-commit. Tambahkan isi, jangan timpa.
- Deploy Rules ke nonprod (`firebase deploy --only firestore:rules`). Indeks tidak berubah.
- UAT nonprod: lima skenario (Monitoring 7/30/90, kolom UMKM, detail toko tanpa pemilik, detail toko berpemilik + nonaktifkan, import dengan toko berpemilik). Catat di `docs/uat-nonprod.md`.

**Selesai bila:** semua tes, TypeScript, dan build lulus. Rules aktif di nonprod. UAT tercatat.

## 9. Indeks

Tidak ada indeks baru.

| Query | Indeks |
|---|---|
| `orders` range `createdAt` | single-field otomatis |
| `orders` `businessId ==` + range `createdAt` + `orderBy createdAt desc` | sudah ada (`businessId` ASC, `createdAt` DESC) |
| `bisnis` `is_active ==` + `owner_uid >` | sudah ada |
| `produk`/`jasa` `is_active ==` atau `business_id ==` | single-field otomatis |

Jangan tambahkan filter `paymentStatus` ke query pesanan. Itu butuh indeks komposit baru dan tidak perlu karena penyaringan di memori.

## 10. Risiko

- **Biaya baca.** Membuka `/admin` membaca semua pesanan dalam rentang. `/admin/umkm` membaca pesanan 30 hari serta semua produk, jasa, dan toko aktif. Pemilik sudah menerima biaya ini. Bila pesanan per bulan mendekati ribuan, ganti ke `count()`/`sum()` per hari.
- **Rules menambah `get()`** pada setiap tulis katalog oleh superadmin. Batasnya 10 per permintaan, masih jauh.
- **Rules memutus alur lama.** Edit produk toko berpemilik dari form lama langsung gagal. Karena itu Fase 6 harus selesai sebelum deploy.
- **Produk tanpa `business_id`** tidak lagi bisa ditulis superadmin. Cek data nonprod dan prod sebelum rilis.
- **Superadmin masih bisa mengubah, menonaktifkan, dan menghapus dokumen `bisnis` berpemilik** dari `/admin/umkm` (`firestore.rules` baris 95–99, tombol Hapus di `umkm/page.tsx` baris 352–359). Ini di luar keputusan 6. Lihat pertanyaan 4.
- **Pemisahan fungsi opsi checkout** menyentuh `lib/server/marketplace.ts`. Ubah tanpa mengubah perilaku, dan jalankan seluruh tes server.
- **`useSearchParams` tanpa Suspense** membuat build gagal.
- **Terjual 30 hari memakai waktu pesanan dibuat**, jadi bisa berbeda dengan estimasi inventaris seller yang memakai waktu selesai.
- **Gaya admin**: warna hanya dari palet `agent.md`. Jangan ubah `theme-dashboard.css`. Cukup tambah kelas di modul CSS halaman.

## 11. Keputusan pemilik atas pertanyaan terbuka (1 Desember 2026)

1. **SEO toko berpemilik:** boleh, khusus field `seo`. Pengecualian Rules di bagian 7 dipakai.
2. **Alasan penonaktifan:** disimpan juga di dokumen produk/jasa (`admin_lock`, bagian 3) dan tampil di Toko Saya.
3. **Seller mengaktifkan kembali:** tidak bisa selama `admin_lock` terisi. Superadmin membuka kunci dari detail UMKM; item tetap nonaktif sampai seller mengaktifkannya.
4. **Toko berpemilik di `/admin/umkm`:** hapus dilarang (Rules dan tombol disembunyikan), edit data toko tetap boleh.
5. **Pesanan demo:** ikut dihitung. Sebelum rilis prod, pastikan prod tidak berisi pesanan demo.
6. **Tambah produk untuk toko berpemilik:** tidak boleh (asumsi plan; menunggu konfirmasi pemilik saat plan disetujui).

## 12. Setelah rencana selesai (1 Desember 2026)

Pemilik meminta perapian tampilan setelah Fase 7. Rinciannya ada di [CHANGELOG](../../CHANGELOG.md). Dua hal di sana bertentangan dengan catatan di bagian 10:

- `theme-dashboard.css` **diubah** atas permintaan pemilik. Reset `a`/`button` sekarang `:where()`, dan tombol utama memakai `--color-primary` (hover `--color-dark`), bukan `--color-accent`.
- Kolom Kesiapan checkout di `/admin/umkm` tampil per poin dengan `READINESS_SHORT_LABELS`.
