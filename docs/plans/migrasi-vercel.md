# Rencana migrasi hosting PALUGADA ke Vercel

11 Desember 2026. Basis pemeriksaan origin/main adalah edc152c. Pemilik menyetujui implementasi dan mengonfirmasi push ke main aman dari deployment otomatis produksi. Firestore dan Firebase Auth tetap berada di project masing-masing dengan paket Spark.

## 1. Login server tanpa kunci

- Jalur Vercel di lib/server/admin.ts memeriksa GCP_PROJECT_ID terhadap NEXT_PUBLIC_FIREBASE_PROJECT_ID sebelum membuat klien. Tolak konfigurasi project lintas lingkungan. Pertahankan jalur emulator dan file kunci lokal.
- Implementasi memakai getVercelOidcToken() dari @vercel/oidc dalam konteks request. ExternalAccountClient dari google-auth-library menukar token lewat Google STS dan impersonasi service account. Pembaruan kredensial mengambil token dari konteks request yang aktif. Jalur Vercel tidak bergantung pada metadata server Google.
- Uji Auth dan Firestore secara terpisah. Versi firebase-admin yang terpasang menerima credential kustom di jalur Auth, tetapi getFirestore() mengharuskan certificate credential atau ADC. Auth memakai Credential.getAccessToken(). Firestore memakai @google-cloud/firestore dengan GoogleAuth yang memakai klien external-account yang sama. Tes unit memeriksa pengikatan klien dan pembacaan token saat akses. Pertukaran token asli masih menunggu Preview.
- Vercel menolak FIREBASE_SERVICE_ACCOUNT_JSON sebagai sumber kredensial. Doppler dan identitas server Google tetap tersedia untuk rollback hosting lama. Uji login dan custom claims seller di Preview.

### Perintah WIF untuk pemilik

Jalankan pada nonprod setelah persetujuan konfigurasi. Ulangi pada prod hanya pada jadwal rilis yang disetujui. Gunakan pool khusus pada setiap project. Untuk nonprod, isi ENV_CONDITION dengan assertion.environment in ['preview', 'development']. Untuk prod, isi dengan assertion.environment == 'production'. Ambil nomor project, ID tim, dan ID project Vercel dari console. Pilih issuer mode Team di Vercel.

~~~sh
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project="$GCP_PROJECT_ID"

gcloud iam workload-identity-pools create "$POOL_ID" --project="$GCP_PROJECT_ID" \
  --location=global --display-name="PALUGADA Vercel"

gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" \
  --project="$GCP_PROJECT_ID" --location=global --workload-identity-pool="$POOL_ID" \
  --issuer-uri="https://oidc.vercel.com/$VERCEL_TEAM_SLUG" \
  --allowed-audiences="https://vercel.com/$VERCEL_TEAM_SLUG" \
  --attribute-mapping="google.subject=assertion.sub,attribute.vercel_project_id=assertion.project_id" \
  --attribute-condition="assertion.owner_id == '$VERCEL_TEAM_ID' && assertion.project_id == '$VERCEL_PROJECT_ID' && ($ENV_CONDITION)"

gcloud iam service-accounts create "$SERVICE_ACCOUNT_ID" \
  --project="$GCP_PROJECT_ID" --display-name="PALUGADA Vercel Runtime"

SERVICE_ACCOUNT_EMAIL="$SERVICE_ACCOUNT_ID@$GCP_PROJECT_ID.iam.gserviceaccount.com"

gcloud projects add-iam-policy-binding "$GCP_PROJECT_ID" \
  --member="serviceAccount:$SERVICE_ACCOUNT_EMAIL" --role=roles/datastore.user

gcloud projects add-iam-policy-binding "$GCP_PROJECT_ID" \
  --member="serviceAccount:$SERVICE_ACCOUNT_EMAIL" --role=roles/firebaseauth.admin

gcloud iam service-accounts add-iam-policy-binding "$SERVICE_ACCOUNT_EMAIL" \
  --project="$GCP_PROJECT_ID" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$GCP_PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL_ID/attribute.vercel_project_id/$VERCEL_PROJECT_ID"
~~~

Ketersediaan aktivasi API dan pertukaran token WIF di project ini perlu dibuktikan pada nonprod tanpa billing. Bila console mewajibkan billing, hentikan konfigurasi dan bawa hasilnya ke pemilik.

