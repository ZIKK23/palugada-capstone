# Keterlacakan kebutuhan dan gap

Diperbarui 25 November 2026 dari branch `feat/buyer-ui-fase-6-7` dan hasil UAT `palugada-nonprod`. Versi awal 12 November (baseline `4b80be9`) ada di riwayat Git.

"UAT" berarti dijalankan di browser pada nonprod, rinciannya di [uat-nonprod.md](uat-nonprod.md). UAT toko dijalankan sebelum tampilannya mengikuti panel admin; tampilan baru dicoba di emulator. "Emulator" berarti hanya dibuktikan oleh tes otomatis.

| Kebutuhan PRD | Data | Implementasi | Bukti | Gap |
|---|---|---|---|---|
| Penemuan §7.1 | `produk`, `jasa`, `bisnis`, `kategori` | `BuyerCatalog`, `BuyerDetail`, `lib/marketplace/buyer-catalog.ts` | UAT | Paginasi query; metode ambil/antar belum tampil di detail produk |
| Akun dan role §5, §11 | `users`, custom claims, `bisnis.owner_uid` | Endpoint Edge akun, `lib/server/session.ts`, rules | UAT dan emulator | Login Google belum diuji |
| Pengajuan §7.4, §8.1 | `seller_applications`, `bisnis`, `audit_logs` | `SellerApplicationCard`, `/admin/pengajuan`, `lib/server/seller-applications.ts` | UAT dan emulator | Menautkan UMKM lama dan menyetujui pengajuan ber-area baru teruji di emulator |
| Cart dan checkout §7.2 | `cart_items`, `addresses`, `checkout_requests`, `orders` | `/keranjang`, `lib/server/marketplace.ts` | UAT dan emulator | Alamat hanya dikelola di keranjang |
| Pembayaran dan status §7.3 | `orders`, `orders/{id}/private`, `orders/{id}/history` | `/pesanan`, `BuyerOrders`, `SellerOrders`, `lib/server/orders.ts` | UAT dan emulator | Scheduler tenggat; pesanan tunai tanpa tenggat; daftar 50 terbaru |
| Ojek §7.5 | `ojek` | `/ojek`, `/admin/marketplace`, `lib/server/platform-marketplace.ts` | UAT dan emulator | - |
| Dashboard toko §8.2 | `orders`, `produk`, `ledger_entries` | Halaman Ringkasan di `/toko` (`ShopSummary`), `lib/server/finances.ts` | UAT dan emulator | - |
| Penjualan §8.3 | `orders` | `/toko/penjualan`, `SellerOrders` | UAT dan emulator | Daftar 50 terbaru |
| Inventaris dan pembelian §8.4 | `stock_movements`, `materials`, `purchases`, `inventory_operations` | `/toko/inventaris`, `lib/server/inventory.ts` | UAT dan emulator | Estimasi dengan penjualan baru lulus di emulator |
| Keuangan §8.5 | `ledger_entries`, `produk/{id}/internal/finance` | `/toko/keuangan`, `lib/server/finances.ts` | UAT dan emulator | - |
| Kontak §8.6 | `contacts`, `contact_phone_links`, `buyer_contact_links` | `/toko/kontak`, `lib/server/seller-contacts.ts` | UAT dan emulator | - |
| Promo §8.7 | `promos` | `/toko/promo`, `lib/server/seller-promotions.ts` | UAT dan emulator | - |
| Setting toko §8.8 | `bisnis`, `audit_logs` | `/toko`, `lib/server/seller-workspace.ts` | UAT dan emulator | Reset password belum diuji |
| Superadmin §9 | pengajuan, `ulasan`, `review_archive`, `kategori`, SEO, metrik | `/admin`, `/admin/marketplace` | UAT untuk pengajuan, metrik, dan moderasi | Kategori dan SEO belum diuji ulang; menu UMKM, Produk, dan Jasa lama belum dipangkas |
| Jasa §6 | `jasa` | Katalog, detail, kontak; CRUD milik seller di `/toko` | Kode; CRUD jasa tidak termasuk UAT | Checkout jasa di luar cakupan |
| Nonfungsional §12 | - | Rules, transaksi server, audit, tampilan ponsel | 111 tes otomatis; 19 halaman pada 390 px | Paginasi dan hemat baca katalog; gladi rilis dan rilis prod |

Daftar sisa pekerjaan lengkap ada di [execution-status.md](execution-status.md).
