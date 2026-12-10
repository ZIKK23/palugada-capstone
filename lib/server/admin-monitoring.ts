import 'server-only';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import type { Session } from './session';
import { jakartaDate, jakartaDayWindow } from '@/lib/marketplace/dates';
import { catalogState } from '@/lib/firestore/catalog-cache';
import { addToTrend, checkoutReadiness, emptyTrend, isCancelled, orderGmv, shopCheckoutOptions, type ReadinessGap } from '@/lib/marketplace/admin-metrics';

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
  let completed = 0;
  let pendingProof = 0;
  let pendingRefund = 0;
  let paidOrders = 0;
  for (const doc of orders.docs) {
    const data = doc.data();
    addToTrend(trend, data);
    if (data.fulfillmentStatus === 'selesai') completed++;
    if (data.paymentStatus === 'bukti_dikirim' && !isCancelled(data)) pendingProof++;
    if (data.paymentStatus === 'refund_pending') pendingRefund++;
    if (data.paymentStatus === 'lunas' && !isCancelled(data)) paidOrders++;
  }
  const series = [...trend.values()];
  return {
    days, start, end,
    orders: orders.size,
    gmv: series.reduce((sum, day) => sum + day.gmv, 0),
    cancelled: series.reduce((sum, day) => sum + day.cancelled, 0),
    activeSellers: activeSellers.data().count,
    completed, pendingProof, pendingRefund, paidOrders,
    trend: series,
  };
}

const metricsCache = new Map<number, {
  date: string;
  until: number;
  promise: ReturnType<typeof platformMetrics>;
}>();

export function cachedPlatformMetrics(days: number): ReturnType<typeof platformMetrics> {
  if (![7, 30, 90].includes(days)) return platformMetrics(days);
  const now = Date.now();
  const date = jakartaDate(now);
  const cached = metricsCache.get(days);
  if (cached && cached.date === date && now < cached.until) return cached.promise;
  const entry = { date, until: now + 2 * 60_000, promise: platformMetrics(days) };
  metricsCache.set(days, entry);
  entry.promise.catch(() => { if (metricsCache.get(days) === entry) metricsCache.delete(days); });
  return entry.promise;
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

// Agregat membaca semua produk, jasa, toko aktif, dan pesanan 30 hari, jadi hasilnya
// dipakai ulang selama AGGREGATE_MS per instance server. Perubahan katalog lewat endpoint
// (refreshCatalog) mengganti penanda versi dan langsung membuang cache; pesanan baru
// baru terlihat setelah batas waktu habis.
const AGGREGATE_MS = 5 * 60_000;
type Aggregates = Awaited<ReturnType<typeof shopAggregates>>;
let aggregateCache: { stamp: string; until: number; value: Promise<Aggregates> } | undefined;

export async function cachedShopAggregates(): Promise<Aggregates> {
  const stamp = await Promise.resolve(catalogState.version?.()).catch(() => undefined) ?? '';
  const now = Date.now();
  if (aggregateCache && aggregateCache.stamp === stamp && now < aggregateCache.until) return aggregateCache.value;
  const entry = { stamp, until: now + AGGREGATE_MS, value: shopAggregates() };
  aggregateCache = entry;
  // Gagal tidak disimpan: permintaan berikutnya mencoba lagi.
  entry.value.catch(() => { if (aggregateCache === entry) aggregateCache = undefined; });
  return entry.value;
}

// ============================================================
// Penonaktifan produk/jasa oleh superadmin (Fase 4).
// Toko berpemilik: item dikunci (admin_lock) sehingga seller tidak bisa
// mengaktifkannya lagi sampai superadmin membuka kunci. Toko tanpa pemilik:
// hanya is_active yang diubah. Semua langkah ditulis ke audit_logs.
// ============================================================

type CatalogKind = 'produk' | 'jasa';

// Pelaku tercatat di audit_logs.actor_uid; uid superadmin tidak disimpan di item yang bisa dibaca seller.
export interface AdminLock { reason: string; at: number }

function catalogTarget(businessId: unknown, input: Record<string, unknown>) {
  const kind = input.kind;
  if (kind !== 'produk' && kind !== 'jasa') throw new MarketplaceError('Jenis item harus produk atau jasa.');
  return { shopId: docId(businessId), kind: kind as CatalogKind, itemId: docId(input.itemId) };
}

async function loadCatalogTarget(tx: FirebaseFirestore.Transaction, session: Session, shopId: string, kind: CatalogKind, itemId: string) {
  const db = adminDb();
  const itemRef = db.doc(`${kind}/${itemId}`);
  const [user, item, shop] = await tx.getAll(db.doc(`users/${session.uid}`), itemRef, db.doc(`bisnis/${shopId}`));
  if (user.get('role') !== 'superadmin') throw new MarketplaceError('Akses ditolak.', 403);
  if (!item.exists || item.get('deletedAt') || item.get('business_id') !== shopId) {
    throw new MarketplaceError('Produk atau jasa tidak ditemukan di toko ini.', 404);
  }
  const owner = shop.get('owner_uid');
  return { itemRef, item, ownerUid: typeof owner === 'string' && owner ? owner : null };
}

export async function deactivateCatalogItem(session: Session, businessId: unknown, input: Record<string, unknown>) {
  const { shopId, kind, itemId } = catalogTarget(businessId, input);
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < 5 || reason.length > 500) throw new MarketplaceError('Alasan harus terdiri dari 5–500 karakter.');
  const db = adminDb();
  await db.runTransaction(async tx => {
    const { itemRef, item, ownerUid } = await loadCatalogTarget(tx, session, shopId, kind, itemId);
    // Toko berpemilik: item yang sudah nonaktif tetap bisa dikunci agar seller tidak bisa
    // menghindari kunci dengan menonaktifkan item lebih dulu.
    const wasActive = item.get('is_active') === true;
    if (ownerUid ? item.get('admin_lock') : !wasActive) {
      throw new MarketplaceError(ownerUid ? 'Item sudah dikunci superadmin.' : 'Item sudah nonaktif.', 409);
    }
    const now = Date.now();
    const lock: AdminLock | null = ownerUid ? { reason, at: now } : null;
    tx.update(itemRef, { is_active: false, ...(lock ? { admin_lock: lock } : {}), updatedAt: FieldValue.serverTimestamp() });
    tx.create(db.collection('audit_logs').doc(), {
      action: `admin.${kind}.deactivate`, actor_uid: session.uid, business_id: shopId, owner_uid: ownerUid,
      target: itemRef.path, reason,
      changed_fields: lock ? ['is_active', 'admin_lock'] : ['is_active'],
      before: { is_active: wasActive, ...(lock ? { admin_lock: item.get('admin_lock') ?? null } : {}) },
      after: { is_active: false, ...(lock ? { admin_lock: lock } : {}) },
      createdAt: now,
    });
  });
}

