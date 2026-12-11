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
npm run test:unit
npx tsc --noEmit
npm run build
```

## Konfigurasi Firebase

Salin konfigurasi publik dari [.env.example](.env.example) ke `.env.nonprod` untuk proyek
nonprod. Untuk `npm run dev`, isi `FIREBASE_API_KEY` di `.env.local`.
Simpan file JSON service account lokal di luar repository dan atur
`FIREBASE_SERVICE_ACCOUNT_PATH` untuk fitur yang memakai Firebase Admin.

## Hosting Vercel

Vercel menjalankan aplikasi di `sin1` (Singapura), dekat Firestore produksi di
Jakarta. Firestore dan Firebase Authentication tetap di Firebase Spark.
Production memakai `ecommerce-banjarsari`. Preview dan Development memakai
`palugada-nonprod`. Atur kedua ID project serta konfigurasi WIF di Vercel
mengikuti [contoh environment](.env.example) dan [checklist rilis](docs/release-checklist.md).

| Variabel | Production | Preview dan Development |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `GCP_PROJECT_ID` | `ecommerce-banjarsari` | `palugada-nonprod` |
| `NEXT_PUBLIC_SITE_URL` | `https://palugada.banjarsarigarut.id` | URL staging tetap atau URL lokal |
| `APP_ORIGIN` | `https://palugada.banjarsarigarut.id` | Kosong pada Preview |
| `GCP_PROJECT_NUMBER`, `GCP_WORKLOAD_IDENTITY_POOL_ID`, `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID`, `GCP_SERVICE_ACCOUNT_EMAIL` | WIF produksi | WIF nonprod |

Route Handler Edge membaca `FIREBASE_API_KEY` dan kredensial OAuth dari
Sensitive Environment Variables. Simpan juga `CRON_SECRET` sebagai variabel
sensitif. Gunakan `NEXT_PUBLIC_` hanya untuk ID project dan URL publik.
Firebase Admin memakai token OIDC Vercel melalui Workload Identity Federation
(WIF). Pengaturan Vercel menggunakan pertukaran token jangka pendek. Doppler
tetap tersedia untuk lingkungan hosting lama selama masa rollback.

Untuk Google OAuth, aktifkan provider Google dan domain yang diizinkan di
Firebase Authentication. Daftarkan `${APP_ORIGIN}/api/account/google`
sebagai redirect URI untuk domain produksi. Untuk Preview, daftarkan URL
callback dari host uji yang stabil dan biarkan `APP_ORIGIN` kosong.

Browser memanggil endpoint Edge melalui sesi cookie HttpOnly. Edge meneruskan
permintaan Firestore dengan sesi pengguna sehingga Firebase Security Rules
tetap berlaku. Operasi Firebase Admin berjalan di backend Node.js.

Pesanan QRIS lewat tenggat diproses saat checkout atau saat daftar pesanan
terkait dibuka. Cron produksi memanggil `/api/maintenance/expire-orders` setiap
hari sekitar pukul 03.15 WIB untuk menyapu pesanan lain dan menghapus event
analitik lewat masa simpan. Vercel Hobby menjadwalkan cron dalam rentang satu jam.

Project dengan paket gratis Firestore dibatasi 50 ribu baca per hari. Bila habis,
data yang belum tersimpan di cache server gagal dimuat ("Data Firebase belum dapat
diproses.") sampai kuota direset (tengah malam waktu Pasifik).
Daftar katalog publik memakai cache Vercel per region selama 15 menit dan diperbarui setelah perubahan katalog. Pakai emulator di bawah untuk terus bekerja bila kuota habis.

## Demo dasbor admin

Clone cabang `main`, siapkan konfigurasi lokal sesuai bagian Firebase, lalu
jalankan `npm install` dan `npm run dev`. Buka
[localhost:3000/admin](http://localhost:3000/admin) dan masuk sebagai superadmin
nonproduksi. Akun dan izin dikelola di Firebase.

Mode demo tampil otomatis pada server pengembangan localhost. Data dibuat oleh
`lib/marketplace/admin-decision-demo.ts` dan tidak perlu diimpor ke database.
Periode 7, 30, dan 90 hari membaca histori yang sama. Prakiraan besok memakai
penjualan selesai dan lunas dari 14 hari penuh terakhir dalam WIB.
Klik **Kembali ke data Firebase** untuk kembali ke dasbor terintegrasi.
Tidak ada berkas data tambahan atau Java yang dibutuhkan untuk mode ini.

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
