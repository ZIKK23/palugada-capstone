import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!host || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error('Gunakan emulator Firestore lokal.');
if (!authHost || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(authHost)) throw new Error('Gunakan emulator Auth lokal.');
const app = initializeApp({ projectId: 'demo-palugada' }, 'admin-monitoring-test');
const db = getFirestore(app);
vi.mock('@/lib/server/admin', () => ({ adminDb: () => db, adminAuth: () => getAuth(app), prepareAdmin: async () => {} }));
const refreshCatalog = vi.fn();
vi.mock('@/lib/firestore/catalog-version', () => ({ refreshCatalog }));
const { platformMetrics, shopAggregates, cachedShopAggregates, shopDetail, deactivateCatalogItem, unlockCatalogItem } = await import('@/lib/server/admin-monitoring');
const { GET: GET_DETAIL } = await import('@/app/api/admin/umkm/[id]/route');
const { POST: POST_ACTION } = await import('@/app/api/admin/umkm/[id]/[action]/route');
const { GET } = await import('@/app/api/admin/monitoring/route');
const { adminOperations } = await import('@/lib/server/admin-operations');
const { GET: GET_UMKM } = await import('@/app/api/admin/umkm/route');
const { jakartaDayWindow } = await import('@/lib/marketplace/dates');
const { catalogState } = await import('@/lib/firestore/catalog-cache');