export async function unlockCatalogItem(session: Session, businessId: unknown, input: Record<string, unknown>) {
  const { shopId, kind, itemId } = catalogTarget(businessId, input);
  const db = adminDb();
  await db.runTransaction(async tx => {
    const { itemRef, item, ownerUid } = await loadCatalogTarget(tx, session, shopId, kind, itemId);
    const lock = item.get('admin_lock') ?? null;
    if (!lock) throw new MarketplaceError('Item tidak sedang dikunci.', 409);
    const now = Date.now();
    tx.update(itemRef, { admin_lock: null, updatedAt: FieldValue.serverTimestamp() });
    tx.create(db.collection('audit_logs').doc(), {
      action: `admin.${kind}.unlock`, actor_uid: session.uid, business_id: shopId, owner_uid: ownerUid,
      target: itemRef.path, reason: null,
      changed_fields: ['admin_lock'], before: { admin_lock: lock }, after: { admin_lock: null },
      createdAt: now,
    });
  });
}

// ============================================================
// Detail satu toko untuk superadmin (Fase 5).
// Field produk/jasa disalin satu per satu: stok, harga modal, dan subkoleksi
// internal tidak pernah dibaca atau dikirim.
// ============================================================

const MAX_SHOP_ORDERS = 2_000;

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : 0);
const price = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

function lockOf(value: unknown): { reason: string; at: number | null } | null {
  if (!value || typeof value !== 'object') return null;
  const lock = value as Record<string, unknown>;
  return { reason: text(lock.reason), at: typeof lock.at === 'number' ? lock.at : null };
}

