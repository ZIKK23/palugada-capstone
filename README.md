# PALUGADA

Marketplace UMKM dan jasa Kelurahan Banjarsari. Pembeli berbelanja produk lewat
keranjang dan checkout per toko, seller mengelola toko lewat Toko Saya, dan
superadmin mengelola platform. Jasa dan Ojek dihubungi lewat WhatsApp.

Dibangun dengan Next.js 16, React 19, TypeScript, dan Firebase (Firestore dan Auth).

| Dokumen | Isi |
|---|---|
| [RINGKASAN_PROJECT.md](RINGKASAN_PROJECT.md) | Struktur kode, URL, data, dan cara kerja fitur |
| [CHANGELOG.md](CHANGELOG.md) | Status dan catatan perubahan |
| [PRD.md](PRD.md), [PLAN_EKSEKUSI_PRD.md](PLAN_EKSEKUSI_PRD.md) | Kebutuhan produk dan rencana per fase |
| [docs/execution-status.md](docs/execution-status.md) | Hasil dan pekerjaan yang masih terbuka |
| [docs/uat-nonprod.md](docs/uat-nonprod.md) | Panduan dan hasil UAT |
| [agent.md](agent.md) | Aturan desain dan coding |

## Menjalankan

```bash
npm install
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000). Project Firebase dipilih lewat
`FIREBASE_ENV` di [next.config.ts](next.config.ts): `nonprod` untuk pengembangan,
`prod` memakai data asli.

## Tes

Tes rules dan server memakai Firebase Emulator (perlu Java dan Firebase CLI), jadi
tidak menyentuh nonprod atau prod.

```bash
npm run test:rules
npm run test:server
npx vitest run tests/unit
```

## Konfigurasi Firebase

Salin konfigurasi publik dari [.env.example](.env.example) ke `.env.nonprod` untuk proyek
nonprod. Untuk `npm run dev`, isi `FIREBASE_API_KEY` di `.env.local`.
Simpan file JSON service account lokal di luar repository dan atur
`FIREBASE_SERVICE_ACCOUNT_PATH` untuk fitur yang memakai Firebase Admin.

Untuk hosting, pilih konfigurasi Doppler terpisah per lingkungan dan buat
service token baca-saja untuk konfigurasi tersebut. Atur `DOPPLER_TOKEN` sebagai
rahasia runtime server di hosting. Simpan `FIREBASE_API_KEY` dan `CRON_SECRET`
di Doppler. Di App Hosting, Firebase Admin memakai identitas server (tanpa kunci
service account); akun layanan App Hosting butuh role Cloud Datastore User dan
Firebase Authentication Admin. Langkah rilis ada di
[docs/release-checklist.md](docs/release-checklist.md). Isi
`APP_ORIGIN` dengan origin HTTPS situs dan `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
dengan ID proyek Firebase.

[apphosting.yaml](apphosting.yaml) menyiapkan Firebase App Hosting untuk prod dan tidak
berisi nilai rahasia. Prod akan di-hosting di Firebase App Hosting (K2) dan belum dirilis.

Pesanan QRIS yang lewat tenggat dibatalkan oleh job Cloud Scheduler tiap jam yang
memanggil `/api/maintenance/expire-orders`. Job hanya ada di prod. Sebagai langkah terakhir rilis, pasang
dengan `.\scripts\setup-expire-scheduler.ps1` (rencana) lalu tambahkan `-Apply`.
Skrip butuh `gcloud` yang sudah login dan `CRON_SECRET` yang sama dengan Doppler prod.

Untuk masuk lewat Google, simpan `FIREBASE_GOOGLE_CLIENT_ID` dan
`FIREBASE_GOOGLE_CLIENT_SECRET` di Doppler. Daftarkan URL
`${APP_ORIGIN}/api/account/google` sebagai redirect URI di Google Cloud,
dan aktifkan provider Google serta domain situs di Firebase Authentication.

Browser tidak memakai client SDK Firebase; browser memanggil endpoint Edge dengan
cookie HttpOnly. Endpoint meneruskan
operasi Firestore memakai sesi pengguna agar Firestore Security Rules tetap
berlaku. Operasi Firebase Admin yang memerlukan Node.js berjalan di backend.
Integrasi pihak ketiga yang kelak ditambahkan harus membaca rahasia dari
Doppler melalui backend. Gunakan prefiks publik hanya untuk nilai yang boleh
dibaca siapa saja.

Project dengan paket gratis Firestore dibatasi 50 ribu baca per hari. Bila habis,
data yang belum tersimpan di cache server gagal dimuat ("Data Firebase belum dapat
diproses.") sampai kuota direset (tengah malam waktu Pasifik).
Daftar katalog di halaman publik disimpan 15 menit. Pakai emulator di bawah untuk terus bekerja.

## Demo checkout dan Ojek

Jalankan Firebase Auth dan Firestore Emulator dengan proyek `demo-palugada`.
Gunakan terminal kedua untuk mengisi data awal dan menjalankan preview yang
terisolasi dari Firebase nonprod.

```powershell
# Terminal 1
npx --yes --package=firebase-tools@14 firebase emulators:start --only firestore,auth --project demo-palugada

# Terminal 2
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
$env:PALUGADA_DEMO_PASSWORD = Read-Host 'Kata sandi akun demo (minimal 8 karakter)'
node scripts/seed-marketplace-demo.mjs --emulator
Remove-Item Env:PALUGADA_DEMO_PASSWORD
$env:PALUGADA_LOCAL_EMULATOR = '1'
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Akun emulator adalah `buyer.demo@palugada.test`, `seller.demo@palugada.test`,
dan `admin.demo@palugada.test`, dengan kata sandi yang dimasukkan saat seed.
Toko demo menyediakan barang berstok, tunai, QRIS simulasi, ambil, dan antar.
Profil Ojek contoh memperlihatkan pesan WhatsApp. Untuk membuka chat pengemudi,
admin mendaftarkan kontak dengan nomor WhatsApp pengemudi yang valid.

Pengisian data contoh ke Firebase cloud memakai
`node scripts/seed-marketplace-demo.mjs --nonprod` dengan project service
account `palugada-nonprod` lewat `FIREBASE_SERVICE_ACCOUNT_PATH`. Jalankan
tanpa variabel emulator. Seed memakai ID khusus demo dan menambahkan dokumen
yang belum ada. Isi stok, QRIS, dan data milik toko nyata melalui Toko Saya
setelah diverifikasi oleh pemilik toko.
