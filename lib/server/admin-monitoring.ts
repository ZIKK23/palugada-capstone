import 'server-only';
import { adminDb } from './admin';
import { MarketplaceError } from './marketplace';
import { jakartaDayWindow } from '@/lib/marketplace/dates';
import { addToTrend, checkoutReadiness, emptyTrend, orderGmv, type ReadinessGap } from '@/lib/marketplace/admin-metrics';

const MAX_ORDERS = 20_000;

export async function platformMetrics(days: number) {
  if (![7, 30, 90].includes(days)) throw new MarketplaceError('Pilih rentang 7, 30, atau 90 hari.');
  const db = adminDb();
  const { start, end } = jakartaDayWindow(days, Date.now());
  const [activeSellers, orders] = await Promise.all([
    db.collection('bisnis').where('is_active', '==', true).where('owner_uid', '>', '').count().get(),
    db.collection('orders').where('createdAt', '>=', start).where('createdAt', '<', end)
      .select('businessId', 'subtotal', 'discount', 'paymentStatus', 'fulfillmentStatus', 'createdAt')
      .limit(MAX_ORDERS + 1).get(),
  ]);
  if (orders.size > MAX_ORDERS) throw new MarketplaceError('Pilih rentang lebih pendek untuk memuat seluruh pesanan.');
  const trend = emptyTrend(start, end);
  for (const doc of orders.docs) addToTrend(trend, doc.data());
  const series = [...trend.values()];
  return {
    days, start, end,
    orders: orders.size,
    gmv: series.reduce((sum, day) => sum + day.gmv, 0),
    cancelled: series.reduce((sum, day) => sum + day.cancelled, 0),
    activeSellers: activeSellers.data().count,
    trend: series,
  };
}

export interface ShopAggregate {
  orders30: number;
  gmv30: number;
  activeProducts: number;
  activeServices: number;
  readiness: { ready: boolean; missing: ReadinessGap[] };
}

/** Agregat 30 hari WIB per toko aktif. Tidak mengembalikan stok, harga modal, atau gambar. */
export async function shopAggregates() {
  const db = adminDb();
  const { start, end } = jakartaDayWindow(30, Date.now());
  const [orders, products, services, shops] = await Promise.all([
    db.collection('orders').where('createdAt', '>=', start).where('createdAt', '<', end)
      .select('businessId', 'subtotal', 'discount', 'paymentStatus', 'fulfillmentStatus', 'createdAt')
      .limit(MAX_ORDERS + 1).get(),
    db.collection('produk').where('is_active', '==', true).select('business_id', 'stock_available', 'deletedAt').get(),
    db.collection('jasa').where('is_active', '==', true).select('business_id', 'deletedAt').get(),
    db.collection('bisnis').where('is_active', '==', true)
      .select('owner_uid', 'payment_cash', 'payment_qris', 'qris_image_url', 'fulfillment_pickup', 'fulfillment_delivery', 'delivery_fee', 'deletedAt', 'is_active').get(),
  ]);
  if (orders.size > MAX_ORDERS) throw new MarketplaceError('Pilih rentang lebih pendek untuk memuat seluruh pesanan.');

  const result: Record<string, ShopAggregate> = {};
  const stocked = new Set<string>();
  for (const doc of shops.docs) {
    if (doc.data().deletedAt) continue;
    result[doc.id] = { orders30: 0, gmv30: 0, activeProducts: 0, activeServices: 0, readiness: { ready: false, missing: [] } };
  }
  for (const doc of products.docs) {
    const data = doc.data();
    const shop = typeof data.business_id === 'string' ? result[data.business_id] : undefined;
    if (!shop || data.deletedAt) continue;
    shop.activeProducts++;
    if (Number.isSafeInteger(data.stock_available) && data.stock_available > 0) stocked.add(data.business_id);
  }
  for (const doc of services.docs) {
    const data = doc.data();
    const shop = typeof data.business_id === 'string' ? result[data.business_id] : undefined;
    if (!shop || data.deletedAt) continue;
    shop.activeServices++;
  }
  for (const doc of orders.docs) {
    const data = doc.data();
    const shop = typeof data.businessId === 'string' ? result[data.businessId] : undefined;
    if (!shop) continue;
    shop.orders30++;
    shop.gmv30 += orderGmv(data);
  }
  for (const doc of shops.docs) {
    const shop = result[doc.id];
    if (shop) shop.readiness = checkoutReadiness(doc.data(), stocked.has(doc.id));
  }
  return { start, end, shops: result };
}
