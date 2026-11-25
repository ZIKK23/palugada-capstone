import type { Order } from './contracts';

export interface OrderDetail {
  order: Order;
  qrisImage: string | null;
  proof: string | null;
  history: { id: string; action: string; reason: string | null; createdAt: number }[];
}

export const paymentLabels = {
  menunggu: 'Belum lunas', bukti_dikirim: 'Bukti dikirim', ditolak: 'Bukti ditolak', lunas: 'Lunas',
  refund_pending: 'Menunggu pengembalian dana', dikembalikan: 'Dana dikembalikan',
};
export const fulfillmentLabels = {
  menunggu: 'Menunggu seller', diproses: 'Diproses', siap: 'Siap', dalam_pengantaran: 'Dalam pengantaran',
  selesai: 'Selesai', dibatalkan: 'Dibatalkan', kedaluwarsa: 'Kedaluwarsa',
};
export const historyLabels: Record<string,string> = {
  dibuat:'Pesanan dibuat', bukti:'Bukti pembayaran dikirim', terima_qris:'Pembayaran QRIS divalidasi',
  tolak_qris:'Bukti ditolak', catat_tunai:'Pembayaran tunai dicatat', proses:'Mulai diproses', siap:'Pesanan siap',
  antar:'Mulai diantar', selesai:'Pesanan selesai', batal:'Pesanan dibatalkan', refund:'Dana dikembalikan', kedaluwarsa:'Pesanan kedaluwarsa',
};
export const date = (value: number) => new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(value);
export const closedStatuses = ['selesai','dibatalkan','kedaluwarsa'];
