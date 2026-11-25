# Asesmen Firebase baca-saja

> **Catatan historis.** Isi dokumen ini menggambarkan kondisi 12 November 2026 dan tidak diperbarui. Kondisi terkini ada di [status eksekusi](execution-status.md).

Tanggal asesmen: 12 November 2026. Baseline kode: `4b80be9c6ad81831d1c987e574732e34cb3a1c12`; branch kerja `docs/initial-project-assessment`.

**Confirmed** = bukti langsung pada kode/dokumen/observasi yang disebut. **Inferred** = interpretasi yang perlu validasi. **Unknown** = belum ada akses/bukti. **Conflict** = perbedaan antar sumber. Kode tersedia bukan bukti fitur telah lulus UAT; status historis changelog dibedakan dari pemeriksaan sesi ini.

## Koneksi dan cakupan

Confirmed: konfigurasi `.env.nonprod`, konstanta `FIREBASE_ENV` dan alias default `.firebaserc` mengarah ke **palugada-nonprod**. Alias prod `ecommerce-banjarsari` ada pada `.firebaserc` tetapi tidak diakses (`next.config.ts:11`, `.firebaserc:1`).

Empat query REST `documents:runQuery` berhasil terhadap Firestore `(default)` proyek palugada-nonprod: satu query per koleksi `produk`, `jasa`, `bisnis`, `kategori`, filter `is_active == true`, `limit: 1`, tanpa login. POST runQuery adalah operasi baca, bukan penulisan dokumen. Setiap query mengembalikan satu dokumen. Nama field dan tipe dicatat; nilai/ID dokumen tidak diekspor. Ini bukan inventaris lengkap atau hitungan populasi koleksi.

Service account yang dirujuk env tidak ditemukan. Tidak ada akses Admin SDK/Console/IAM yang terverifikasi; credential server belum bisa dicocokkan project_id-nya. Tidak ada pembuatan akun/token, perubahan claims, seed, migrasi, upload, deployment, perubahan rules/indeks atau penulisan database.

## Layanan

| Layanan | Status bukti |
|---|---|
| Cloud Firestore | Confirmed aktif dan empat query publik berhasil |
| Authentication | Confirmed integrasi SDK dan alur email/Google di kode; provider/config layanan aktual dan daftar akun Unknown, login tidak dicoba |
| Storage | SDK/helper/config tersedia; UI gambar memakai kompresi Base64. Pemanggil helper upload tidak ditemukan di jalur aplikasi yang diperiksa; bucket/rules/objek aktual Unknown |
| Analytics | Inisialisasi Firebase Analytics dan event Firestore ada di kode; konfigurasi/pengumpulan Analytics aktual belum diverifikasi |
| Realtime Database | Tidak ditemukan konfigurasi/pemanggilan pada sumber yang diperiksa; layanan aktual Unknown |
| Hosting/Functions | Tidak ada target hosting/functions pada firebase.json; rencana memilih Vercel (K2). Deployment aktual Unknown |

Sumber integrasi: `lib/firebase.ts:1`, `lib/imageUtils.ts:1`, `lib/storage.ts:1`, `lib/firestore/analytics.ts:375`, `PLAN_EKSEKUSI_PRD.md:170`.

## Struktur sampel teramati

| Koleksi | Cakupan | Nama field dan tipe REST |
|---|---|---|
| `produk` | read_success; sampel 1 | business_id: stringValue; category_id: stringValue; product_name: stringValue; product_description: stringValue; product_price: integerValue; slug: stringValue; whatsapp_number: stringValue; marketplace: nullValue; media_sosial: nullValue; thumbnail_url: nullValue; is_active: booleanValue; deletedAt: nullValue; createdAt: timestampValue; updatedAt: timestampValue |
| `jasa` | read_success; sampel 1 | business_id: stringValue; category_id: stringValue; service_name: stringValue; service_description: stringValue; minimum_price: integerValue; maximum_price: integerValue; price_type: stringValue; is_negotiable: booleanValue; whatsapp_number: stringValue; marketplace: nullValue; availability_type: stringValue; slug: stringValue; thumbnail_url: nullValue; is_active: booleanValue; deletedAt: nullValue; createdAt: timestampValue; updatedAt: timestampValue; like_count: integerValue; clickCount: integerValue |
| `bisnis` | read_success; sampel 1 | business_name: stringValue; owner_name: stringValue; business_phone: stringValue; area_name: stringValue; business_address: stringValue; business_description: stringValue; marketplace: nullValue; slug: stringValue; business_logo_url: nullValue; deletedAt: nullValue; createdAt: timestampValue; latitude: doubleValue; longitude: doubleValue; is_active: booleanValue; updatedAt: timestampValue; owner_uid: nullValue |
| `kategori` | read_success; sampel 1 | category_name: stringValue; category_type: stringValue; slug: stringValue; icon: stringValue; is_active: booleanValue; deletedAt: nullValue; createdAt: timestampValue; updatedAt: timestampValue |

