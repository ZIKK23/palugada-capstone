# Analitik keputusan bisnis PALUGADA

Dasbor /admin menggunakan data yang sudah ada. Hak akses mengikuti role superadmin pada dokumen akun. Perwakilan BUMDes dapat mengaksesnya apabila telah diberi role tersebut melalui mekanisme yang berlaku. Acuan visual adalah gambar redesain dari pemilik. Angka pada gambar merupakan ilustrasi.

## Rencana implementasi

1. Inventarisasi definisi dan cakupan metrik. Pertahankan rute operasional yang sudah ada.
2. Ambil proyeksi Firestore di server dan hitung agregat untuk dua periode setara dengan tanggal WIB dan batas baca.
3. Tampilkan lima KPI, panel tren dan interaksi, temuan, peringkat, kontribusi kategori, aktivitas, dan prakiraan. Sediakan filter, pencarian entitas katalog, dan CSV.
4. Uji kasus data campuran, kondisi kosong, akses lintas role, tampilan pada enam ukuran layar, dan build.

## Matriks sumber metrik

| Metrik | Status dukungan | Sumber dan atribut | Definisi, status, dan tanggal | Filter dan keterbatasan |
|---|---|---|---|---|
| Nilai transaksi (GMV) | Agregasi server | orders, createdAt, subtotal, discount, paymentStatus, fulfillmentStatus, businessId, items | Nilai barang setelah diskon pada pesanan lunas yang tidak batal atau kedaluwarsa, menurut tanggal masuk pesanan. Ongkir dan pengembalian dana dikecualikan. | Periode, area toko, kategori produk. Nilai kategori mengalokasikan diskon per baris berdasarkan proporsi subtotal jika baris cocok dengan subtotal pesanan. |
| Pesanan | Agregasi server | orders, ID dokumen, createdAt, businessId, items, fulfillmentStatus | Jumlah ID pesanan unik pada semua status dalam periode. Selesai dan batal/kedaluwarsa merupakan bagian dari total. | Periode, area, kategori. Pesanan lintas kategori dihitung sekali dalam filter yang dipilih. |
| UMKM aktif | Data tersedia | bisnis, is_active, deletedAt, owner_uid, area_name, produk, jasa | Toko dengan publikasi aktif saat ini. Konteks transaksi menggunakan toko unik yang menerima pesanan dalam periode. | Area dan kategori katalog aktif. Histori status publikasi belum tersedia untuk membandingkan jumlah toko aktif. |
| Pengajuan menunggu | Data tersedia | seller_applications, status, submittedAt, area_name | Antrean saat ini pada status menunggu. Pengajuan tertua dilacak dari waktu kirim pada cakupan baca. | Area. Kategori dan periode tidak berlaku untuk antrean. Belum ada SLA persetujuan yang disepakati. |
| Konversi dan corong | Perlu instrumentasi | analytics_events memiliki session_id. Order dan aksi keranjang belum mempunyai pengenal sesi yang cocok. | Sesi dari PAGE_VIEW dan aktivitas lain ditampilkan secara terpisah. | Tanpa rasio atau drop-off. Pengenal sesi pesanan perlu pengajuan instrumentasi terpisah. |
| Kunjungan dan aktivitas | Agregasi server | analytics_events, event_type, createdAt, session_id, business_id, product_id, service_id | Sesi tercatat dihitung unik dalam periode yang tersedia. Tampilan dan klik dihitung dari dokumen event yang valid. | Periode. Filter area/kategori hanya berlaku pada interaksi yang dapat ditautkan ke katalog. Pencatatan publik dan retensi 90 hari membatasi interpretasi. |
| Peringkat toko | Agregasi server | orders dan bisnis | Urutkan GMV, jumlah selesai, atau pertumbuhan dengan periode pembanding yang memenuhi dasar minimal. | Periode, area, kategori. Tautan menuju detail UMKM. |
| Peringkat produk/jasa | Agregasi server | orders.items, analytics_events, produk, jasa | Peringkat unit memakai item pesanan selesai dan lunas. Peringkat interaksi memakai lihat detail atau klik pada entitas produk/jasa. | Periode, area, kategori. Interaksi jasa tidak menunjukkan jasa yang dipesan atau dibayar. |
| Kontribusi kategori | Agregasi server | orders.items, produk.category_id, kategori.category_name | GMV barang dari tiap kategori. Barang yang kehilangan padanan masuk kategori tidak diketahui. | Periode, area, kategori. Klasifikasi menggunakan katalog saat ini karena snapshot pesanan belum menyimpan kategori. |
| Kesiapan checkout dan stok | Data tersedia | bisnis, pemilik, opsi pembayaran dan pemenuhan, produk.stock_available, produk.min_stock | Aturan checkout yang dipakai server. Stok rendah menggunakan minimum milik penjual yang tersedia. | Area dan katalog aktif. Tampilan ringkas memakai jumlah produk/toko, bukan dokumen persediaan mentah. |
| Ulasan rendah dan aktivitas operasional | Agregasi server | ulasan, rating, createdAt, item_id; seller_applications; orders | Ulasan bintang 1–2 selama tiga hari kalender untuk ditinjau. Aktivitas terbaru menampilkan jenis, entitas, waktu dan status. | Pratinjau operasional platform. Ulasan tidak otomatis disembunyikan. Tidak mengirim isi ulasan, email, alamat atau bukti bayar. |
| Prakiraan besok | Data tersedia | stok dan mutasi order_completed | Rata-rata penjualan selesai dari paling banyak 14 hari penuh WIB dengan minimal tujuh hari riwayat. | Panel terpisah dari periode historis. |

## Aturan kualitas dan akses

Perbandingan menggunakan rentang sebelumnya dengan panjang sama. Hari ini yang belum selesai tidak dibandingkan dengan hari penuh. Persentase pertumbuhan memerlukan penyebut positif. Sinyal pertumbuhan atau penurunan bisnis memerlukan sedikitnya lima pesanan lunas pada periode pembanding dan memakai ambang 20% untuk penurunan. Ambang awal 20% dapat diubah melalui variabel server opsional PALUGADA_ADMIN_DECLINE_PERCENT (lebih dari 0 dan kurang dari 100). Temuan merupakan bahan tinjauan.

Dokumen demo yang ditandai atau memakai ID seeder demo diabaikan. Dokumen UAT lama tanpa penanda tidak dapat dikenali pasti. Data dari lingkungan nonproduksi bukan ukuran kinerja produksi. Event publik merupakan jejak aktivitas yang diterima, dengan risiko duplikasi dan manipulasi, sehingga tidak menjadi dasar tunggal saran bisnis. Format dan tanggal event harus valid.

Data penjualan dan trafik diambil dengan rentang serta plafon terpisah. Agregat yang melewati batas baca tidak disajikan sebagai jumlah lengkap. Cache memori proses menyimpan proyeksi menurut rentang, dengan daftar masukan terbatas dan pembacaan serentak yang digabung; filter dijalankan sebelum respons. Cache tidak melayani akses sebelum otorisasi. Header menunjukkan waktu pembacaan snapshot terlama yang digunakan. CSV hanya berisi agregat yang sedang ditampilkan.

Data tanggal, area dan kategori untuk transaksi mengikuti sumber di atas. Aktivitas operasional, stok, dan backlog menunjukkan kondisi terkini, dengan label cakupan masing-masing. Prakiraan menggunakan histori tetap agar perubahan filter periode historis tidak mengubah target besok.
