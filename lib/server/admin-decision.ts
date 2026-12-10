import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import {
  aggregateDecisionCommerce, aggregateDecisionTraffic, decisionWindow, demoId, standardDecisionDates, DECLINE_PERCENT,
  type DecisionActivity, type DecisionAlert, type DecisionCatalog, type DecisionDashboard, type DecisionEvent,
  type DecisionFilters, type DecisionItem, type DecisionOrder, type DecisionPart, type DecisionShop, type DecisionWindow,
} from '@/lib/marketplace/admin-decision';
import { checkoutReadiness } from '@/lib/marketplace/admin-metrics';
import { jakartaDayWindow } from '@/lib/marketplace/dates';
import { adminDb } from './admin';
import { MarketplaceError } from './marketplace';

const CATALOG_LIMIT = 2_000;
const ORDER_LIMIT = 8_000;
const EVENT_LIMIT = 6_000;
const BACKLOG_LIMIT = 500;
const CACHE_MS = 5 * 60_000;
const text = (value: unknown, limit = 120) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const ms = (value: unknown) => value instanceof Timestamp ? value.toMillis() : typeof value === 'number' ? value : NaN;

type Entry<T> = { promise: Promise<T>; deadline: number; at: number };
const catalogCache = new Map<string, Entry<Awaited<ReturnType<typeof readCatalog>>>>();
const orderCache = new Map<string, Entry<DecisionOrder[]>>();
const trafficCache = new Map<string, Entry<DecisionEvent[]>>();
const operationsCache = new Map<string, Entry<Awaited<ReturnType<typeof readOperations>>>>();

function cached<T>(cache: Map<string, Entry<T>>, key: string, at: number, load: () => Promise<T>) {
  const existing = cache.get(key);
  if (existing && existing.deadline > at) return existing;
  cache.delete(key);
  while (cache.size >= 4) cache.delete(cache.keys().next().value!);
  const entry = { promise: load(), at, deadline: at + CACHE_MS };
  cache.set(key, entry);
  entry.promise.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
  return entry;
}

async function readCatalog() {
  const db = adminDb();
  const [shops, products, services, categories] = await Promise.all([
    db.collection('bisnis').select('business_name', 'area_name', 'deletedAt', 'demo',
      'is_active', 'owner_uid', 'payment_cash', 'payment_qris', 'qris_image_url',
      'fulfillment_pickup', 'fulfillment_delivery', 'delivery_fee').limit(CATALOG_LIMIT + 1).get(),
    db.collection('produk').select('product_name', 'category_id', 'business_id', 'is_active', 'deletedAt',
      'stock_available', 'min_stock', 'demo').limit(CATALOG_LIMIT + 1).get(),
    db.collection('jasa').select('service_name', 'category_id', 'business_id', 'is_active', 'deletedAt', 'demo')
      .limit(CATALOG_LIMIT + 1).get(),
    db.collection('kategori').select('category_name', 'demo').limit(CATALOG_LIMIT + 1).get(),
  ]);
  if ([shops, products, services, categories].some(snap => snap.size > CATALOG_LIMIT)) {
    throw new MarketplaceError('Katalog melewati batas baca dasbor. Gunakan daftar UMKM untuk penelusuran.', 503);
  }
  const stock = new Set<string>();
  const demoShops = new Set(shops.docs.filter(shop => shop.get('demo') === true || demoId(shop.id)).map(shop => shop.id));
  const demoItems = new Set<string>();
  const items = new Map<string, DecisionItem>();
  for (const [kind, snapshot] of [['produk', products], ['jasa', services]] as const) {
    for (const doc of snapshot.docs) {
      const shopId = text(doc.get('business_id'));
      if (doc.get('demo') === true || demoId(doc.id) || demoShops.has(shopId)) {
        demoItems.add(doc.id);
        continue;
      }
      const active = doc.get('is_active') === true && !doc.get('deletedAt');
      const available = doc.get('stock_available');
      const min = doc.get('min_stock');
      if (kind === 'produk' && active && Number.isSafeInteger(available) && available > 0) stock.add(shopId);
      items.set(doc.id, {
        id: doc.id, name: text(doc.get(kind === 'produk' ? 'product_name' : 'service_name')) || 'Item tanpa nama',
        shopId, category: text(doc.get('category_id')), kind, active,
        low: kind === 'produk' && active && Number.isSafeInteger(available) && available >= 0
          && Number.isSafeInteger(min) && min >= 0 && available <= min,
      });
    }
  }
  const shopRows = new Map<string, DecisionShop>();
  for (const doc of shops.docs) {
    if (demoShops.has(doc.id)) continue;
    const raw = doc.data();
    const active = raw.is_active === true && !raw.deletedAt;
    shopRows.set(doc.id, { id: doc.id, name: text(raw.business_name) || 'UMKM tanpa nama',
      area: text(raw.area_name), active, ready: active && checkoutReadiness(raw, stock.has(doc.id)).ready });
  }
  const categoryRows = new Map(categories.docs.filter(doc => doc.get('demo') !== true && !demoId(doc.id))
    .map(doc => [doc.id, text(doc.get('category_name')) || 'Kategori tanpa nama']));
  const catalog: DecisionCatalog = { shops: shopRows, items, categories: categoryRows };
  return { catalog, demoShops, demoItems };
}