Sampel produk tidak memiliki `clickCount`/`like_count`, sementara sampel jasa memilikinya; mapper menyediakan nilai default. Sampel bisnis memiliki `owner_uid: null` (tipe, bukan identitas), sehingga contoh tersebut belum tertaut. Satu sampel tidak membuktikan ketidakkonsistenan seluruh database.

## Kontrak dari kode, belum diobservasi pada layanan privat

`users`: role, business_id, profil; `seller_applications`: data usaha/status/keputusan; `audit_logs`: action, actor_uid, target, waktu. Ulasan mengacu item/user; analytics mengacu business/product/service dan session. Produk/jasa menghubungkan bisnis dan kategori memakai ID string, bukan otomatis DocumentReference (`lib/firestore/types.ts:1`, `lib/server/seller-applications.ts:1` ). Koleksi privat, ulasan dan analytics tidak dibaca dalam sesi ini.

## Query dan indeks

Publik mengambil koleksi aktif lalu mengurutkan/filter di memori tanpa limit/paginasi (`lib/firestore/data-loader.ts:133`). Analitik panel berlangganan event terbaru; ulasan memakai equality item/type dengan orderBy createdAt dan fallback tanpa orderBy (`lib/firestore/analytics.ts:7`, `lib/firestore/reviews.ts:33`). `firestore.indexes.json` kosong. Indeks terpasang Unknown; kebutuhan composite index tidak boleh dinyatakan pasti hilang hanya dari file kosong.

## Temuan keamanan dan integritas sumber

1. Rules sumber membatasi katalog ke aktif/pemilik/superadmin, mencegah role/owner diubah browser, dan mengunci keputusan seller ke server (`firestore.rules:52`, `firestore.rules:26`, `firestore.rules:138`). Namun CHANGELOG menyatakan rules Fase 1–2 belum di-deploy. Kesetaraan rules sumber dan rules aktif Unknown; jangan klaim hardening sudah berlaku di layanan.
2. Rules sumber `analytics_events` mengizinkan create tanpa autentikasi/validasi schema; ini risiko spam, biaya dan polusi metrik yang perlu ditinjau, bukan exploit yang diuji (`firestore.rules:157`).
3. Counter klik publik dan suka ±1 belum memberikan batas frekuensi/nonnegatif atau dedup server. Favorit disimpan localStorage; angka bukan bukti jumlah pengguna unik (`firestore.rules:41`, `context/FavoritesContext.tsx:1`).
4. Satu ulasan per pengguna/item diperiksa dengan query lalu addDoc pada klien; rules tidak menjamin keunikan kombinasi. Inferred: request bersamaan bisa menghasilkan ganda. Tidak diuji dengan writes (`lib/firestore/reviews.ts:119`, `firestore.rules:102`).
5. `users` pada tipe memakai display_name/photo_url, sedangkan helper/context memakai displayName/photoURL. Ini perbedaan kontrak statis; sampel user privat tidak diambil (`lib/firestore/types.ts:104`, `lib/auth.ts:30`).
6. Gambar Base64 dan fetch koleksi penuh memperbesar payload. Backup, retensi, indeks aktif dan riwayat migrasi tidak diverifikasi; tidak ada migrasi dijalankan.

## Rekomendasi yang tidak dieksekusi

Utamakan akses baca rules/indeks dan matriks role/ownership, rekonsiliasi data lama sebelum aktivasi seller, serta tes rules pada emulator terisolasi. Rancang backup dan rollback sebelum migrasi, gunakan migrasi bertahap idempoten dengan dry-run dan persetujuan terpisah, jangan menghapus data lama sebagai cara merapikan schema. Pertimbangkan paginasi, validasi event dan pembatasan biaya setelah pengukuran. Tidak ada rekomendasi yang otomatis menjadi izin deploy.