export async function shopDetail(businessId: unknown) {
  const id = docId(businessId);
  const db = adminDb();
  const shopDoc = await db.doc(`bisnis/${id}`).get();
  if (!shopDoc.exists || shopDoc.get('deletedAt')) throw new MarketplaceError('Toko tidak ditemukan.', 404);
  const shop = shopDoc.data()!;
  const { start, end } = jakartaDayWindow(30, Date.now());
  const [orders, products, services] = await Promise.all([
    db.collection('orders').where('businessId', '==', id).where('createdAt', '>=', start).where('createdAt', '<', end)
      .orderBy('createdAt', 'desc')
      .select('subtotal', 'discount', 'paymentStatus', 'fulfillmentStatus', 'items')
      .limit(MAX_SHOP_ORDERS + 1).get(),
    db.collection('produk').where('business_id', '==', id)
      .select('product_name', 'thumbnail_url', 'category_id', 'product_price', 'is_active', 'clickCount', 'admin_lock', 'deletedAt', 'stock_available').get(),
    db.collection('jasa').where('business_id', '==', id)
      .select('service_name', 'thumbnail_url', 'category_id', 'price_type', 'minimum_price', 'maximum_price', 'is_active', 'clickCount', 'admin_lock', 'deletedAt').get(),
  ]);
  if (orders.size > MAX_SHOP_ORDERS) throw new MarketplaceError('Pesanan toko terlalu banyak untuk dimuat.');

  let gmv30 = 0;
  let cancelled30 = 0;
  const sold = new Map<string, number>();
  for (const doc of orders.docs) {
    const order = doc.data();
    gmv30 += orderGmv(order);
    if (isCancelled(order)) cancelled30++;
    if (order.fulfillmentStatus !== 'selesai' || !Array.isArray(order.items)) continue;
    for (const item of order.items) {
      if (typeof item?.productId === 'string') sold.set(item.productId, (sold.get(item.productId) ?? 0) + count(item.quantity));
    }
  }

  let stocked = false;
  const productList = products.docs.filter(d => !d.get('deletedAt')).map(d => {
    const p = d.data();
    // Stok hanya dipakai untuk kesiapan checkout, tidak dikirim.
    if (p.is_active === true && count(p.stock_available) > 0) stocked = true;
    return {
      id: d.id, name: text(p.product_name), thumbnail: text(p.thumbnail_url), categoryId: text(p.category_id),
      price: price(p.product_price), isActive: p.is_active === true, clickCount: count(p.clickCount),
      sold30: sold.get(d.id) ?? 0, adminLock: lockOf(p.admin_lock),
    };
  });
  const serviceList = services.docs.filter(d => !d.get('deletedAt')).map(d => {
    const s = d.data();
    return {
      id: d.id, name: text(s.service_name), thumbnail: text(s.thumbnail_url), categoryId: text(s.category_id),
      priceType: text(s.price_type) || 'CONTACT_PROVIDER', minimumPrice: price(s.minimum_price), maximumPrice: price(s.maximum_price),
      isActive: s.is_active === true, clickCount: count(s.clickCount), adminLock: lockOf(s.admin_lock),
    };
  });

  const ownerUid = typeof shop.owner_uid === 'string' && shop.owner_uid ? shop.owner_uid : null;
  // Email dari Auth, bukan users/{uid} yang bisa diubah pemilik akun.
  const ownerEmail = ownerUid ? await adminAuth().getUser(ownerUid).then(u => u.email ?? null, () => null) : null;
  const options = shopCheckoutOptions(shop);
  return {
    shop: {
      id, name: text(shop.business_name), area: text(shop.area_name), isActive: shop.is_active === true,
      owner: ownerUid ? { uid: ownerUid, email: ownerEmail } : null,
      payment: { cash: shop.payment_cash === true, qris: shop.payment_qris === true, qrisImage: Boolean(text(shop.qris_image_url)) },
      fulfillment: { pickup: shop.fulfillment_pickup === true, delivery: shop.fulfillment_delivery === true, deliveryFee: options.deliveryFee },
      readiness: checkoutReadiness(shop, stocked),
    },
    stats: { start, end, orders30: orders.size, gmv30, cancelled30 },
    products: productList,
    services: serviceList,
  };
}

export type ShopDetail = Awaited<ReturnType<typeof shopDetail>>;
