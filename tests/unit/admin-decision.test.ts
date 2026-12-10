import { describe, expect, it } from 'vitest';
import {
  aggregateDecisionCommerce, aggregateDecisionTraffic, decisionWindow, percentChange, standardDecisionDates,
  type DecisionCatalog, type DecisionDashboard, type DecisionEvent, type DecisionOrder,
} from '@/lib/marketplace/admin-decision';
import { decisionCsv } from '@/app/(dashboard)/admin/decision-report';

const DAY = 86_400_000;
const now = Date.parse('2026-12-12T00:15:00+07:00');
const filters = { from: '2026-12-09', to: '2026-12-11', area: '', category: '' };
const range = decisionWindow(filters.from, filters.to, now)!;
const catalog: DecisionCatalog = {
  shops: new Map([
    ['a', { id: 'a', name: 'Warung A', area: 'CIBODAS', active: true, ready: true }],
    ['b', { id: 'b', name: 'Warung B', area: 'PALNUNJUK', active: true, ready: false }],
  ]),
  items: new Map([
    ['kopi', { id: 'kopi', name: 'Kopi', shopId: 'a', active: true, category: 'food', kind: 'produk', low: false }],
    ['kain', { id: 'kain', name: 'Kain', shopId: 'a', active: true, category: 'craft', kind: 'produk', low: false }],
    ['jasa', { id: 'jasa', name: 'Jahit', shopId: 'b', active: true, category: 'service', kind: 'jasa', low: false }],
  ]),
  categories: new Map([['food', 'Makanan'], ['craft', 'Kerajinan'], ['service', 'Jasa']]),
};
const order = (id: string, createdAt = range.split, changes: Partial<DecisionOrder> = {}): DecisionOrder => ({
  id, businessId: 'a', createdAt, fulfillmentStatus: 'selesai', paymentStatus: 'lunas', subtotal: 30_000, discount: 3_001,
  items: [{ productId: 'kopi', price: 10_000, quantity: 1 }, { productId: 'kain', price: 10_000, quantity: 2 }], ...changes,
});
const event = (kind: string, overrides: Partial<DecisionEvent> = {}): DecisionEvent => ({
  at: range.split + 2000, kind, session: 'session-a', product: '', service: '', shop: '', ...overrides,
});

describe('analitik transaksi dasbor admin', () => {
  it('memakai hari penuh Asia/Jakarta dan dua jendela sama panjang', () => {
    expect(standardDecisionDates(3, now)).toEqual({ from: filters.from, to: filters.to });
    expect(new Date(range.split).toISOString()).toBe('2026-12-08T17:00:00.000Z');
    expect(range.split - range.start).toBe(range.end - range.split);
    expect(decisionWindow(filters.from, '2026-12-12', now)).toBeNull();
    expect(decisionWindow('2026-11-31', '2026-12-11', now)).toBeNull();
    expect(decisionWindow('2026-09-12', filters.to, now)).toBeNull();
    expect(percentChange(10, 0)).toBeNull();
    expect(percentChange(80, 100)).toBe(-20);
  });

  it('menghitung satu dokumen sekali dan mengeluarkan demo, pembatalan, serta pengembalian dari GMV', () => {
    const records = [
      order('a'), order('a'), order('b', range.split, { paymentStatus: 'dikembalikan' }),
      order('c', range.split, { fulfillmentStatus: 'dibatalkan' }),
      order('d', range.split, { demo: true }), order('e', range.split, { businessId: 'palugada-demo-shop' }),
      order('f', range.end), order('g', range.start - 1),
      order('prev', range.split - 1), order('before', range.start),
    ];
    const result = aggregateDecisionCommerce(records, catalog, filters, range);
    expect(result.current).toMatchObject({ orders: 3, gmv: 26999, cancelled: 1, paid: 1 });
    expect(result.previous).toMatchObject({ orders: 2, gmv: 53998 });
    expect(result.excludedDemo).toBe(2);
    expect(result.trend[0].currentOrders).toBe(3);
    expect(result.trend[2].previousOrders).toBe(1);
    expect(result.topUnits.map(row => [row.name, row.value])).toEqual([['Kain', 2], ['Kopi', 1]]);
  });

  it('membagi nilai bersih dengan sisa pembulatan, kategori, dan area', () => {
    const rows = [order('mixed'), order('uncertain', range.split, { items: undefined, subtotal: 1000, discount: 0 })];
    const all = aggregateDecisionCommerce(rows, catalog, filters, range);
    const food = aggregateDecisionCommerce(rows, catalog, { ...filters, area: 'CIBODAS', category: 'food' }, range);
    const craft = aggregateDecisionCommerce(rows, catalog, { ...filters, area: 'CIBODAS', category: 'craft' }, range);
    expect(food.current).toMatchObject({ gmv: 9000, orders: 1 });
    expect(craft.current).toMatchObject({ gmv: 17999, orders: 1 });
    expect(all.categories.reduce((sum, category) => sum + category.value, 0)).toBe(all.current.gmv);
    expect(all.unattributed).toBe(1000);
    expect(aggregateDecisionCommerce(rows, catalog, { ...filters, area: 'PALNUNJUK' }, range).current.orders).toBe(0);
  });

  it('memerlukan dasar minimal sebelum memberi sinyal penurunan atau pertumbuhan', () => {
    const rows = Array.from({ length: 5 }, (_, i) => order('a-' + i, range.split - DAY));
    rows.push(order('b-prev', range.split - 1, { businessId: 'b' }), order('a-now'));
    const result = aggregateDecisionCommerce(rows, catalog, filters, range);
    expect(result.decliningCount).toBe(1);
    expect(result.declining[0]).toMatchObject({ id: 'a', change: -80 });
    expect(aggregateDecisionCommerce(rows, catalog, filters, range, 85).decliningCount).toBe(0);
    expect(result.shopGrowth).toEqual([]);
  });
});

