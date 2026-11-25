# Asesmen repository

> **Catatan historis.** Isi dokumen ini menggambarkan kondisi 12 November 2026 dan tidak diperbarui. Kondisi terkini ada di [status eksekusi](execution-status.md).

Tanggal asesmen: 12 November 2026. Baseline kode: `4b80be9c6ad81831d1c987e574732e34cb3a1c12`; branch kerja `docs/initial-project-assessment`.

## Lokasi, identitas dan kondisi Git

Repository lokal: `D:/Project/Capstone/palugada-capstone/palugada-capstone`. Remote origin: `https://github.com/ZIKK23/palugada-capstone.git`. Pada awal audit clone: `main...origin/main`, working tree bersih, origin/HEAD menunjuk main; hanya main teramati secara lokal. Commit baseline `4b80be9c6ad81831d1c987e574732e34cb3a1c12` tertanggal 11 November 2026, `feat(fase2): pengajuan seller dan persetujuan superadmin`.

Branch dokumentasi `docs/initial-project-assessment` dibuat tanpa mengubah kode aplikasi. Git user.name adalah Asricky. Log GitHub Desktop terbaru memuat akun Asricky dan clone sudah tersedia dari pengguna. GitHub CLI tidak tersedia; helper kredensial GitHub Desktop/Git Credential Manager tidak menyediakan token yang dapat dipakai terminal. Verifikasi API identitas, fetch terbaru, push dan PR belum dilakukan; remote refs menggambarkan snapshot clone, bukan verifikasi server terbaru.

Perbedaan owner Windows antara user hp dan akun sandbox diatasi dengan `git -c safe.directory=<path tepat>` per perintah; tidak ada perubahan safe.directory global.

## Sumber yang diperiksa

`PRD.md`, `RINGKASAN_PROJECT.md`, `PLAN_EKSEKUSI_PRD.md`, `CHANGELOG.md`, `README.md`, `agent.md`, `app/agent.md`, manifest/lockfile, konfigurasi Next/Firebase, rules/indexes, tipe dan helper Firestore, auth context/helper, komponen publik, halaman akun/panel/toko, endpoint keputusan seller, serta file tes/emulator. Proposal Word dan environment berada di luar repository. README masih template create-next-app; `UI Katalog v1/` adalah referensi desain, bukan baseline perilaku aplikasi.

## Startup dan dependency

`dev` menjalankan `next dev`; `build` menjalankan `next build`; tidak ada root postinstall/prepare pada manifest (`package.json:5`). `npm ci --ignore-scripts` gagal saat memvalidasi peer dependency karena entri `@emnapi/core@1.11.3` dan `@emnapi/wasi-threads@1.2.3` tidak tersedia pada lokasi yang diminta resolver. Percobaan npm install tanpa save mengalami error `edgesOut`. Instalasi akhirnya berhasil menggunakan **npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund**: 608 paket, memakai lockfile existing. Unduhan sempat ECONNRESET; retry memakai cache dan koneksi paralel yang lebih sedikit berhasil. Manifest dan lockfile tracked tidak diubah. Kompatibilitas peer dependency dan instruksi instalasi perlu dicatat; jangan menyatakan clean install tanpa flag sudah lulus.

Menjalankan ulang dari root repository pada PowerShell:

```powershell
npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000
```

Server pada sesi ini memakai perintah Node langsung karena wrapper npm PowerShell tidak meneruskan opsi host/port dengan benar. Tanpa opsi tambahan, script existing tetap `npm run dev`. Server nonprod hanya bind loopback; environment yang digunakan tetap .env.nonprod.

Status runtime: **berjalan dan smoke test HTTP lulus**. URL: http://localhost:3000.

- GET /login: HTTP 200
- GET /register: HTTP 200
- POST /api/admin/seller-applications/inspection-no-write/approve: HTTP 401

Instalasi 608 paket berhasil dengan npm ci --legacy-peer-deps; TypeScript tsc --noEmit lulus (exit 0); smoke HTTP login/register 200 dan endpoint approve tanpa token 401. Emulator/UAT dan alur tulis tidak dijalankan.

## Perlindungan Laporan dan environment

- Folder `D:/Project/Capstone/Laporan/` berada di luar repository; seluruh laporan Word, proposal, observasi lokal, log runtime dan generator tetap di sana.
- `.gitignore` repository ditambah pola Laporan tanpa membedakan kapitalisasi. `git check-ignore` berhasil untuk `.env.nonprod`, `Laporan/probe.docx`, dan `laporan/probe.docx`.
- `git ls-files` tidak menemukan Laporan atau environment aktual; hanya `.env.example` template tracked. `.env.nonprod` disalin dari file pengguna tanpa mencetak nilainya. File service account yang dirujuk belum ditemukan.
- Dokumentasi di `docs/` berisi struktur dan sumber tersanitasi; tidak memuat private key, nilai API key, ID dokumen atau nilai pribadi sampel.

## Revamp: penilaian berbasis kode

| Keputusan usulan | Komponen | Dasar dan dependensi |
|---|---|---|
| Retain | Next/React/TypeScript, route groups, CSS tema, helper data, katalog/akun | Fondasi yang terpakai; jangan ganti stack tanpa kebutuhan |
| Retain dengan verifikasi | Transaksi persetujuan seller, ownership dan custom claims | Kode tersedia; butuh credential, rules aktif dan tes integrasi yang sah |
| Modify | Dokumentasi environment, role, path dan ringkasan yang usang | Samakan dengan baseline tanpa menghapus jejak keputusan |
| Refactor kemudian | Fetch seluruh koleksi, Base64 gambar, analytics skema ganda | Setelah pengukuran; rancangan pagination/media/analitik harus disetujui |
| Deprecate kemudian | CRUD operasional seller di superadmin dan kode seed/helper tidak terpakai | Hanya sesudah pengganti seller dan audit pemanggil tervalidasi |
| New implementation kemudian | Seller CRUD/settings, cart/order, stok, promo/CRM, keuangan dan Ojek | Ikuti Fase 3–9 dan keputusan K4–K11; tidak dikerjakan pada tahap ini |

Tidak ada komponen aplikasi yang diubah, dihapus atau dimigrasikan dalam asesmen ini.
