import 'server-only';

import { demoId } from '@/lib/marketplace/admin-decision';
import { jakartaDate, jakartaDayWindow } from '@/lib/marketplace/dates';
import { checkoutReadiness, type AdminOperations, type TomorrowForecastRow } from '@/lib/marketplace/admin-metrics';
import { adminDb } from './admin';
import { MarketplaceError } from './marketplace';

const DAY = 86_400_000;
const SALES_DAYS = 14;
const MIN_HISTORY = 7;
const MAX_CATALOG = 2_000;
const MAX_MOVEMENTS = 8_000;
const CACHE_MS = 5 * 60_000;

export async function adminOperations(now = Date.now()): Promise<AdminOperations> {
  const db = adminDb();
  const { start: today, end: tomorrow } = jakartaDayWindow(1, now);
  const since = today - SALES_DAYS * DAY;
  const [shops, products, services, drivers, applications, movements] = await Promise.all([
    db.collection('bisnis').where('is_active', '==', true)
      .select('business_name', 'owner_uid', 'is_active', 'deletedAt', 'demo', 'payment_cash', 'payment_qris',
        'qris_image_url', 'fulfillment_pickup', 'fulfillment_delivery', 'delivery_fee')
      .limit(MAX_CATALOG + 1).get(),
    db.collection('produk').where('is_active', '==', true)
      .select('business_id', 'product_name', 'deletedAt', 'stock_available', 'min_stock', 'unit', 'inventoryStartedAt', 'demo')
      .limit(MAX_CATALOG + 1).get(),
    db.collection('jasa').where('is_active', '==', true)
      .select('business_id', 'deletedAt', 'demo').limit(MAX_CATALOG + 1).get(),
    db.collection('ojek').where('active', '==', true).count().get(),
    db.collection('seller_applications').where('status', '==', 'menunggu').count().get(),
    // Pakai indeks waktu yang sudah ada. Baca proyeksi minimal dan batasi biaya Spark.
    db.collection('stock_movements').where('createdAt', '>=', since).where('createdAt', '<', today)
      .select('action', 'productId', 'business_id', 'quantity', 'createdAt').limit(MAX_MOVEMENTS + 1).get(),
  ]);
  if ([shops, products, services].some(snapshot => snapshot.size > MAX_CATALOG)) {
    throw new MarketplaceError('Katalog melebihi batas pembacaan ringkasan operasional. Buka daftar UMKM untuk melihat detail.', 503);
  }

  const shopMap = new Map(shops.docs.filter(doc => !doc.get('deletedAt') && doc.get('demo') !== true && !demoId(doc.id)).map(doc => [doc.id, doc.data()]));
  const productMap = new Map(products.docs.filter(doc => !doc.get('deletedAt') && doc.get('demo') !== true && !demoId(doc.id) && shopMap.has(doc.get('business_id')))
    .map(doc => [doc.id, doc.data()]));
  const sales = new Map<string, { earliest: number; units: number }>();
  const forecastLimited = movements.size > MAX_MOVEMENTS;
  if (!forecastLimited) {
    for (const doc of movements.docs) {
      const { action, productId, business_id, quantity, createdAt } = doc.data();
      if (action !== 'order_completed' || productMap.get(productId)?.business_id !== business_id
        || !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(createdAt)) continue;
      const prior = sales.get(productId);
      sales.set(productId, { earliest: Math.min(createdAt, prior?.earliest ?? today), units: (prior?.units ?? 0) + quantity });
    }
  }

  const stocked = new Set<string>();
  let lowStock = 0;
  let forecastShortage = 0;
  const rows = [...productMap].map(([id, product]): TomorrowForecastRow => {
    const sale = sales.get(id);
    const available = Number.isSafeInteger(product.stock_available) && product.stock_available >= 0 ? Number(product.stock_available) : null;
    const minimum = Number.isSafeInteger(product.min_stock) && product.min_stock >= 0 ? Number(product.min_stock) : 0;
    if (available !== null && available > 0) stocked.add(product.business_id);
    if (available !== null && available <= minimum) lowStock++;
    const inventoryStart = Number.isFinite(product.inventoryStartedAt) && product.inventoryStartedAt > 0 ? Number(product.inventoryStartedAt) : today;
    const firstKnown = Math.min(inventoryStart, sale?.earliest ?? today, today);
    const firstDay = jakartaDayWindow(1, firstKnown).start;
    const coveredDays = Math.min(SALES_DAYS, (today - firstDay) / DAY);
    const expected = !forecastLimited && coveredDays >= MIN_HISTORY
      ? Math.round((sale?.units ?? 0) / coveredDays * 10) / 10 : null;
    const shortage = expected !== null && available !== null && available < Math.ceil(expected);
    if (shortage) forecastShortage++;
    const name = shopMap.get(product.business_id)?.business_name;
    return {
      id, name: String(product.product_name || 'Produk tanpa nama'),
      shop: String(name || 'Toko tanpa nama'), shopId: product.business_id,
      unit: String(product.unit || 'pcs'), demo: product.demo === true,
      available, minimum, expected, coveredDays, sold: sale?.units ?? 0, shortage,
    };
  });
  rows.sort((a, b) => Number(b.shortage) - Number(a.shortage)
    || (b.expected ?? -1) - (a.expected ?? -1) || a.name.localeCompare(b.name, 'id'));

  const readyShops = [...shopMap].filter(([id, shop]) => checkoutReadiness(shop, stocked.has(id)).ready).length;
  return {
    generatedAt: now,
    pendingApplications: applications.data().count,
    activeShops: shopMap.size,
    readyShops,
    activeProducts: productMap.size,
    activeServices: services.docs.filter(doc => !doc.get('deletedAt') && doc.get('demo') !== true && !demoId(doc.id) && shopMap.has(doc.get('business_id'))).length,
    activeDrivers: drivers.data().count,
    lowStock,
    forecastShortage,
    forecast: {
      date: jakartaDate(tomorrow), from: jakartaDate(since), through: jakartaDate(today - 1),
      minDays: MIN_HISTORY, limited: forecastLimited, rows,
    },
  };
}

let cached: { date: string; until: number; promise: Promise<AdminOperations> } | undefined;

export function cachedAdminOperations(): Promise<AdminOperations> {
  const now = Date.now();
  const date = jakartaDate(now);
  if (cached && cached.date === date && now < cached.until) return cached.promise;
  const entry = { date, until: now + CACHE_MS, promise: adminOperations(now) };
  cached = entry;
  entry.promise.catch(() => { if (cached === entry) cached = undefined; });
  return entry.promise;
}
