import { jakartaDate } from './dates';

const DAY = 86_400_000;

/** Uang dalam rupiah bulat, 0 sampai 1e12. */
export const validMoney = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1e12;

export interface MetricOrder {
  subtotal?: unknown;
  discount?: unknown;
  paymentStatus?: unknown;
  fulfillmentStatus?: unknown;
  createdAt?: unknown;
}

export interface TrendDay { date: string; orders: number; cancelled: number; gmv: number }

export const isCancelled = (order: MetricOrder) =>
  order.fulfillmentStatus === 'dibatalkan' || order.fulfillmentStatus === 'kedaluwarsa';

const amount = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** GMV: pesanan lunas yang tidak batal/kedaluwarsa, subtotal dikurangi diskon, ongkir tidak dihitung. */
export function orderGmv(order: MetricOrder): number {
  if (order.paymentStatus !== 'lunas' || isCancelled(order)) return 0;
  return Math.max(0, amount(order.subtotal) - amount(order.discount));
}

/** Satu bucket per hari WIB dari `start` (inklusif) sampai `end` (eksklusif). */
export function emptyTrend(start: number, end: number): Map<string, TrendDay> {
  const trend = new Map<string, TrendDay>();
  for (let time = start; time < end; time += DAY) {
    const date = jakartaDate(time);
    trend.set(date, { date, orders: 0, cancelled: 0, gmv: 0 });
  }
  return trend;
}

/** Menambah pesanan ke bucket harinya. Pesanan di luar tren diabaikan. */
export function addToTrend(trend: Map<string, TrendDay>, order: MetricOrder) {
  if (typeof order.createdAt !== 'number' || !Number.isFinite(order.createdAt)) return;
  const bucket = trend.get(jakartaDate(order.createdAt));
  if (!bucket) return;
  bucket.orders++;
  if (isCancelled(order)) bucket.cancelled++;
  bucket.gmv += orderGmv(order);
}

export interface ShopOptionData {
  payment_cash?: unknown;
  payment_qris?: unknown;
  qris_image_url?: unknown;
  fulfillment_pickup?: unknown;
  fulfillment_delivery?: unknown;
  delivery_fee?: unknown;
}

/** Satu aturan opsi checkout untuk `shopOptions()` dan `checkoutReadiness()`. */
export function shopCheckoutOptions(shop: ShopOptionData) {
  const paymentOptions: ('tunai' | 'qris')[] = [];
  if (shop.payment_cash === true) paymentOptions.push('tunai');
  if (shop.payment_qris === true && shop.qris_image_url) paymentOptions.push('qris');
  const fulfillmentOptions: ('ambil' | 'antar')[] = [];
  if (shop.fulfillment_pickup === true) fulfillmentOptions.push('ambil');
  const fee = shop.delivery_fee;
  if (shop.fulfillment_delivery === true && validMoney(fee)) fulfillmentOptions.push('antar');
  return { paymentOptions, fulfillmentOptions, deliveryFee: validMoney(fee) ? fee : 0 };
}

export type ReadinessGap = 'pemilik' | 'pembayaran' | 'qris' | 'pemenuhan' | 'produk' | 'toko_nonaktif';

export const READINESS_LABELS: Record<ReadinessGap, string> = {
  pemilik: 'Belum ada pemilik',
  pembayaran: 'Belum ada metode pembayaran yang bisa dipakai',
  qris: 'QRIS aktif tetapi gambar belum diunggah',
  pemenuhan: 'Belum ada pilihan ambil atau antar yang valid',
  produk: 'Belum ada produk aktif dengan stok',
  toko_nonaktif: 'Toko nonaktif',
};

/** Label ringkas untuk sel tabel daftar UMKM; halaman detail tetap memakai READINESS_LABELS. */
export const READINESS_SHORT_LABELS: Record<ReadinessGap, string> = {
  pemilik: 'Belum ada pemilik',
  pembayaran: 'Metode bayar belum aktif',
  qris: 'Gambar QRIS belum diunggah',
  pemenuhan: 'Pilihan pengambilan belum valid',
  produk: 'Belum ada produk aktif',
  toko_nonaktif: 'Toko nonaktif',
};

export interface ReadinessShop extends ShopOptionData {
  owner_uid?: unknown;
  is_active?: unknown;
}

export function checkoutReadiness(shop: ReadinessShop, hasStockedProduct: boolean): { ready: boolean; missing: ReadinessGap[] } {
  const options = shopCheckoutOptions(shop);
  const missing: ReadinessGap[] = [];
  if (typeof shop.owner_uid !== 'string' || !shop.owner_uid) missing.push('pemilik');
  if (!options.paymentOptions.length) missing.push('pembayaran');
  if (shop.payment_qris === true && !shop.qris_image_url) missing.push('qris');
  if (!options.fulfillmentOptions.length) missing.push('pemenuhan');
  if (!hasStockedProduct) missing.push('produk');
  if (shop.is_active !== true) missing.push('toko_nonaktif');
  return { ready: missing.length === 0, missing };
}

export interface TomorrowForecastRow {
  id: string;
  shopId: string;
  name: string;
  shop: string;
  unit: string;
  demo: boolean;
  available: number | null;
  minimum: number;
  sold: number;
  expected: number | null;
  coveredDays: number;
  shortage: boolean;
}

export interface AdminOperations {
  generatedAt: number;
  activeShops: number;
  readyShops: number;
  activeProducts: number;
  activeServices: number;
  activeDrivers: number;
  pendingApplications: number;
  lowStock: number;
  forecastShortage: number;
  forecast: {
    date: string;
    from: string;
    through: string;
    minDays: number;
    limited: boolean;
    rows: TomorrowForecastRow[];
  };
}
