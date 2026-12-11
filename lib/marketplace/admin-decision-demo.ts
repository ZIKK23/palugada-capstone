import {
  aggregateDecisionCommerce, aggregateDecisionTraffic, decisionWindow, standardDecisionDates,
  type DecisionCatalog, type DecisionDashboard, type DecisionEvent, type DecisionFilters, type DecisionOrder,
} from './admin-decision';

import { jakartaDate, jakartaDayWindow } from './dates';
import type { AdminOperations, TomorrowForecastRow } from './admin-metrics';

const DAY = 86_400_000;
const FORECAST_DAYS = 14;
const MIN_HISTORY = 7;

const fixtures = [
  { name: 'Dapur Umbi', area: 'Cibodas', category: 'makanan', product: 'Keripik Kampung', price: 12000, stock: 0 },
  { name: 'Kedai Kopi Kampung', area: 'Cibodas', category: 'minuman', product: 'Kopi Arabika', price: 39000, stock: 14 },
  { name: 'Kriya Tenun', area: 'Palnunjuk', category: 'kerajinan', product: 'Pouch Tenun', price: 74000, stock: 4 },
  { name: 'Kebun Teh Lokal', area: 'Cuelereum', category: 'minuman', product: 'Teh Hijau', price: 26000, stock: 11 },
  { name: 'Studio Cahaya', area: 'Cuelereum', category: 'kerajinan', product: 'Album Foto', price: 88000, stock: 8 },
  { name: 'Pawon Kriya', area: 'Palnunjuk', category: 'makanan', product: 'Paket Kudapan', price: 27000, stock: 3 },
];

