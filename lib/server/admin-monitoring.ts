import 'server-only';
import { adminDb } from './admin';
import { MarketplaceError } from './marketplace';
import { jakartaDayWindow } from '@/lib/marketplace/dates';
import { addToTrend, emptyTrend } from '@/lib/marketplace/admin-metrics';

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
