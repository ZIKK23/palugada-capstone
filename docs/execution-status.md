# Status eksekusi plan ? 12 November 2026

Branch: `feat/execute-marketplace-plan`. Perubahan lokal, tidak ada push. Dokumen asesmen awal tetap merepresentasikan snapshot baseline sebelum implementasi ini.

## Implementasi dan hasil

Fase 3 mempunyai implementasi lokal untuk produk/jasa/settings Toko Saya, endpoint dengan ownership server-side, transaksi audit dan rules sumber stok/settings. Saldo awal hanya pada create; perubahan stok berikutnya menunggu modul inventaris. Penghapusan katalog dilakukan dengan nonaktifkan, bukan hard delete produk bersaldo. Tidak ada library aplikasi baru.

74 tes lulus di Firestore/Auth Emulator demo-palugada (45 rules, 23 server, 6 unit). Typecheck dan lint berkas terkait lulus; /toko HTTP 200, endpoint seller tanpa sesi HTTP 401. Keberhasilan ini tidak membuktikan rules sumber telah aktif di cloud atau UAT sudah selesai.

## Gate yang masih terbuka

Service account palugada-nonprod belum tersedia pada path yang dapat diverifikasi. Konfigurasi web .env.nonprod dan login aplikasi tidak menggantikan credential Admin SDK. User menyatakan key sudah disimpan, tetapi file belum ditemukan pada direktori proyek, .credentials, maupun unduhan bernama proyek yang cocok. Jangan mengklaim backend nyata siap sebelum file dan project_id-nya terverifikasi.

Akun uji buyer dan calon seller telah diregistrasikan pada nonprod; profil awal keduanya pelanggan. Calon seller belum diaktifkan. Tidak ada password/key yang dicatat di repository. Setelah credential tersedia, uji alur pengajuan/persetujuan dan UI seller, lalu tutup gate Fase 3 sebelum Fase 4.

K4?K11 sudah disepakati di PLAN_EKSEKUSI_PRD.md. Fase 4?9 belum diimplementasikan. Rules belum di-deploy; tidak ada migrasi, rilis produksi, commit baru atau push pada sesi eksekusi ini.

## Menjalankan tes

Firebase CLI 14.27.0 dipakai sementara dari cache tool, bukan dependency aplikasi. Java 23 tersedia. Port default 8080 digunakan proses lain; konfigurasi pengujian lokal terpisah memakai Firestore 18080 dan Auth 19099. Artifact CLI/emulator, log dan konfigurasi pengujian lokal berada di luar tracking; tidak memengaruhi server aplikasi nonprod di port 3000.

Gunakan project demo-palugada untuk tes; jangan menjalankan tes server terhadap nonprod/prod. Selesaikan unduhan emulator terlebih dahulu; CLI dapat gagal bila watcher rules mendeteksi perubahan ketika emulator belum selesai diunduh.
