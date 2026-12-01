import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!host || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error('Gunakan emulator Firestore lokal.');
if (!authHost || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(authHost)) throw new Error('Gunakan emulator Auth lokal.');
const app = initializeApp({ projectId: 'demo-palugada' }, 'admin-monitoring-test');
const db = getFirestore(app);
vi.mock('@/lib/server/admin', () => ({ adminDb: () => db, adminAuth: () => getAuth(app), prepareAdmin: async () => {} }));
const { platformMetrics } = await import('@/lib/server/admin-monitoring');
const { GET } = await import('@/app/api/admin/monitoring/route');
const { jakartaDayWindow } = await import('@/lib/marketplace/dates');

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
    expect(Object.keys(result).sort()).toEqual(['activeSellers', 'cancelled', 'days', 'end', 'gmv', 'orders', 'start', 'trend']);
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

  it('serves metrics to a superadmin with no-store and rejects a bad range', async () => {
    const admin = await signUp('monitor-admin@example.invalid', 'superadmin');
    await db.collection('orders').add(order(Date.now()));
    const ok = await GET(new Request(url + '?days=7', { headers: admin }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Cache-Control')).toBe('no-store');
    expect(await ok.json()).toMatchObject({ days: 7, orders: 1, gmv: 10000 });
    const bad = await GET(new Request(url + '?days=14', { headers: admin }));
    expect(bad.status).toBe(400);
  });
});

afterAll(() => deleteApp(app));
