# Keterlacakan kebutuhan dan gap

Tanggal asesmen: 12 November 2026. Baseline kode: `4b80be9c6ad81831d1c987e574732e34cb3a1c12`; branch kerja `docs/initial-project-assessment`.

Bukti implementasi berarti berkas/logika tersedia; alur tulis belum dicoba pada layanan. Koleksi privat/planned tidak dianggap telah ada hanya dari rencana.

| Kebutuhan/sumber PRD | Data/kontrak | Implementasi baseline | Gap/aksi berikutnya |
|---|---|---|---|
| Penemuan §7.1 | produk, jasa, bisnis, kategori | Halaman publik dan mapper tersedia; empat sampel koleksi aktif terbaca | Paginasi belum ada; runtime detail perlu diuji |
| Akun/role §5/§11 | users, custom claims, bisnis.owner_uid | AuthContext, helper, guard dan rules sumber tersedia | Provider/rules aktif belum diverifikasi |
| Pengajuan §7.4/§8.1 | seller_applications, bisnis, users, audit_logs | Form profil, antrean admin, endpoint approve/reject dan transaksi tersedia | Credential server belum ditemukan; alur writes dan claims tidak diuji |
| Toko Saya §8.2/§8.8 | business_id, bisnis; setting/payment/fulfillment direncanakan | Ringkasan toko saja pada app/(dashboard)/toko/page.tsx | CRUD/settings seller Fase 3; keputusan K4 jasa |
| Cart/checkout §7.2 | cart_items, addresses, orders dan history direncanakan | Belum ditemukan route/model operasional pada baseline | Validasi harga, split toko, snapshot, reservasi atomik, idempotensi Fase 4 |
| Pembayaran §7.3 | status bayar terpisah dari fulfillment; QRIS/tunai | Belum ada checkout/payment internal | K6–K8: bukti, timeout, refund, ongkir; konflik COD/transfer proposal |
| Promo/CRM §8.6–8.7 | promos, contacts direncanakan | Belum ditemukan implementasi | Fase 5, K9 aturan kombinasi; dedup per toko |
| Inventaris/Purchasing §8.4 | stock_available/reserved, stock_movements, materials, purchases direncanakan | Belum ditemukan implementasi | Fase 6; traceability dan rekonsiliasi stok |
| Forecast §8.4/§11 | histori 14 hari (PRD), satuan dan horizon | Belum ditemukan model/forecast | K10; konflik proposal minimal 28 hari, benchmark dan holdout |
| Keuangan §8.5 | ledger_entries, sumber order/pembelian | Belum ditemukan ledger terintegrasi | Fase 7; gross/net/refund; konflik kas sederhana proposal |
| Superadmin §9 | pengajuan, ulasan, kategori, seo, analytics | Panel tersedia, termasuk CRUD operasional legacy | Pangkas legacy setelah seller siap; audit moderasi belum lengkap |
| Ojek §7.5 | ojek: nama/deskripsi/jam/WhatsApp direncanakan | Belum ditemukan modul CRUD/route dedicated | Fase 8; tanpa driver dashboard/checkout |
| Jasa §6 | jasa dengan price_type, availability | Katalog/detail/kontak tersedia | Booking tidak disepakati PRD; jangan implementasikan dari proposal saja |
| Kualitas §12–13 | matriks akses, transaksi, audit dan usability | 43 deklarasi tes rules + 11 server pada tests/ | Jumlah deklarasi bukan hasil tes sesi ini; bukti runtime tercatat terpisah |

Sumber kode: `lib/firestore/types.ts:1`, `lib/firestore/data-loader.ts:1`, `lib/server/seller-applications.ts:1`, `app/(dashboard)/toko/page.tsx:1`, `tests/rules/firestore.rules.test.ts:1`, `tests/server/seller-applications.test.ts:1`. Roadmap dan pertanyaan: PLAN_EKSEKUSI_PRD.md Fase 3–9 dan K4–K11.

Nonfungsional yang wajib dibuktikan kemudian: mobile tanpa overflow, pengujian lintas akun/toko, query terukur, transaksi bebas stok negatif/duplikasi, histori audit, aksesibilitas dan format lokal. Tidak ada capaian SUS/UAT/forecast atau deployment yang difabrikasi.
