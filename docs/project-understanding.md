# Pemahaman proyek PALUGADA

> **Catatan historis.** Isi dokumen ini menggambarkan kondisi 12 November 2026 dan tidak diperbarui. Kondisi terkini ada di [status eksekusi](execution-status.md).

Tanggal asesmen: 12 November 2026. Baseline kode: `4b80be9c6ad81831d1c987e574732e34cb3a1c12`; branch kerja `docs/initial-project-assessment`.

**Confirmed** = bukti langsung pada kode/dokumen/observasi yang disebut. **Inferred** = interpretasi yang perlu validasi. **Unknown** = belum ada akses/bukti. **Conflict** = perbedaan antar sumber. Kode tersedia bukan bukti fitur telah lulus UAT; status historis changelog dibedakan dari pemeriksaan sesi ini.

## Latar belakang dan sasaran

Confirmed sebagai kebutuhan: katalog UMKM/jasa Banjarsari akan dikembangkan menjadi marketplace produk dan alat operasional satu toko per seller. Sasaran pengguna mencakup pengunjung, pelanggan, seller dan superadmin (`PRD.md:12`, `PRD.md:37`, `PRD.md:43`). Proposal lokal menambahkan konteks Desa Banjarsari, Bayongbong, Garut dan kebutuhan BUMDes (proposal I.1–I.6). Penetapan problem owner dan persetujuan pilot belum diverifikasi; kolom persetujuan pada Lampiran A proposal masih kosong.

## Arsitektur terkonfirmasi

- Next.js 16.2.9, React/React DOM 19.2.4, TypeScript, Firebase client ^12.15.0, firebase-admin ^14.1.0; CSS/CSS Modules, lucide-react, xlsx (`package.json:17`). Ini deklarasi manifest, bukan jaminan versi dependency transitif yang terpasang.
- Route groups `(public)`, `(akun)`, `(dashboard)`; endpoint keputusan seller di `app/api/admin/seller-applications/[uid]/approve|reject/route.ts`. Server memakai Admin SDK secara lazy (`app/layout.tsx:1`, `lib/server/admin.ts:48`).
- Klien memakai Firebase Auth dan Firestore. Role aplikasi `pelanggan|seller|superadmin`; UI membaca dokumen user, rules sumber membaca custom claims, endpoint memverifikasi ID token lalu membaca role dokumen user (`context/AuthContext.tsx:5`, `firestore.rules:20`, `lib/server/session.ts:22`).
- Kepemilikan seller pada rules memerlukan role seller, claim `business_id`, serta `bisnis.owner_uid`; penautan owner hanya lewat server (`firestore.rules:26`, `lib/server/seller-applications.ts:28`).
- Environment dipilih melalui `FIREBASE_ENV = nonprod`; file `.env.nonprod`, lalu environment hosting. Admin SDK memeriksa kesamaan project credential dan browser (`next.config.ts:11`, `lib/server/admin.ts:55`).

## Alur dan batas sistem

Confirmed dalam kode: penemuan produk/jasa → detail → WhatsApp/marketplace eksternal; registrasi/login/profil; favorit lokal; ulasan; panel CRUD/import/SEO/analitik; pengajuan seller dan persetujuan/penolakan; Toko Saya masih ringkasan (`app/(public)/page.tsx:1`, `app/(akun)/profile/SellerApplicationCard.tsx:1`, `app/(dashboard)/toko/page.tsx:12`).

Persetujuan seller melakukan transaksi Firestore untuk pengajuan, bisnis, user dan audit, kemudian menyinkronkan custom claims di luar transaksi; pengulangan approve memulihkan claims tanpa membuat toko kedua (`lib/server/seller-applications.ts:37`, `lib/server/seller-applications.ts:103`). Pemulihan lintas Firestore/Auth harus diperhatikan saat pengujian; tidak dinyatakan atomik lintas dua layanan.

Planned, belum ditemukan implementasinya pada baseline: seller CRUD/settings lengkap, cart, checkout/order internal, reservasi stok, promo/CRM, purchasing/ledger dan forecast. `PLAN_EKSEKUSI_PRD.md` menempatkannya pada Fase 3–9. Ojek ditargetkan direktori WhatsApp tanpa akun driver; jasa belum mencakup checkout (`PRD.md:80`, `PLAN_EKSEKUSI_PRD.md:102`).

## Persyaratan nonfungsional

PRD menuntut mobile-first, paginasi, akses lintas toko yang dibatasi, keandalan transaksi/idempotensi, auditabilitas, aksesibilitas dan format lokal (`PRD.md:242`). Proposal III.3.3 menyebut target SUS 68 dan penyelesaian tugas 80%; ini target yang memerlukan persetujuan, bukan hasil sesi ini.

## Konflik dan keputusan terbuka

| Status | Sumber | Temuan |
|---|---|---|
| Conflict | PRD §2 vs kode/CHANGELOG Fase 1–2 | PRD masih menyebut admin/pelanggan dan route lama; kode memakai tiga role serta route groups baru |
| Conflict | RINGKASAN_PROJECT §2, §7 vs app/api, lib/server, firestore.rules, .git | Klaim tidak ada backend/rules/repository dan firebase-admin mati sudah usang |
| Conflict | agent.md/app/agent.md vs .env.example, next.config.ts | Panduan .env.local dan contoh toko/nama/harga tertinggal; konfigurasi aktif memakai .env.nonprod dan model bisnis/product_name |
| Conflict | Proposal II.2.3 vs PRD §8.4/§11 | Proposal mensyaratkan 28 hari lengkap dan beberapa benchmark; PRD merencanakan estimasi histori 14 hari |
| Conflict | Proposal III.3.1 vs PRD §7.3 | Proposal COD/transfer; PRD tunai/QRIS manual |
| Conflict | Proposal alur booking jasa vs PRD §6 | Proposal membahas booking jasa; PRD mengecualikan checkout jasa dan menunggu proses terpisah |
| Conflict | Proposal Bab I vs III.2–III.3.1 | Web/mobile, integrasi driver dan ERP luas versus web responsif, direktori ojek dan kas sederhana |
| Unknown | PLAN bagian K4–K11 | Ownership jasa, tombol eksternal, bukti/timeout QRIS, refund, ongkir, kombinasi promo, forecast dan metrik perlu keputusan |

Usia dokumen dan bagian yang lebih spesifik dipakai sebagai konteks, bukan bukti persetujuan scope baru. Daftar pustaka proposal merujuk repository lain (`joshuatheop/Capstone-Banjarsari`); hubungannya dengan baseline ini belum diverifikasi.

## Validasi aktual

Status runtime: **berjalan dan smoke test HTTP lulus**. URL: http://localhost:3000.

- GET /login: HTTP 200
- GET /register: HTTP 200
- POST /api/admin/seller-applications/inspection-no-write/approve: HTTP 401

Firebase diperiksa hanya melalui empat query publik berfilter aktif dengan limit 1; tidak ada login, seed, migrasi atau perubahan data. Pengujian browser interaktif/UAT belum dilakukan. Aplikasi existing dapat mencatat kunjungan otomatis ketika pengguna membuka halaman di browser (`components/shared/Navbar.tsx:28`); smoke test HTTP tidak menjalankan JavaScript browser.
