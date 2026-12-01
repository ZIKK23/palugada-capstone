import 'server-only';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import type { Session } from './session';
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