async function readOrders(range: DecisionWindow): Promise<DecisionOrder[]> {
  const result = await adminDb().collection('orders')
    .where('createdAt', '>=', range.start).where('createdAt', '<', range.end)
    .select('businessId', 'businessName', 'subtotal', 'discount', 'paymentStatus', 'fulfillmentStatus', 'createdAt', 'items', 'demo')
    .limit(ORDER_LIMIT + 1).get();
  if (result.size > ORDER_LIMIT) throw new MarketplaceError('Pesanan melewati batas baca. Pilih rentang lebih pendek.', 503);
  return result.docs.map(doc => {
    const raw = doc.data();
    return { id: doc.id, businessId: text(raw.businessId), businessName: text(raw.businessName), createdAt: ms(raw.createdAt),
      items: raw.items, subtotal: raw.subtotal, discount: raw.discount, paymentStatus: raw.paymentStatus,
      fulfillmentStatus: raw.fulfillmentStatus, demo: raw.demo === true };
  });
}

async function readTraffic(range: DecisionWindow, coverage: number): Promise<DecisionEvent[]> {
  const result = await adminDb().collection('analytics_events')
    .where('createdAt', '>=', Timestamp.fromMillis(Math.max(range.start, coverage)))
    .where('createdAt', '<', Timestamp.fromMillis(range.end))
    .select('createdAt', 'session_id', 'event_type', 'business_id', 'product_id', 'service_id', 'demo')
    .limit(EVENT_LIMIT + 1).get();
  if (result.size > EVENT_LIMIT) throw new MarketplaceError('Aktivitas melewati batas baca. Pilih rentang lebih pendek.', 503);
  return result.docs.map(doc => {
    const raw = doc.data();
    return { at: ms(raw.createdAt), session: text(raw.session_id), kind: text(raw.event_type, 30),
      shop: text(raw.business_id), product: text(raw.product_id), service: text(raw.service_id), demo: raw.demo === true };
  });
}

async function readOperations(now: number) {
  const db = adminDb();
  const recent = jakartaDayWindow(3, now).start;
  const [applications, decisions, reviews, orders] = await Promise.all([
    db.collection('seller_applications').where('status', '==', 'menunggu')
      .select('status', 'business_name', 'submittedAt', 'area_name', 'demo').limit(BACKLOG_LIMIT + 1).get(),
    db.collection('seller_applications').orderBy('decidedAt', 'desc')
      .select('status', 'business_name', 'decidedAt', 'demo').limit(12).get(),
    db.collection('ulasan').where('createdAt', '>=', Timestamp.fromMillis(recent))
      .orderBy('createdAt', 'desc').select('rating', 'createdAt', 'item_id', 'demo').limit(151).get(),
    db.collection('orders').orderBy('createdAt', 'desc')
      .select('businessId', 'businessName', 'createdAt', 'fulfillmentStatus', 'demo').limit(18).get(),
  ]);
  if (applications.size > BACKLOG_LIMIT) throw new MarketplaceError('Antrean melewati batas baca dasbor. Buka daftar pengajuan.', 503);
  const normal = (snapshot: typeof applications) => snapshot.docs.filter(doc => doc.get('demo') !== true && !demoId(doc.id));
  return {
    pending: normal(applications).map(doc => ({
      name: text(doc.get('business_name')) || 'Pengajuan UMKM', at: ms(doc.get('submittedAt')), area: text(doc.get('area_name')),
    })),
    decisions: normal(decisions).map(doc => ({
      name: text(doc.get('business_name')) || 'Pengajuan UMKM', at: ms(doc.get('decidedAt')), status: text(doc.get('status')),
    })),
    reviews: normal(reviews).slice(0, 150).map(doc => ({
      rating: doc.get('rating') as unknown, at: ms(doc.get('createdAt')), item: text(doc.get('item_id')),
    })),
    orders: normal(orders).map(doc => ({
      shop: text(doc.get('businessId')), name: text(doc.get('businessName')), at: ms(doc.get('createdAt')),
      status: text(doc.get('fulfillmentStatus')),
    })),
    partial: reviews.size > 150,
  };
}