export function buildDemoDashboard(filters: DecisionFilters, now = Date.now()): DecisionDashboard & { demoForecast: AdminOperations['forecast'] } {
  const range = decisionWindow(filters.from, filters.to, now);
  if (!range) throw new Error('Pilih rentang maksimal 90 hari penuh WIB.');
  const today = jakartaDayWindow(1, now).start;
  const catalog: DecisionCatalog = {
    shops: new Map(), items: new Map(),
    categories: new Map([['makanan', 'Makanan'], ['minuman', 'Minuman'], ['kerajinan', 'Kerajinan']]),
  };
  for (const [index, shop] of fixtures.entries()) {
    const id = String(index);
    catalog.shops.set(id, { id, name: shop.name, area: shop.area, active: true, ready: shop.stock > 0 });
    catalog.items.set(id, { id, name: shop.product, shopId: id, category: shop.category, active: true, low: shop.stock <= 4, kind: 'produk' });
  }
  catalog.items.set('foto', { id: 'foto', name: 'Foto Produk', shopId: '4', category: 'kerajinan', active: true, low: false, kind: 'jasa' });
  const orders: (DecisionOrder & { items: { productId: string; name: string; price: number; quantity: number }[] })[] = [];
  const events: DecisionEvent[] = [];
  for (let day = 1; day <= 180; day++) {
    const at = today - day * DAY + 10 * 3600_000;
    const count = 1 + day % (day <= 45 ? 6 : 4);
    for (let index = 0; index < count; index++) {
      const shop = (day + index) % fixtures.length;
      const { price, product } = fixtures[shop];
      const quantity = 1 + (day + index * 2) % 5;
      const sale = day + index;
      orders.push({ id: day + '-' + index, businessId: String(shop), createdAt: at,
        paymentStatus: sale % 8 ? 'lunas' : 'belum_lunas',
        fulfillmentStatus: sale % 8 ? 'selesai' : sale % 16 ? 'menunggu_seller' : 'dibatalkan',
        subtotal: price * quantity, discount: sale % 4 === 0 ? 2000 : 0,
        items: [{ productId: String(shop), name: product, price, quantity }],
      });
    }
    if (day > 90) continue;
    for (let index = 0; index < 3 + day % 5; index++) {
      const session = day + '-' + index;
      const shop = String((day + index) % fixtures.length);
      events.push({ at, kind: 'PAGE_VIEW', session, shop: '', product: '', service: '' });
      events.push({ at, kind: 'PRODUCT_VIEW', session, shop, product: shop, service: '' });
      if (index === 0) events.push({ at, kind: 'SERVICE_VIEW', session, shop: '4', product: '', service: 'foto' });
    }
  }
  const items = [...catalog.items.values()].filter(item => (!filters.category || item.category === filters.category)
    && (!filters.area || catalog.shops.get(item.shopId)?.area === filters.area));
  const shopIds = new Set(items.map(item => item.shopId));
  const shops = [...catalog.shops.values()].filter(shop => shopIds.has(shop.id));
  const applications = [{ name: 'Warung Pagi', area: 'Cibodas' }, { name: 'Bengkel Roda', area: 'Palnunjuk' }]
    .filter(shop => !filters.area || shop.area === filters.area);
  const low = items.filter(item => item.low).length;
  // The report window is independent of the 14 complete days used for tomorrow's forecast.
  const recentSales = new Map<string, number>();
  for (const order of orders) {
    if (order.createdAt < today - FORECAST_DAYS * DAY || order.fulfillmentStatus !== 'selesai' || order.paymentStatus !== 'lunas') continue;
    for (const line of order.items) recentSales.set(line.productId, (recentSales.get(line.productId) ?? 0) + line.quantity);
  }
  const rows: TomorrowForecastRow[] = items.filter(item => item.kind === 'produk').map(item => {
    const shop = fixtures[Number(item.shopId)];
    const sold = recentSales.get(item.id) ?? 0;
    const expected = Math.round(sold / FORECAST_DAYS * 10) / 10;
    return { id: item.id, shopId: item.shopId, name: item.name, shop: shop.name, unit: 'pcs', demo: true,
      available: shop.stock, minimum: 4, sold, expected, coveredDays: FORECAST_DAYS, shortage: shop.stock < Math.ceil(expected) };
  });
  rows.sort((a, b) => Number(b.shortage) - Number(a.shortage) || (b.expected ?? 0) - (a.expected ?? 0));
  return {
    demoForecast: { date: jakartaDate(today + DAY), from: jakartaDate(today - FORECAST_DAYS * DAY),
      through: jakartaDate(today - DAY), minDays: MIN_HISTORY, limited: false, rows },
    filters, previous: standardDecisionDates(range.days, range.split), generatedAt: now, capturedAt: now,
    areas: [...new Set(fixtures.map(shop => shop.area))].sort(),
    categories: [...catalog.categories].map(([id, name]) => ({ id, name })),
    search: [...shops.map(shop => ({ id: 'shop-' + shop.id, name: shop.name, context: shop.area, href: '#peringkat' })),
      ...items.map(item => ({ id: 'item-' + item.id, name: item.name, context: catalog.shops.get(item.shopId)?.name ?? '', href: '#peringkat' }))],
    catalog: { active: shops.length, ready: shops.filter(shop => shop.ready).length, low },
    commerce: { data: aggregateDecisionCommerce(orders, catalog, filters, range) },
    traffic: { data: aggregateDecisionTraffic(events, catalog, filters, range, today - 90 * DAY) },
    operations: { data: { pending: applications.length, oldest: applications.length ? today - 2 * DAY : null,
      oldestName: applications[0]?.name ?? null, lowReviews: 0, partial: false, capturedAt: now,
      activity: applications.map((item, index) => ({ label: 'Pengajuan toko', entity: item.name,
        at: today - (2 - index) * DAY, status: 'Menunggu', href: '#aktivitas' })),
    } },
    alerts: [
      ...applications.map(item => ({ label: 'Pengajuan ' + item.name, detail: 'Menunggu verifikasi.', tone: 'urgent' as const, href: '#aktivitas' })),
      ...(low ? [{ label: low + ' produk mendekati stok minimum', detail: 'Periksa kebutuhan persediaan.', tone: 'review' as const, href: '#peringkat' }] : []),
    ],
  };
}
