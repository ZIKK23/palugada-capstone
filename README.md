This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Konfigurasi Firebase

Salin konfigurasi publik dari [.env.example](.env.example) ke `.env.nonprod` untuk proyek
nonprod. Untuk `npm run dev`, isi `FIREBASE_API_KEY` di `.env.local`.
Simpan file JSON service account lokal di luar repository dan atur
`FIREBASE_SERVICE_ACCOUNT_PATH` untuk fitur yang memakai Firebase Admin.

Untuk hosting, pilih konfigurasi Doppler terpisah per lingkungan dan buat
service token baca-saja untuk konfigurasi tersebut. Atur `DOPPLER_TOKEN` sebagai
rahasia runtime server di hosting. Simpan `FIREBASE_API_KEY`,
`FIREBASE_SERVICE_ACCOUNT_JSON`, dan `CRON_SECRET` di Doppler. Isi
`APP_ORIGIN` dengan origin HTTPS situs dan `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
dengan ID proyek Firebase.

Untuk masuk lewat Google, simpan `FIREBASE_GOOGLE_CLIENT_ID` dan
`FIREBASE_GOOGLE_CLIENT_SECRET` di Doppler. Daftarkan URL
`${APP_ORIGIN}/api/account/google` sebagai redirect URI di Google Cloud,
dan aktifkan provider Google serta domain situs di Firebase Authentication.

Browser memanggil endpoint Edge dengan cookie HttpOnly. Endpoint meneruskan
operasi Firestore memakai sesi pengguna agar Firestore Security Rules tetap
berlaku. Operasi Firebase Admin yang memerlukan Node.js berjalan di backend.
Integrasi pihak ketiga yang kelak ditambahkan harus membaca rahasia dari
Doppler melalui backend. Gunakan prefiks publik hanya untuk nilai yang boleh
dibaca siapa saja.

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

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