function summarizeOperations(raw: Awaited<ReturnType<typeof readOperations>>, catalog: DecisionCatalog,
  filteredArea: string, demoShops: Set<string>, demoItems: Set<string>, capturedAt: number) {
  const matching = raw.pending.filter(row => !filteredArea || row.area === filteredArea);
  const oldest = matching.filter(row => Number.isFinite(row.at) && row.at <= capturedAt).sort((a, b) => a.at - b.at)[0];
  const recentReviews = raw.reviews.filter(row => !demoItems.has(row.item) && !demoId(row.item)
    && (row.rating === 1 || row.rating === 2) && row.at <= capturedAt);
  const activity: DecisionActivity[] = [
    ...raw.pending.map(row => ({ label: 'Pengajuan seller', entity: row.name, at: row.at, status: 'Menunggu', href: '/admin/pengajuan' })),
    ...raw.decisions.filter(row => row.status === 'disetujui' || row.status === 'ditolak')
      .map(row => ({ label: 'Keputusan pengajuan', entity: row.name, at: row.at,
        status: row.status === 'disetujui' ? 'Disetujui' : 'Ditolak', href: '/admin/pengajuan' })),
    ...recentReviews.map(row => ({ label: 'Ulasan baru', entity: catalog.items.get(row.item)?.name || 'Item katalog',
      at: row.at, status: String(row.rating) + ' bintang', href: '/admin/ulasan' })),
    ...raw.orders.filter(row => !demoShops.has(row.shop) && !demoId(row.shop) && !!row.shop)
      .map(row => ({ label: 'Pesanan masuk', entity: catalog.shops.get(row.shop)?.name || row.name || 'UMKM',
        at: row.at, status: row.status.replaceAll('_', ' ') || 'Tercatat', href: '/admin/umkm/' + encodeURIComponent(row.shop) })),
  ].filter(row => Number.isFinite(row.at) && row.at <= capturedAt).sort((a, b) => b.at - a.at).slice(0, 8);
  return { pending: matching.length, oldest: oldest?.at ?? null, oldestName: oldest?.name ?? null,
    lowReviews: recentReviews.length, activity, partial: raw.partial, capturedAt };
}

function part<T, R>(result: PromiseSettledResult<T>, transform: (value: T) => R, fallback: string): DecisionPart<R> {
  if (result.status === 'fulfilled') return { data: transform(result.value) };
  return { error: result.reason instanceof MarketplaceError ? result.reason.message : fallback };
}