const DAY = 86_400_000;
const order = (createdAt: number, extra: Record<string, unknown> = {}) => ({
  businessId: 'shop-a', subtotal: 10000, discount: 0, deliveryFee: 5000,
  paymentStatus: 'lunas', fulfillmentStatus: 'selesai', createdAt, ...extra,
});

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/demo-palugada/databases/(default)/documents`, { method: 'DELETE' });
  if (!cleared.ok) throw new Error('Data tes gagal dibersihkan.');
});

describe('platformMetrics', () => {
  it('counts a mixed seed and ignores orders outside the range', async () => {
    const now = Date.now();
    const { start } = jakartaDayWindow(7, now);
    await db.collection('orders').add(order(now));
    await db.collection('orders').add(order(now, { subtotal: 20000, discount: 5000 }));
    await db.collection('orders').add(order(now, { paymentStatus: 'menunggu', fulfillmentStatus: 'menunggu' }));
    await db.collection('orders').add(order(now, { fulfillmentStatus: 'dibatalkan' }));
    await db.collection('orders').add(order(now, { paymentStatus: 'refund_pending', fulfillmentStatus: 'dibatalkan' }));
    await db.collection('orders').add(order(now, { fulfillmentStatus: 'kedaluwarsa', paymentStatus: 'menunggu' }));
    await db.collection('orders').add(order(now, { demo: true }));
    await db.collection('orders').add(order(start - 1));
    await db.collection('orders').add(order(start - 10 * DAY));
    const result = await platformMetrics(7);
    expect(result).toMatchObject({ days: 7, orders: 7, gmv: 10000 + 15000 + 10000, cancelled: 3 });
    expect(result.trend).toHaveLength(7);
    expect(result.end - result.start).toBe(7 * DAY);
    expect(result).toMatchObject({ completed: 3, paidOrders: 3, pendingProof: 0, pendingRefund: 1 });
    // 30 hari menjangkau pesanan 10 hari lalu
    expect((await platformMetrics(30)).orders).toBe(9);
  });

  it('rejects ranges other than 7, 30 and 90', async () => {
    await expect(platformMetrics(14)).rejects.toMatchObject({ status: 400 });
    await expect(platformMetrics(Number.NaN)).rejects.toMatchObject({ status: 400 });
  });

  it('counts only active shops that have an owner as active sellers', async () => {
    await db.doc('bisnis/a').set({ is_active: true, owner_uid: 'u1' });
    await db.doc('bisnis/b').set({ is_active: true, owner_uid: 'u2' });
    await db.doc('bisnis/c').set({ is_active: false, owner_uid: 'u3' });
    await db.doc('bisnis/d').set({ is_active: true, owner_uid: null });
    await db.doc('bisnis/e').set({ is_active: true });
    expect((await platformMetrics(7)).activeSellers).toBe(2);
  });
});

describe('GET /api/admin/monitoring', () => {
  const signUp = async (email: string, role: string) => {
    const result = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Emulator-only-password', returnSecureToken: true }),
    });
    const { idToken, localId } = await result.json();
    await db.doc('users/' + localId).set({ role });
    return { Authorization: `Bearer ${idToken}` };
  };
  const url = 'http://localhost/api/admin/monitoring';

  it('answers 401 without a session and 403 for a customer', async () => {
    expect((await GET(new Request(url))).status).toBe(401);
    const customer = await signUp('monitor-customer@example.invalid', 'pelanggan');
    expect((await GET(new Request(url, { headers: customer }))).status).toBe(403);
  });

  it('filters decision data from the emulator, keeps cache scopes correct, and excludes private values', async () => {
    const admin = await signUp('decision-admin@example.invalid', 'superadmin');
    const seller = await signUp('decision-seller@example.invalid', 'seller');
    const now = Date.now();
    const { start: today } = jakartaDayWindow(1, now);
    const shop = { business_name: 'Warung Uji', is_active: true, owner_uid: 'private-owner', area_name: 'CIBODAS',
      payment_qris: true, qris_image_url: 'PRIVATE-QRIS-IMAGE', fulfillment_pickup: true };
    const purchase = order(today - DAY + 30_000, { subtotal: 30_000, discount: 3_001, buyerName: 'PRIVATE-BUYER',
      address: { phone: 'PRIVATE-ADDRESS' }, items: [{ productId: 'kopi', price: 10_000, quantity: 1 },
        { productId: 'kain', price: 10_000, quantity: 2 }] });
    const fixture = {
      'bisnis/shop-a': shop,
      'bisnis/hidden-demo': { ...shop, demo: true, business_name: 'Toko demo' },
      'bisnis/shop-other': { ...shop, area_name: 'PALNUNJUK' },
      'kategori/food': { category_name: 'Makanan', is_active: true },
      'kategori/craft': { category_name: 'Kerajinan', is_active: true },
      'produk/kopi': { product_name: 'Kopi', category_id: 'food', business_id: 'shop-a', is_active: true,
        stock_available: 2, min_stock: 2, cost_price: 114471 },
      'produk/kain': { product_name: 'Kain', category_id: 'craft', business_id: 'shop-a', is_active: true,
        stock_available: 10, min_stock: 2 },
      'orders/purchase-a': purchase,
      'orders/demo-order': { ...purchase, demo: true },
      'orders/demo-shop-order': { ...purchase, businessId: 'hidden-demo' },
      'orders/today': { ...purchase, createdAt: today + 1000 },
      'analytics_events/visit': { event_type: 'PAGE_VIEW', session_id: 'raw-visit', createdAt: Timestamp.fromMillis(today - 9000) },
      'analytics_events/view': { event_type: 'PRODUCT_VIEW', session_id: 'raw-visit',
        product_id: 'kopi', business_id: 'shop-a', createdAt: Timestamp.fromMillis(today - 8000) },
      'ulasan/review-a': { item_id: 'kopi', rating: 2, createdAt: Timestamp.fromMillis(now - 10_000), comment: 'PRIVATE-REVIEW' },
      'seller_applications/customer-a': { business_name: 'Usaha Baru', status: 'menunggu', area_name: 'CIBODAS',
        phone: 'PRIVATE-PHONE', submittedAt: Timestamp.fromMillis(now - 200_000) },
    };
    await Promise.all(Object.entries(fixture).map(([path, value]) => db.doc(path).set(value)));
    const path = url + '?view=decision';
    expect((await GET(new Request(path))).status).toBe(401);
    expect((await GET(new Request(path, { headers: seller }))).status).toBe(403);
    const food = await GET(new Request(path + '&area=CIBODAS&category=food', { headers: admin }));
    expect(food.status).toBe(200);
    expect(food.headers.get('Cache-Control')).toBe('private, no-store');
    const scoped = await food.json();
    expect(scoped).toMatchObject({
      catalog: { active: 1, ready: 1, low: 1 },
      commerce: { data: { current: { orders: 1, gmv: 9000 }, excludedDemo: 2 } },
      traffic: { data: { sessions: 1, channels: { product: 1 } } },
      operations: { data: { pending: 1, lowReviews: 1, oldestName: 'Usaha Baru' } },
    });
    expect(JSON.stringify(scoped)).not.toMatch(/PRIVATE|private-owner|raw-visit|114471/);
    const other = await GET(new Request(path + '&area=PALNUNJUK&category=craft', { headers: admin }));
    expect(await other.json()).toMatchObject({
      catalog: { active: 0 },
      commerce: { data: { current: { orders: 0, gmv: 0 } } },
      traffic: { data: { sessions: 1, channels: { product: 0 } } },
      operations: { data: { pending: 0 } },
    });
    const unscoped = await GET(new Request(path, { headers: admin }));
    expect(await unscoped.json()).toMatchObject({ commerce: { data: { current: { orders: 1, gmv: 26999 } } } });
    expect((await GET(new Request(path + '&from=2026-02-31', { headers: admin }))).status).toBe(400);
  });

  it('serves metrics to a superadmin with no-store and rejects a bad range', async () => {
    const admin = await signUp('monitor-admin@example.invalid', 'superadmin');
    await db.collection('orders').add(order(Date.now()));
    const ok = await GET(new Request(url + '?days=7', { headers: admin }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Cache-Control')).toBe('no-store');
    expect(await ok.json()).toMatchObject({ days: 7, orders: 1, gmv: 10000 });
    const view = url + '?view=operations';
    expect((await GET(new Request(view))).status).toBe(401);
    const seller = await signUp('monitor-seller@example.invalid', 'seller');
    expect((await GET(new Request(view, { headers: seller }))).status).toBe(403);
    const operations = await GET(new Request(view, { headers: admin }));
    expect(operations.status).toBe(200);
    expect(operations.headers.get('Cache-Control')).toBe('no-store');
    expect(await operations.json()).toMatchObject({ activeShops: 0, forecast: { rows: [] } });
    const bad = await GET(new Request(url + '?days=14', { headers: admin }));
    expect(bad.status).toBe(400);
  });
});


describe('ringkasan operasional dan prakiraan besok', () => {
  it('menyaring pergerakan, memakai hari WIB yang selesai, dan menandai riwayat pendek', async () => {
    const now = Date.parse('2026-12-11T01:00:00+07:00');
    const { start: today } = jakartaDayWindow(1, now);
    const shop = { is_active: true, owner_uid: 'pemilik', payment_cash: true, fulfillment_pickup: true };
    const product = { business_id: 'shop-a', is_active: true, stock_available: 1, min_stock: 1, unit: 'bungkus' };
    const sale = { productId: 'kopi', business_id: 'shop-a', action: 'order_completed', createdAt: today - DAY, quantity: 28 };
    const fixture = {
      'bisnis/shop-a': { ...shop, business_name: 'Toko A' },
      'bisnis/legacy': { ...shop, owner_uid: null },
      'bisnis/off': { ...shop, is_active: false },
      'produk/kopi': { ...product, product_name: 'Kopi', inventoryStartedAt: today - 20 * DAY, cost_price: 7300 },
      'produk/baru': { ...product, product_name: 'Teh', stock_available: 10, inventoryStartedAt: today - 2 * DAY },
      'produk/lama': { ...product, product_name: 'Jahe', stock_available: 8 },
      'produk/terhapus': { ...product, deletedAt: now },
      'produk/toko-nonaktif': { ...product, business_id: 'off' },
      'jasa/foto': { business_id: 'shop-a', is_active: true },
      'ojek/aktif': { active: true },
      'seller_applications/baru': { status: 'menunggu' },
      'seller_applications/lama': { status: 'disetujui' },
      'stock_movements/selesai': sale,
      'stock_movements/legacy': { ...sale, productId: 'lama', createdAt: today - 14 * DAY, quantity: 14 },
      'stock_movements/batal': { ...sale, action: 'order_released', quantity: 500 },
      'stock_movements/hari-ini': { ...sale, createdAt: today, quantity: 500 },
      'stock_movements/sebelum-jendela': { ...sale, createdAt: today - 14 * DAY - 1, quantity: 500 },
      'stock_movements/salah-toko': { ...sale, business_id: 'off', quantity: 500 },
    };
    await Promise.all(Object.entries(fixture).map(([path, value]) => db.doc(path).set(value)));
    const overview = await adminOperations(now);
    expect(overview).toMatchObject({
      activeShops: 2, readyShops: 1, activeProducts: 3, activeServices: 1, activeDrivers: 1,
      pendingApplications: 1, forecastShortage: 1, lowStock: 1,
      forecast: { date: '2026-12-12', from: '2026-11-27', through: '2026-12-10', limited: false },
    });
    expect(overview.forecast.rows[0]).toMatchObject({ id: 'kopi', sold: 28, expected: 2, available: 1, shortage: true });
    expect(overview.forecast.rows.find(row => row.id === 'baru')).toMatchObject({ expected: null, coveredDays: 2 });
    expect(overview.forecast.rows.find(row => row.id === 'lama')).toMatchObject({ expected: 1, coveredDays: 14 });
    expect(JSON.stringify(overview)).not.toMatch(/cost_price|owner_uid|qris_image_url/);
  });
});
describe('shopAggregates', () => {
  const readyShop = { is_active: true, owner_uid: 'u', payment_cash: true, fulfillment_pickup: true };
  const product = (business_id: string, extra: Record<string, unknown> = {}) =>
    ({ business_id, is_active: true, stock_available: 3, cost_price: 500, ...extra });

  it('aggregates per shop without leaking between shops', async () => {
    const now = Date.now();
    await db.doc('bisnis/a').set(readyShop);
    await db.doc('bisnis/b').set(readyShop);
    await db.doc('bisnis/off').set({ ...readyShop, is_active: false });
    await db.collection('orders').add(order(now, { businessId: 'unknown-shop' }));
    await db.collection('orders').add(order(now, { businessId: 'off' }));
    await db.collection('orders').add(order(now, { businessId: 'b', subtotal: 7000 }));
    await db.collection('orders').add(order(now, { businessId: 'a', subtotal: 10000 }));
    await db.collection('orders').add(order(now, { businessId: 'a', subtotal: 20000, discount: 5000 }));
    await db.collection('orders').add(order(now, { businessId: 'a', fulfillmentStatus: 'dibatalkan' }));
    await db.collection('produk').add(product('a'));
    await db.collection('produk').add(product('a', { stock_available: 0 }));
    await db.collection('produk').add(product('b'));
    await db.collection('produk').add(product('a', { is_active: false }));
    await db.collection('jasa').add({ business_id: 'a', is_active: true });
    await db.collection('jasa').add({ business_id: 'b', is_active: false });
    const result = await shopAggregates();
    expect(Object.keys(result.shops).sort()).toEqual(['a', 'b']);
    expect(result.end - result.start).toBe(30 * DAY);
    expect(result.shops.a).toEqual({ orders30: 3, gmv30: 25000, activeProducts: 2, activeServices: 1, readiness: { ready: true, missing: [] } });
    expect(result.shops.b).toEqual({ orders30: 1, gmv30: 7000, activeProducts: 1, activeServices: 0, readiness: { ready: true, missing: [] } });
  });

  it('reuses cached aggregates until the catalog version changes or the time limit passes', async () => {
    let stamp = 'v1';
    catalogState.version = async () => stamp;
    try {
      await db.doc('bisnis/a').set(readyShop);
      await db.collection('produk').add(product('a'));
      expect((await cachedShopAggregates()).shops.a.activeProducts).toBe(1);
      await db.collection('produk').add(product('a'));
      // Pembacaan kedua memakai cache: produk baru belum terhitung.
      expect((await cachedShopAggregates()).shops.a.activeProducts).toBe(1);
      stamp = 'v2';
      expect((await cachedShopAggregates()).shops.a.activeProducts).toBe(2);
      await db.collection('produk').add(product('a'));
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60_000 + 1);
      expect((await cachedShopAggregates()).shops.a.activeProducts).toBe(3);
    } finally {
      vi.restoreAllMocks();
      catalogState.version = undefined;
    }
  });

  it('reports one readiness code per gap', async () => {
    const shops: Record<string, Record<string, unknown>> = {
      owner: { ...readyShop, owner_uid: '' },
      pay: { ...readyShop, payment_cash: false },
      qris: { ...readyShop, payment_qris: true },
      ship: { ...readyShop, fulfillment_pickup: false, fulfillment_delivery: true, delivery_fee: -5 },
      stock: { ...readyShop },
      ok: { ...readyShop },
    };
    for (const [id, data] of Object.entries(shops)) {
      await db.doc('bisnis/' + id).set(data);
      if (id !== 'stock') await db.collection('produk').add(product(id));
    }
    await db.collection('produk').add(product('stock', { stock_available: 0 }));
    const { shops: result } = await shopAggregates();
    expect(result.owner.readiness.missing).toEqual(['pemilik']);
    expect(result.pay.readiness.missing).toEqual(['pembayaran']);
    expect(result.qris.readiness.missing).toEqual(['qris']);
    expect(result.ship.readiness.missing).toEqual(['pemenuhan']);
    expect(result.stock.readiness.missing).toEqual(['produk']);
    expect(result.ok.readiness).toEqual({ ready: true, missing: [] });
  });

  it('ignores deleted products and orders outside 30 days', async () => {
    const now = Date.now();
    const { start } = jakartaDayWindow(30, now);
    await db.doc('bisnis/a').set(readyShop);
    await db.collection('produk').add(product('a', { deletedAt: now }));
    await db.collection('jasa').add({ business_id: 'a', is_active: true, deletedAt: now });
    await db.collection('orders').add(order(start - 1, { businessId: 'a' }));
    await db.collection('orders').add(order(now, { businessId: 'a' }));
    const { shops } = await shopAggregates();
    expect(shops.a).toEqual({ orders30: 1, gmv30: 10000, activeProducts: 0, activeServices: 0, readiness: { ready: false, missing: ['produk'] } });
  });

  describe('GET /api/admin/umkm', () => {
    const signUp = async (email: string, role: string) => {
      const result = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Emulator-only-password', returnSecureToken: true }),
      });
      const { idToken, localId } = await result.json();
      await db.doc('users/' + localId).set({ role });
      return { Authorization: `Bearer ${idToken}` };
    };
    const url = 'http://localhost/api/admin/umkm';

    it('answers 401 without a session and 403 for a customer', async () => {
      expect((await GET_UMKM(new Request(url))).status).toBe(401);
      const customer = await signUp('umkm-customer@example.invalid', 'pelanggan');
      expect((await GET_UMKM(new Request(url, { headers: customer }))).status).toBe(403);
    });

    it('serves no-store aggregates without stock, cost or image data', async () => {
      const admin = await signUp('umkm-admin@example.invalid', 'superadmin');
      await db.doc('bisnis/a').set({ ...readyShop, payment_qris: true, qris_image_url: 'data:image/png;base64,SECRET' });
      await db.collection('produk').add(product('a'));
      const ok = await GET_UMKM(new Request(url, { headers: admin }));
      expect(ok.status).toBe(200);
      expect(ok.headers.get('Cache-Control')).toBe('no-store');
      const text = await ok.text();
      expect(JSON.parse(text).shops.a.activeProducts).toBe(1);
      for (const forbidden of ['stock_available', 'cost_price', 'qris_image_url', 'SECRET']) expect(text).not.toContain(forbidden);
    });
  });
});

describe('deactivate and unlock catalog items', () => {
  const SUPER = { uid: 'sa', email: null, role: 'superadmin' as const };
  beforeEach(async () => {
    await db.doc('users/sa').set({ role: 'superadmin' });
    await db.doc('users/cust').set({ role: 'pelanggan' });
    await db.doc('bisnis/owned').set({ owner_uid: 'seller-x', is_active: true });
    await db.doc('bisnis/old').set({ owner_uid: null, is_active: true });
    await db.doc('produk/p1').set({ business_id: 'owned', is_active: true });
    await db.doc('jasa/j1').set({ business_id: 'owned', is_active: true });
    await db.doc('produk/p-old').set({ business_id: 'old', is_active: true });
    await db.doc('produk/p-gone').set({ business_id: 'owned', is_active: true, deletedAt: 1 });
  });
  const audits = async () => (await db.collection('audit_logs').get()).docs.map(d => d.data());

  it('locks an owned shop item with the reason and an audit entry', async () => {
    await deactivateCatalogItem(SUPER, 'owned', { kind: 'produk', itemId: 'p1', reason: '  Foto tidak sesuai  ' });
    const item = (await db.doc('produk/p1').get()).data()!;
    expect(item.is_active).toBe(false);
    expect(Object.keys(item.admin_lock).sort()).toEqual(['at', 'reason']);
    expect(item.admin_lock.reason).toBe('Foto tidak sesuai');
    expect(typeof item.admin_lock.at).toBe('number');
    const [log] = await audits();
    expect(log).toMatchObject({
      action: 'admin.produk.deactivate', actor_uid: 'sa', business_id: 'owned', owner_uid: 'seller-x',
      target: 'produk/p1', reason: 'Foto tidak sesuai', changed_fields: ['is_active', 'admin_lock'],
      before: { is_active: true, admin_lock: null }, after: { is_active: false },
    });
  });

  it('locks an owned shop item that the seller already switched off', async () => {
    await db.doc('produk/p1').update({ is_active: false });
    await deactivateCatalogItem(SUPER, 'owned', { kind: 'produk', itemId: 'p1', reason: 'Foto tidak sesuai' });
    expect((await db.doc('produk/p1').get()).get('admin_lock.reason')).toBe('Foto tidak sesuai');
    expect((await audits())[0]).toMatchObject({ before: { is_active: false, admin_lock: null } });
  });

  it('rejects an unowned shop item that is already inactive', async () => {
    await db.doc('produk/p-old').update({ is_active: false });
    await expect(deactivateCatalogItem(SUPER, 'old', { kind: 'produk', itemId: 'p-old', reason: 'Toko tutup' })).rejects.toMatchObject({ status: 409 });
  });

  it('deactivates an unowned shop item without a lock', async () => {
    await deactivateCatalogItem(SUPER, 'old', { kind: 'produk', itemId: 'p-old', reason: 'Toko tutup' });
    const item = (await db.doc('produk/p-old').get()).data()!;
    expect(item.is_active).toBe(false);
    expect(item.admin_lock).toBeUndefined();
    expect((await audits())[0]).toMatchObject({ owner_uid: null, changed_fields: ['is_active'] });
  });

  it('rejects bad input, wrong shop, deleted items, repeats and non-superadmins', async () => {
    const ok = 'Alasan cukup';
    await expect(deactivateCatalogItem(SUPER, 'owned', { kind: 'produk', itemId: 'p1', reason: 'abc' })).rejects.toMatchObject({ status: 400 });
    await expect(deactivateCatalogItem(SUPER, 'owned', { kind: 'produk', itemId: 'p1', reason: 'x'.repeat(501) })).rejects.toMatchObject({ status: 400 });
    await expect(deactivateCatalogItem(SUPER, 'owned', { kind: 'bisnis', itemId: 'p1', reason: ok })).rejects.toMatchObject({ status: 400 });
    await expect(deactivateCatalogItem(SUPER, 'old', { kind: 'produk', itemId: 'p1', reason: ok })).rejects.toMatchObject({ status: 404 });
    await expect(deactivateCatalogItem(SUPER, 'owned', { kind: 'produk', itemId: 'p-gone', reason: ok })).rejects.toMatchObject({ status: 404 });
    await expect(deactivateCatalogItem(SUPER, 'owned', { kind: 'produk', itemId: 'missing', reason: ok })).rejects.toMatchObject({ status: 404 });
    await expect(deactivateCatalogItem({ uid: 'cust', email: null, role: 'superadmin' }, 'owned', { kind: 'produk', itemId: 'p1', reason: ok })).rejects.toMatchObject({ status: 403 });
    await deactivateCatalogItem(SUPER, 'owned', { kind: 'jasa', itemId: 'j1', reason: ok });
    await expect(deactivateCatalogItem(SUPER, 'owned', { kind: 'jasa', itemId: 'j1', reason: ok })).rejects.toMatchObject({ status: 409 });
    expect(await audits()).toHaveLength(1);
  });

  it('unlock clears only the lock and keeps the item inactive', async () => {
    await expect(unlockCatalogItem(SUPER, 'owned', { kind: 'jasa', itemId: 'j1' })).rejects.toMatchObject({ status: 409 });
    await deactivateCatalogItem(SUPER, 'owned', { kind: 'jasa', itemId: 'j1', reason: 'Deskripsi menyesatkan' });
    await unlockCatalogItem(SUPER, 'owned', { kind: 'jasa', itemId: 'j1' });
    expect((await db.doc('jasa/j1').get()).data()).toMatchObject({ is_active: false, admin_lock: null });
    const unlock = (await audits()).find(a => a.action === 'admin.jasa.unlock');
    expect(unlock).toMatchObject({ reason: null, changed_fields: ['admin_lock'], after: { admin_lock: null } });
    expect(unlock!.before.admin_lock.reason).toBe('Deskripsi menyesatkan');
  });

  describe('POST /api/admin/umkm/{id}/{action}', () => {
    const signUp = async (email: string, role: string) => {
      const result = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Emulator-only-password', returnSecureToken: true }),
      });
      const { idToken, localId } = await result.json();
      await db.doc('users/' + localId).set({ role });
      return { Authorization: `Bearer ${idToken}` };
    };
    const call = (action: string, headers: Record<string, string>, body: unknown) =>
      POST_ACTION(
        new Request(`http://localhost/api/admin/umkm/owned/${action}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }),
        { params: Promise.resolve({ id: 'owned', action }) },
      );

    it('guards the session, unknown actions and bad bodies', async () => {
      expect((await call('deactivate', {}, {})).status).toBe(401);
      const customer = await signUp('lock-customer@example.invalid', 'pelanggan');
      expect((await call('deactivate', customer, { kind: 'produk', itemId: 'p1', reason: 'Alasan cukup' })).status).toBe(403);
      const admin = await signUp('lock-admin@example.invalid', 'superadmin');
      expect((await call('toString', admin, {})).status).toBe(404);
      expect((await call('delete', admin, {})).status).toBe(404);
      expect((await call('deactivate', admin, 'not json')).status).toBe(400);
      expect((await call('deactivate', admin, { kind: 'produk', itemId: 'p1', reason: 'x'.repeat(9000) })).status).toBe(413);
      expect((await db.doc('produk/p1').get()).get('is_active')).toBe(true);
    });

    it('deactivates then unlocks with no-store responses', async () => {
      const admin = await signUp('lock-admin2@example.invalid', 'superadmin');
      const off = await call('deactivate', admin, { kind: 'produk', itemId: 'p1', reason: 'Harga tidak wajar' });
      expect(off.status).toBe(200);
      expect(off.headers.get('Cache-Control')).toBe('no-store');
      expect(refreshCatalog).toHaveBeenCalledTimes(1);
      expect((await db.doc('produk/p1').get()).get('admin_lock.reason')).toBe('Harga tidak wajar');
      expect((await call('deactivate', admin, { kind: 'produk', itemId: 'p1', reason: 'Harga tidak wajar' })).status).toBe(409);
      expect((await call('unlock', admin, { kind: 'produk', itemId: 'p1' })).status).toBe(200);
      expect((await db.doc('produk/p1').get()).get('admin_lock')).toBeNull();
    });
  });
});

