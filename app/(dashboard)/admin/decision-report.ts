import type { DecisionDashboard } from '@/lib/marketplace/admin-decision';

function csvCell(value: string | number | null): string {
  const raw = value === null ? '' : String(value);
  const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function decisionCsv(data: DecisionDashboard): string {
  const rows: (string | number | null)[][] = [
    ['Bagian', 'Indikator', 'Nilai', 'Cakupan atau definisi'],
    ['Laporan', 'Dibuat (WIB)', new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
    }).format(data.generatedAt), 'Asia/Jakarta'],
    ['Filter', 'Periode', data.filters.from + ' sampai ' + data.filters.to, 'Hari penuh WIB, tanggal masuk pesanan'],
    ['Filter', 'Pembanding', data.previous.from + ' sampai ' + data.previous.to, 'Panjang periode sama'],
    ['Filter', 'Wilayah', data.filters.area || 'Semua wilayah', 'Area toko pada katalog saat ini'],
    ['Filter', 'Kategori', data.categories.find(item => item.id === data.filters.category)?.name || 'Semua kategori', 'Kategori katalog saat ini'],
    ['Operasional', 'UMKM aktif', data.catalog.active, 'Publikasi aktif saat pembacaan dalam area dan kategori'],
    ['Operasional', 'UMKM siap checkout', data.catalog.ready, 'Pemilik, pembayaran, pemenuhan, dan produk berstok'],
    ['Operasional', 'Pengajuan menunggu', data.operations.data?.pending ?? null,
      data.operations.error || 'Antrean saat ini. Filter wilayah berlaku.'],
    ['Analitik', 'Tingkat konversi', null, 'Pesanan belum mempunyai pengenal sesi yang dapat ditautkan'],
    ['Kualitas', 'Data demo', null, 'Demo yang bisa dikenali dikeluarkan. UAT lama tanpa penanda dapat ikut tercatat.'],
  ];
  const commerce = data.commerce.data;
  if (commerce) {
    rows.push(
      ['Transaksi', 'GMV periode ini (rupiah)', commerce.current.gmv, 'Barang lunas setelah diskon. Ongkir, pesanan batal, dan pengembalian dikecualikan.'],
      ['Transaksi', 'GMV sebelumnya (rupiah)', commerce.previous.gmv, 'Barang lunas setelah diskon'],
      ['Transaksi', 'Pesanan periode ini', commerce.current.orders, 'Jumlah ID pesanan unik pada semua status'],
      ['Transaksi', 'Pesanan sebelumnya', commerce.previous.orders, 'Jumlah ID pesanan unik pada semua status'],
      ['Transaksi', 'Pesanan selesai', commerce.current.completed, 'Bagian dari pesanan periode ini'],
      ['Transaksi', 'Pesanan terbuka', commerce.current.open, 'Bagian dari pesanan periode ini'],
      ['Transaksi', 'Pesanan batal atau kedaluwarsa', commerce.current.cancelled, 'Bagian dari pesanan periode ini'],
      ['Transaksi', 'GMV tanpa kategori (rupiah)', commerce.unattributed, 'Aturan atribusi memakai baris pesanan dan kategori saat ini'],
    );
    for (const row of commerce.trend) {
      rows.push(['Tren GMV', row.date, row.currentGmv, 'Rupiah · Periode ini'],
        ['Tren GMV', row.priorDate, row.previousGmv, 'Rupiah · Pembanding'],
        ['Tren pesanan', row.date, row.currentOrders, 'Periode ini'],
        ['Tren pesanan', row.priorDate, row.previousOrders, 'Pembanding']);
    }
    for (const row of commerce.categories) if (row.value > 0) rows.push(['Kategori', row.name, row.value, 'GMV rupiah']);
    for (const row of commerce.shopGmv.slice(0, 5)) rows.push(['Top UMKM', row.name, row.value, 'GMV rupiah']);
    for (const row of commerce.topUnits.slice(0, 5)) rows.push(['Top Produk', row.name, row.value, 'Unit dari pesanan selesai dan lunas']);
  } else {
    rows.push(['Transaksi', 'Status data', null, data.commerce.error || 'Belum tersedia']);
  }
  const traffic = data.traffic.data;
  if (traffic) {
    rows.push(
      ['Aktivitas', 'Sesi', traffic.sessions, 'Seluruh platform · Cakupan sejak ' + traffic.coverageFrom],
      ['Aktivitas', 'Sesi periode pembanding', traffic.previousSessions, 'Kosong bila cakupan pembanding belum tersedia'],
      ['Aktivitas', 'Lihat produk', traffic.channels.product, 'Interaksi yang teridentifikasi dalam filter'],
      ['Aktivitas', 'Lihat jasa', traffic.channels.service, 'Interaksi yang teridentifikasi dalam filter'],
      ['Aktivitas', 'Lihat profil UMKM', traffic.channels.business, 'Interaksi yang teridentifikasi dalam filter'],
      ['Aktivitas', 'Kontak dan bagikan', traffic.channels.contact, 'Interaksi yang teridentifikasi dalam filter'],
      ['Aktivitas', 'Klik chat Ojek', traffic.channels.ojek, 'Klik tercatat, tanpa bukti transaksi'],
      ['Kualitas', 'Aktivitas katalog', null, 'Pencatatan publik, dengan deduplikasi sesi, entitas, jenis, dan hari'],
    );
  } else {
    rows.push(['Aktivitas', 'Status data', null, data.traffic.error || 'Belum tersedia']);
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}

export function downloadDecisionReport(data: DecisionDashboard) {
  const url = URL.createObjectURL(new Blob([decisionCsv(data)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'palugada-analitik-' + data.filters.from + '-sampai-' + data.filters.to + '.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