describe('aktivitas tercatat dan laporan', () => {
  it('menghitung sesi secara unik tanpa memakai interaksi sebagai konversi', () => {
    const events = [
      event('PAGE_VIEW'), event('PAGE_VIEW'), event('PAGE_VIEW', { at: range.split + DAY }),
      event('PRODUCT_VIEW', { product: 'kopi', shop: 'a' }),
      event('PRODUCT_VIEW', { product: 'kopi', shop: 'a' }),
      event('SERVICE_VIEW', { service: 'jasa', session: 'session-b', shop: 'b' }),
      event('WHATSAPP_CLICK', { service: 'jasa', session: 'session-b', shop: 'b' }),
      event('PAGE_VIEW', { at: range.split - 1 }), event('PAGE_VIEW', { session: 'demo', demo: true }),
    ];
    const all = aggregateDecisionTraffic(events, catalog, filters, range, range.start);
    const scoped = aggregateDecisionTraffic(events, catalog, { ...filters, area: 'PALNUNJUK', category: 'service' }, range, range.split);
    expect(all).toMatchObject({ sessions: 1, previousSessions: 1, channels: { product: 1, service: 1, contact: 1 } });
    expect(scoped).toMatchObject({ sessions: 1, previousSessions: null, channels: { product: 0, service: 1, contact: 1 } });
    expect(scoped.products).toEqual([]);
    expect(scoped.services[0]).toMatchObject({ name: 'Jahit', value: 2, change: null });
    expect(all).not.toHaveProperty('conversion');
  });

  it('menetralkan rumus CSV dan mencantumkan filter serta keterbatasan data', () => {
    const dataset: DecisionDashboard = {
      filters: { ...filters, area: '=Pengujian' }, previous: standardDecisionDates(3, range.split),
      generatedAt: now, capturedAt: now, areas: [], categories: [], search: [], catalog: { active: 0, ready: 0, low: 0 },
      commerce: { data: aggregateDecisionCommerce([], catalog, filters, range) },
      traffic: { error: 'Belum tersedia' }, operations: { error: 'Belum tersedia' }, alerts: [],
    };
    const csv = decisionCsv(dataset);
    expect(csv).toContain('"' + "'" + '=Pengujian"');
    expect(csv).toContain('"Nilai"');
    expect(csv).toContain('Pesanan belum mempunyai pengenal sesi');
    expect(csv).toContain(filters.from);
  });
});