export async function decisionDashboard(params: URLSearchParams, now = Date.now()): Promise<DecisionDashboard> {
  const defaults = standardDecisionDates(30, now);
  const filters: DecisionFilters = { from: params.get('from') ?? defaults.from, to: params.get('to') ?? defaults.to,
    area: text(params.get('area'), 80), category: text(params.get('category')) };
  const range = decisionWindow(filters.from, filters.to, now);
  if (!range) throw new MarketplaceError('Gunakan rentang selesai maksimal 90 hari WIB, hingga kemarin.');
  const catalogEntry = cached(catalogCache, 'catalog', now, readCatalog);
  const { catalog, demoShops, demoItems } = await catalogEntry.promise;
  const areaNames = Array.from(new Set([...catalog.shops.values()].map(shop => shop.area).filter(Boolean))).sort();
  if ((filters.area && !areaNames.includes(filters.area)) || (filters.category && !catalog.categories.has(filters.category))) {
    throw new MarketplaceError('Area atau kategori tidak tersedia.');
  }
  const coverage = jakartaDayWindow(90, now).start;
  const settings = Number(process.env.PALUGADA_ADMIN_DECLINE_PERCENT);
  const decline = settings > 0 && settings < 100 ? settings : DECLINE_PERCENT;
  const orderEntry = cached(orderCache, String(range.start) + '/' + range.end, now, () => readOrders(range));
  const trafficEntry = range.end <= coverage ? null : cached(trafficCache,
    String(range.start) + '/' + range.end + '/' + coverage, now, () => readTraffic(range, coverage));
  const opsEntry = cached(operationsCache, String(jakartaDayWindow(1, now).start), now, () => readOperations(now));
  const [orders, events, ops] = await Promise.allSettled([
    orderEntry.promise, trafficEntry?.promise ?? Promise.resolve([] as DecisionEvent[]), opsEntry.promise,
  ]);
  const areas = areaNames;
  const categories = [...catalog.categories].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const allowed = (shop: DecisionShop) => !filters.area || shop.area === filters.area;
  const filteredItems = [...catalog.items.values()].filter(item => item.active && (!filters.category || filters.category === item.category)
    && !!catalog.shops.get(item.shopId)?.active && allowed(catalog.shops.get(item.shopId)!));
  const matchingShopIds = new Set(filteredItems.map(item => item.shopId));
  const shops = [...catalog.shops.values()].filter(shop => shop.active && allowed(shop) && (!filters.category || matchingShopIds.has(shop.id)));
  const summary = { active: shops.length, ready: shops.filter(shop => shop.ready).length, low: filteredItems.filter(item => item.low).length };
  const search = [
    ...shops.map(shop => ({ id: shop.id, name: shop.name, context: shop.area || 'UMKM', href: '/admin/umkm/' + encodeURIComponent(shop.id) })),
    ...filteredItems.map(item => ({ id: item.id, name: item.name, context: catalog.shops.get(item.shopId)?.name || 'Katalog',
      href: (item.kind === 'produk' ? '/produk/' : '/layanan/') + encodeURIComponent(item.id) })),
  ];

  const commerce = part(orders, rows => aggregateDecisionCommerce(rows.map(row => demoShops.has(row.businessId)
    || (Array.isArray(row.items) && row.items.some(item => item && demoItems.has(item.productId)))
    ? { ...row, demo: true } : row), catalog, filters, range, decline), 'Transaksi belum dapat dimuat.');
  const traffic = range.end <= coverage
    ? { error: 'Periode kunjungan melampaui cakupan retensi 90 hari. Pilih rentang yang lebih baru.' }
    : part(events, rows => aggregateDecisionTraffic(rows.filter(row => !demoShops.has(row.shop)
      && !demoItems.has(row.product) && !demoItems.has(row.service)), catalog, filters, range, coverage),
    'Aktivitas katalog belum dapat dimuat.');
  const operations = part(ops, raw => summarizeOperations(raw, catalog, filters.area, demoShops, demoItems, opsEntry.at),
    'Aktivitas operasional belum dapat dimuat.');
  const alerts: DecisionAlert[] = [];
  if (operations.data?.pending) alerts.push({ label: String(operations.data.pending) + ' pengajuan menunggu',
    detail: (operations.data.oldestName ? 'Tertua ' + operations.data.oldestName + '. ' : '') + 'Lengkapi verifikasi usaha.', href: '/admin/pengajuan', tone: 'urgent' });
  if (summary.active > summary.ready) alerts.push({ label: String(summary.active - summary.ready) + ' UMKM belum siap checkout',
    detail: 'Tinjau pemilik, pembayaran, cara penerimaan, dan produk berstok.', href: '/admin/umkm', tone: 'review' });
  if (summary.low) alerts.push({ label: String(summary.low) + ' produk di batas stok minimum',
    detail: 'Hubungi penjual untuk memeriksa stok berdasarkan batas yang mereka tetapkan.', href: '#prakiraan', tone: 'review' });
  if (commerce.data?.decliningCount) {
    const first = commerce.data.declining[0];
    alerts.push({ label: String(commerce.data.decliningCount) + ' UMKM mengalami penurunan',
      detail: first.name + ' turun ' + Math.abs(first.change).toFixed(1).replace('.', ',') + '%; ambang ' + decline + '% · tinjau bersama pemilik.',
      href: first.href, tone: 'review' });
  }
  if (operations.data?.lowReviews) alerts.push({ label: String(operations.data.lowReviews) + ' ulasan bintang 1–2',
    detail: (operations.data.partial ? 'Dari sampel terbaru tiga hari WIB. ' : 'Dalam tiga hari WIB. ') + 'Baca keluhan sebelum menentukan tindak lanjut.',
    href: '/admin/ulasan', tone: 'review' });
  if (commerce.data?.categoryGrowth) {
    const lead = commerce.data.categoryGrowth;
    alerts.push({ label: 'Pertumbuhan kategori ' + lead.name,
      detail: 'GMV naik ' + lead.change!.toFixed(1).replace('.', ',') + '%; periksa kesiapan stok untuk periode berikutnya.',
      href: '#kategori', tone: 'growth' });
  }
  const days = range.days;
  return {
    filters, previous: standardDecisionDates(days, range.split), generatedAt: now,
    capturedAt: Math.min(catalogEntry.at, orderEntry.at, trafficEntry?.at ?? now, opsEntry.at),
    areas, categories, search, catalog: summary, commerce, traffic, operations, alerts,
  };
}
