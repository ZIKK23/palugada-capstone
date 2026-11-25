# Roadmap implementasi yang diusulkan

> **Catatan historis.** Isi dokumen ini menggambarkan kondisi 12 November 2026 dan tidak diperbarui. Kondisi terkini ada di [status eksekusi](execution-status.md).

Tanggal asesmen: 12 November 2026. Baseline kode: `4b80be9c6ad81831d1c987e574732e34cb3a1c12`; branch kerja `docs/initial-project-assessment`.

Roadmap mempertahankan fase existing PLAN_EKSEKUSI_PRD.md; tidak mengizinkan implementasi fitur/migrasi/deploy pada sesi persiapan ini.

| Fase/prioritas | Tujuan dan luaran | Dependensi dan keputusan | Kriteria penerimaan | Kemajuan/batas bukti dan risiko |
|---|---|---|---|---|
| Validasi Fase 0 / P0 | Environment, dependency dan startup yang dapat diulang; baseline dokumen | Clone, env nonprod; dokumentasikan mode peer dependency | clean install konsisten dengan opsi yang disepakati; runtime dan target proyek diverifikasi | npm ci berhasil dengan --legacy-peer-deps; tanpa flag gagal validasi peer; tracked manifests tetap |
| Validasi Fase 1–2 / P0 | Role/ownership, rules, pengajuan dan approval | Credential server sah, akses rules aktif, lingkungan uji | Tes akses lintas akun/toko dan claims recovery; hanya akun yang disetujui memperoleh toko | Kode + 54 deklarasi tes ada; CHANGELOG menyatakan rules belum deploy; hasil historis belum diverifikasi ulang |
| Fase 3 / P1 | CRUD produk dan settings Toko Saya | K4 jasa, kontrak field, fondasi akses | Seller hanya mengelola toko/produk sendiri termasuk request langsung | Kerangka Toko Saya sudah ada; CRUD/settings belum |
| Fase 4 / P1 | Cart, checkout per toko, payment manual, lifecycle order | K5–K8, Fase 3, alamat/promo/payment contract | Stok terakhir hanya terjual satu kali; retry tidak ganda; status bayar/fulfillment konsisten | Belum ada implementasi; fase transaksi terbesar |
| Fase 5 / P2 | Promo dan CRM | Checkout terpercaya, K9 | Promo tidak lintas toko; kontak dedup per toko | Planned, belum diimplementasikan |
| Fase 6 / P1 | Mutasi stok, bahan/purchasing, forecast | Fase 4, K10 dan konflik 14/28 hari | Saldo dapat ditelusuri; data kurang ditandai; metode dan evaluasi disetujui | Planned; histori belum diketahui; jangan menjanjikan akurasi |
| Fase 7 / P1 | Ledger, laba-rugi, arus kas dan ringkasan toko | Aturan biaya/refund, Fase 4/6 | Dashboard dan ledger cocok; jurnal retry tidak ganda; koreksi terlacak | Planned; istilah laporan formal perlu disepakati |
| Fase 8 / P2 | Moderasi, agregat platform, Ojek dan pemangkasan admin legacy | K11, seller siap; Ojek dapat paralel setelah fondasi disetujui | Audit moderasi; Ojek kontak berizin; admin tidak mengelola operasi seller | Panel legacy ada; target pemisahan belum lengkap |
| Fase 9 / P0 sebelum rilis | Integrasi, emulator, keamanan, UI mobile, UAT; backup/rollback dan pilot | Gate fase sebelumnya, akses dan persetujuan rilis | Defect akses/total/duplikasi selesai; hasil tes terkait commit; persetujuan owner | Belum ada rilis yang diverifikasi; tidak ada deployment sesi ini |

## Prioritas segera

1. Periksa aplikasi lokal; dokumentasikan kendala yang benar-benar terlihat. Status runtime: **berjalan dan smoke test HTTP lulus**. URL: http://localhost:3000.
2. Sediakan service account palugada-nonprod pada path lokal yang dirujuk env, atau environment server yang sah. Jangan kirim key melalui chat/commit.
3. Inspeksi baca rules/indeks aktif; jangan deploy rules pada tahap awal ini. Setelah disetujui untuk fase berikutnya, jalankan tes emulator dan UAT sesuai cakupan yang diizinkan.
4. Putuskan K4–K11 dan selaraskan proposal vs PRD untuk jasa, pembayaran, forecasting, akuntansi dan istilah wilayah.
5. Validasi kompatibilitas peer dependency dan dokumentasikan --legacy-peer-deps; perubahan lockfile jika diperlukan dilakukan terpisah. Mutakhirkan dokumen lama tanpa mengubah kode untuk menyesuaikan narasi.

Tidak ada durasi atau persentase selesai yang ditetapkan tanpa bukti. Status runtime dan pemeriksaan sesi ini tercatat di repository-assessment.md; status historis tersumber dari CHANGELOG.md dan tidak otomatis dianggap hasil verifikasi baru.