[Vercel OIDC untuk GCP](https://vercel.com/docs/oidc/gcp), [referensi klaim OIDC](https://vercel.com/docs/oidc/reference), [Google Workload Identity Federation](https://cloud.google.com/iam/docs/workload-identity-federation).

## 2. Rahasia per lingkungan

Kode memakai Sensitive Environment Variables di Vercel untuk FIREBASE_API_KEY, FIREBASE_GOOGLE_CLIENT_ID, FIREBASE_GOOGLE_CLIENT_SECRET, dan CRON_SECRET. Pembacaan tetap di server, termasuk pada Route Handler Edge. Pisahkan nilai produksi dan nonprod. Jalur lokal tetap membaca konfigurasi development. Pertahankan Doppler untuk hosting lama sampai rollback ditutup.

Production memakai ecommerce-banjarsari dan https://palugada.banjarsarigarut.id untuk NEXT_PUBLIC_SITE_URL serta APP_ORIGIN. Preview dan Development memakai palugada-nonprod. APP_ORIGIN Preview tetap kosong agar pemeriksaan origin mengikuti host preview. Tetapkan GCP_PROJECT_ID, GCP_PROJECT_NUMBER, GCP_WORKLOAD_IDENTITY_POOL_ID, GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID, dan GCP_SERVICE_ACCOUNT_EMAIL per lingkungan.

## 3. Cache katalog bersama dan kuota Spark

Pengukuran satu kali pada katalog publik palugada-nonprod menghasilkan 33 dokumen aktif. Ukuran berikut adalah byte JSON tanpa kompresi. Unduhan Firestore aktual akan diambil dari metrik Preview.

| Koleksi | Dokumen aktif | Respons Firestore | Bentuk data cache |
| --- | ---: | ---: | ---: |
| Produk | 12 | 235.770 B | 229.885 B |
| Jasa | 4 | 6.425 B | 4.199 B |
| Bisnis | 12 | 248.137 B | 241.852 B |
| Kategori | 5 | 4.116 B | 2.642 B |
| Ojek | 0 | 50 B | 16 B |
| Total | 33 | 494.498 B | 478.594 B |

String gambar menyumbang 449.380 B dari bentuk data cache. Dokumen terbesar berukuran 115.571 B. Vercel Runtime Cache menyimpan hasil query per project dan versi katalog, dengan satu manifest dan bagian hingga 1,5 MB. Tag Next tetap dipakai oleh refreshCatalog() untuk mengganti versi. Cache memori tetap tersedia jika cache bersama gagal. Cache publik hanya boleh berisi atribut publik dan tidak boleh bergantung pada cookie atau peran. Uji bahwa kartu katalog dan alur pembeli tetap sama.

| Instance aktif | Cache per proses saat ini | Setelah cache bersama, estimasi |
| ---: | ---: | ---: |
| 1 | 3.264 baca/hari | 3.264 baca/hari |
| 5 | 16.320 baca/hari | 3.264 baca/hari |
| 20 | 65.280 baca/hari | 3.264 baca/hari |

Simulasi memakai 96 pengisian per hari, 33 dokumen, dan minimum satu baca untuk query Ojek kosong. Estimasi sesudah migrasi mengasumsikan satu pengisian efektif per interval dalam satu wilayah. Pengisian bersamaan, invalidasi, pergantian deployment, dan akses lintas region dapat menambah baca. Perkiraan berdasarkan JSON adalah 1,33 GiB per 30 hari untuk satu pengisian per interval atau 26,53 GiB untuk 20 pengisian. Angka ini belum memasukkan detail produk, checkout, admin, analitik, atau baca indeks. Uji Preview mencakup ukuran entri, hit lintas instance, invalidasi setelah update produk, serta metrik Firebase terhadap batas 50.000 baca per hari dan 10 GiB unduhan per bulan.

[Kuota Firestore](https://firebase.google.com/docs/firestore/quotas), [harga baca Firestore](https://firebase.google.com/docs/firestore/pricing), [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag).

## 4. Kedaluwarsa pesanan

Sebelum reservasi checkout, cari pesanan QRIS lewat tenggat di toko yang ditentukan dari data produk server. Saat daftar pesanan dibuka, batasi pencarian ke toko seller yang sudah diperiksa kepemilikannya atau UID pembeli. Gunakan query berindeks dengan limit. Setiap kandidat diproses memakai transaksi applyOrderAction agar permintaan serentak hanya melepas stok sekali. Tes mencakup stok kembali, pesanan belum lewat tenggat, pesanan tunai, dan pembatalan bersamaan. Cron harian menjalankan sapuan cadangan melalui endpoint yang sudah dijaga CRON_SECRET. Konfigurasi repo memakai cron Vercel. Tinjau penghentian scheduler lama saat cutover apabila ternyata sudah terpasang.

## 5. Retensi analitik tanpa TTL

Gunakan cron yang sama untuk menghapus event dengan expireAt yang sudah lewat. Setiap batch menghapus maksimal 499 event dan memperbarui hitungan harian dalam satu transaksi. Batasnya 998 event per hari UTC, termasuk bila cron dipanggil berulang. Hapus konfigurasi TTL di firestore.indexes.json dan pastikan query expireAt tetap memiliki indeks. Event lama tanpa expireAt memerlukan keputusan tersendiri. Tambah tes batas batch, event yang belum jatuh tempo, pengulangan, dan otorisasi endpoint. Pantau jumlah event per hari agar pembersihan dapat mengikuti volume masuk.

[Batasan Cron Vercel](https://vercel.com/docs/cron-jobs/usage-and-pricing), [pengamanan Cron Vercel](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

## 6. Konfigurasi, urutan rilis dan rollback

1. Firestore prod berada di Jakarta. Fungsi Vercel ditetapkan di sin1 (Singapura). Pemilik menentukan paket Vercel sesuai penggunaan marketplace. Hobby ditujukan untuk penggunaan personal nonkomersial.
2. Siapkan Preview dengan WIF nonprod, variabel lingkungan, domain Firebase Auth dan redirect URI Google OAuth untuk URL uji. Pemilik login untuk menguji Auth, custom claims, checkout, kedaluwarsa, cron, dan cache. Verifikasi kondisi provider prod menolak klaim Preview tanpa membuka Firestore prod.
3. Pemilik melakukan deploy rules/indeks nonprod setelah persetujuan. Jalankan tes dan build pada emulator/nonprod. Simpan hasil dan metrik cache untuk persetujuan rilis.
4. Sebelum push main, pastikan push tidak menjalankan deployment produksi yang belum disetujui pada Vercel maupun integrasi hosting lama. Pemilik menyetujui DNS, domain Auth, redirect OAuth, WIF prod, dan koneksi produksi secara terpisah.
5. Setelah rilis disetujui, pemilik menerapkan rules/indeks yang sesuai, menyiapkan domain dan OAuth produksi, lalu memindahkan DNS setelah verifikasi. Pertahankan deployment lama selama jendela rollback.

Rollback aplikasi memakai deployment stabil sebelumnya di Vercel atau pengembalian DNS ke hosting lama saat masih tersedia. Hentikan cron yang bermasalah, pantau pesanan yang tertahan, dan pisahkan rollback rules/indeks dari rollback aplikasi. Penghapusan analitik tidak pulih melalui rollback deployment. Sepakati kemampuan cadangan tanpa billing sebelum rilis karena backup terkelola Firestore memerlukan billing.

[Vercel dan deployment dari Git](https://vercel.com/docs/git), [region Vercel](https://vercel.com/docs/regions), [ketentuan paket Hobby](https://vercel.com/docs/limits/fair-use-guidelines).

## 7. Dokumentasi dan pemeriksaan sebelum push

Perbarui README, .env.example, docs/release-checklist.md, PLAN_EKSEKUSI_PRD.md, docs/handoff/prompt-security-audit.md, dan CHANGELOG.md. Siapkan perubahan pada main yang diselaraskan dengan origin/main. Pekerjaan lokal di tiga file pada branch fitur dikecualikan dari commit migrasi.

Sebelum commit, jalankan npx tsc --noEmit, npm run test:unit, npm run test:server, npm run test:rules, dan npm run build. Skrip test:unit tersedia di package.json. Gunakan project demo-palugada untuk tes emulator. Catat jumlah lulus dibanding baseline 42 unit, 112 server dan 59 rules. Periksa git log, isi commit, akun autentikasi asricky, dan selisih terhadap origin/main sebelum push. Pesan commit memakai Conventional Commits berbahasa Indonesia.
### Hasil pemeriksaan checkout migrasi

| Pemeriksaan | Hasil |
| --- | --- |
| `npx tsc --noEmit` | Lulus |
| `npm run test:unit` | 46 lulus |
| `npm run test:server` | 115 lulus di emulator |
| `npm run test:rules` | 59 lulus di emulator |
| `npm run build` | Lulus |
| Vercel Preview dan Firebase nonprod | Menunggu konfigurasi pemilik |
| Cutover produksi | Menunggu UAT Preview dan persetujuan rilis |
