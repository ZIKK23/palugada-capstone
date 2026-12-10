# Pemeriksaan keamanan sebelum rilis Vercel

Gunakan source `main`, Firebase Emulator, dan Preview `palugada-nonprod` yang
telah disetujui. Catat temuan dengan file/endpoint, dampak dan perubahan yang
diperlukan. Laporkan hasil emulator dan hasil Preview secara terpisah.

- Tinjau kondisi WIF dan role service account setiap lingkungan. Pastikan Preview
  hanya menerima project nonprod. Uji token yang segar dan operasi Firebase Auth
  serta Firestore di Preview.
- Tinjau batas Edge dan Node.js, scope sesi dan pemeriksaan origin. Periksa bahwa
  API key, kredensial OAuth, dan `CRON_SECRET` dibaca dari rahasia server dan
  absen dari `.next/static`. Catat nama konfigurasi dan lokasi temuan saja.
- Cocokkan jalur cache dengan query anonim katalog aktif. Pastikan cache tidak
  memuat atribut privat dan perubahan produk mengubah versi yang dibaca instance
  lain. Ukur kuota baca dan ukuran respons.
- Periksa akses buyer, seller dan superadmin pada daftar pesanan, checkout, serta
  perubahan stok. Jalankan tes transaksi emulator untuk perubahan status yang
  bersamaan.
- Verifikasi pembatasan endpoint cron dan retensi harian. Rilis produksi
  membutuhkan persetujuan terpisah sesuai [checklist](../release-checklist.md).