describe('shopDetail', () => {
  const now = () => Date.now();
  const seed = async () => {
    const owner = await getAuth(app).createUser({ email: `detail-owner-${crypto.randomUUID()}@example.invalid` });
    await db.doc('bisnis/s').set({
      business_name: 'Toko S', area_name: 'Banjarsari', owner_uid: owner.uid, is_active: true,
      payment_cash: true, payment_qris: true, qris_image_url: 'data:image/png;base64,SECRET',
      fulfillment_pickup: true, fulfillment_delivery: true, delivery_fee: 5000,
    });
    await db.doc('produk/p1').set({
      business_id: 's', product_name: 'Kopi', product_price: 15000, is_active: true, clickCount: 7,
      stock_available: 4, stock_reserved: 1, min_stock: 2, cost_price: 9000, thumbnail_url: 't.webp', category_id: 'c',
    });
    await db.doc('produk/p1/internal/finance').set({ cost_price: 9000 });
    await db.doc('produk/p2').set({
      business_id: 's', product_name: 'Teh', product_price: 8000, is_active: false, stock_available: 0,
      admin_lock: { reason: 'Foto tidak sesuai', at: 5 },
    });
    await db.doc('produk/p-gone').set({ business_id: 's', product_name: 'Lama', is_active: true, deletedAt: 1 });
    await db.doc('produk/p-other').set({ business_id: 'other', product_name: 'Lain', is_active: true });
    await db.doc('jasa/j1').set({ business_id: 's', service_name: 'Servis', price_type: 'RANGE', minimum_price: 10000, maximum_price: 20000, is_active: true, clickCount: 2 });
    const items = (qty: number, productId = 'p1') => [{ productId, name: 'x', price: 15000, quantity: qty }];
    await db.collection('orders').add(order(now(), { businessId: 's', items: items(2) }));
    await db.collection('orders').add(order(now(), { businessId: 's', items: [...items(1), ...items(3, 'p2')] }));
    await db.collection('orders').add(order(now(), { businessId: 's', fulfillmentStatus: 'diproses', items: items(5) }));
    await db.collection('orders').add(order(now(), { businessId: 's', fulfillmentStatus: 'dibatalkan', items: items(9) }));
    await db.collection('orders').add(order(now(), { businessId: 'other', items: items(4) }));
    await db.collection('orders').add(order(jakartaDayWindow(30, now()).start - 1, { businessId: 's', items: items(6) }));
    return owner;
  };

  it('returns summary, stats and sold30 from completed orders of this shop only', async () => {
    const owner = await seed();
    const result = await shopDetail('s');
    expect(result.shop).toMatchObject({
      id: 's', name: 'Toko S', area: 'Banjarsari', isActive: true,
      owner: { uid: owner.uid, email: owner.email },
      payment: { cash: true, qris: true, qrisImage: true },
      fulfillment: { pickup: true, delivery: true, deliveryFee: 5000 },
      readiness: { ready: true, missing: [] },
    });
    expect(result.stats).toMatchObject({ orders30: 4, gmv30: 30000, cancelled30: 1 });
    expect(result.stats.end - result.stats.start).toBe(30 * DAY);
    const byId = Object.fromEntries(result.products.map((p) => [p.id, p]));
    expect(Object.keys(byId).sort()).toEqual(['p1', 'p2']);
    expect(byId.p1).toEqual({ id: 'p1', name: 'Kopi', thumbnail: 't.webp', categoryId: 'c', price: 15000, isActive: true, clickCount: 7, sold30: 3, adminLock: null });
    expect(byId.p2).toMatchObject({ sold30: 3, isActive: false, adminLock: { reason: 'Foto tidak sesuai', at: 5 } });
    expect(result.services).toEqual([{ id: 'j1', name: 'Servis', thumbnail: '', categoryId: '', priceType: 'RANGE', minimumPrice: 10000, maximumPrice: 20000, isActive: true, clickCount: 2, adminLock: null }]);
  });

  it('never sends stock, cost or the QRIS image', async () => {
    await seed();
    const result = await shopDetail('s');
    for (const item of [...result.products, ...result.services]) {
      for (const key of ['stock_available', 'stock_reserved', 'min_stock', 'cost_price', 'stockAvailable']) expect(item).not.toHaveProperty(key);
    }
    const text = JSON.stringify(result);
    for (const forbidden of ['stock_', 'cost_price', 'min_stock', 'SECRET']) expect(text).not.toContain(forbidden);
  });

  it('reports a shop without owner and 404 for missing, deleted or bad ids', async () => {
    await db.doc('bisnis/lama').set({ business_name: 'Lama', owner_uid: null, is_active: true });
    await db.doc('bisnis/hapus').set({ business_name: 'Hapus', is_active: false, deletedAt: 1 });
    const result = await shopDetail('lama');
    expect(result.shop.owner).toBeNull();
    expect(result.shop.readiness.missing).toContain('pemilik');
    await expect(shopDetail('missing')).rejects.toMatchObject({ status: 404 });
    await expect(shopDetail('hapus')).rejects.toMatchObject({ status: 404 });
    await expect(shopDetail('a/b')).rejects.toMatchObject({ status: 400 });
  });

  it('GET /api/admin/umkm/{id} guards the session and sends no-store', async () => {
    await seed();
    const signUp = async (email: string, role: string) => {
      const res = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Emulator-only-password', returnSecureToken: true }),
      });
      const { idToken, localId } = await res.json();
      await db.doc('users/' + localId).set({ role });
      return { Authorization: `Bearer ${idToken}` };
    };
    const get = (headers: Record<string, string>, id = 's') =>
      GET_DETAIL(new Request(`http://localhost/api/admin/umkm/${id}`, { headers }), { params: Promise.resolve({ id }) });
    expect((await get({})).status).toBe(401);
    expect((await get(await signUp(`detail-seller-${crypto.randomUUID()}@example.invalid`, 'seller'))).status).toBe(403);
    const admin = await signUp(`detail-admin-${crypto.randomUUID()}@example.invalid`, 'superadmin');
    const ok = await get(admin);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Cache-Control')).toBe('no-store');
    expect((await ok.json()).products).toHaveLength(2);
    expect((await get(admin, 'missing')).status).toBe(404);
  });
});

afterAll(() => deleteApp(app));
