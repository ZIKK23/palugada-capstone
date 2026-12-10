import { isCancelled, orderGmv, validMoney } from './admin-metrics';
import { jakartaDate, jakartaDayWindow, jakartaStart } from './dates';

const DAY = 86_400_000;
const UNKNOWN = 'Kategori belum diketahui';
export const MIN_BASELINE_ORDERS = 5;
export const DECLINE_PERCENT = 20;

export interface DecisionFilters { from: string; to: string; area: string; category: string }
export interface DecisionWindow { start: number; split: number; end: number; days: number; bucketDays: number }
export interface DecisionShop { id: string; name: string; area: string; active: boolean; ready: boolean }
export interface DecisionItem { id: string; name: string; shopId: string; category: string; kind: 'produk' | 'jasa'; active: boolean; low: boolean }
export interface DecisionCatalog { shops: Map<string, DecisionShop>; items: Map<string, DecisionItem>; categories: Map<string, string> }

export interface DecisionOrder {
  id: string;
  businessId: string;
  businessName?: string;
  demo?: boolean;
  createdAt: number;
  fulfillmentStatus?: string;
  paymentStatus?: string;
  subtotal?: number;
  discount?: number;
  items?: unknown;
}

export interface DecisionEvent {
  at: number;
  kind: string;
  session: string;
  shop: string;
  product: string;
  service: string;
  demo?: boolean;
}

interface CommerceTotal {
  gmv: number;
  orders: number;
  completed: number;
  cancelled: number;
  open: number;
  paid: number;
  tradingShops: number;
}

export interface DecisionSeries {
  date: string;
  priorDate: string;
  currentGmv: number;
  previousGmv: number;
  currentOrders: number;
  previousOrders: number;
}

export interface DecisionRank {
  id: string;
  name: string;
  context: string;
  href: string;
  value: number;
  change: number | null;
  previous?: number;
}

export interface DecisionActivity { label: string; entity: string; at: number; status: string; href: string }
export interface DecisionAlert { label: string; detail: string; href: string; tone: 'urgent' | 'review' | 'growth' }

export type DecisionPart<T> = { data: T; error?: never } | { error: string; data?: never };

export interface DecisionDashboard {
  filters: DecisionFilters;
  previous: { from: string; to: string };
  generatedAt: number;
  capturedAt: number;
  areas: string[];
  categories: { id: string; name: string }[];
  search: { id: string; name: string; context: string; href: string }[];
  catalog: { active: number; ready: number; low: number };
  commerce: DecisionPart<ReturnType<typeof aggregateDecisionCommerce>>;
  traffic: DecisionPart<ReturnType<typeof aggregateDecisionTraffic>>;
  operations: DecisionPart<{
    pending: number;
    oldest: number | null;
    oldestName: string | null;
    lowReviews: number;
    activity: DecisionActivity[];
    partial: boolean;
    capturedAt: number;
  }>;
  alerts: DecisionAlert[];
}

export function standardDecisionDates(days: number, now = Date.now()) {
  const { start: today } = jakartaDayWindow(1, now);
  return { from: jakartaDate(today - days * DAY), to: jakartaDate(today - DAY) };
}

export function decisionWindow(from: string, to: string, now = Date.now()): DecisionWindow | null {
  const first = jakartaStart(from);
  const last = jakartaStart(to);
  const { start: today } = jakartaDayWindow(1, now);
  if (first === null || last === null || first > last || last >= today) return null;
  const days = (last - first) / DAY + 1;
  if (days > 90) return null;
  return { start: first - days * DAY, split: first, end: last + DAY, days, bucketDays: days > 42 ? 7 : 1 };
}

export function percentChange(current: number, previous: number): number | null {
  return previous > 0 ? (current - previous) / previous * 100 : null;
}

export const demoId = (id: string) => id.startsWith('palugada-demo-') || id.endsWith('-palugada-demo');

const total = (): CommerceTotal => ({ gmv: 0, orders: 0, completed: 0, cancelled: 0, open: 0, paid: 0, tradingShops: 0 });
const paidOrder = (order: DecisionOrder) => order.paymentStatus === 'lunas' && !isCancelled(order);
const quantityIsValid = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const commercialItem = (raw: unknown): raw is { productId: string; name?: string; price: number; quantity: number } => {
  if (!raw || typeof raw !== 'object') return false;
  const item = raw as Record<string, unknown>;
  return typeof item.productId === 'string' && !!item.productId && typeof item.price === 'number'
    && validMoney(item.price) && quantityIsValid(item.quantity) && validMoney(item.price * item.quantity);
};

function entryLines(order: DecisionOrder, catalog: DecisionCatalog) {
  const items = Array.isArray(order.items) ? order.items : [];
  const lines = items.filter(commercialItem).map(item => {
    const known = catalog.items.get(item.productId);
    const record = known?.kind === 'produk' && known.shopId === order.businessId ? known : undefined;
    return {
      id: item.productId, name: record?.name || (typeof item.name === 'string' ? item.name.slice(0, 100) : 'Produk'),
      category: record?.category ?? '', quantity: item.quantity, gross: item.price * item.quantity, net: 0,
    };
  });
  const subtotal = lines.reduce((sum, item) => sum + item.gross, 0);
  const net = orderGmv(order);
  const verifiable = items.length === lines.length && subtotal === order.subtotal && subtotal > 0;
  if (verifiable) {
    let cumulative = 0;
    let allocated = 0;
    for (const line of lines) {
      cumulative += line.gross;
      const next = cumulative === subtotal ? net : Math.round(net * (cumulative / subtotal));
      line.net = next - allocated;
      allocated = next;
    }
  }
  return { lines, verified: verifiable };
}

const itemHref = (item: DecisionItem) => (item.kind === 'jasa' ? '/layanan/' : '/produk/') + encodeURIComponent(item.id);
const shopHref = (id: string) => '/admin/umkm/' + encodeURIComponent(id);
const safeRank = (rows: DecisionRank[]) => rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'id')).slice(0, 8);

export function aggregateDecisionCommerce(orders: DecisionOrder[], catalog: DecisionCatalog, filters: DecisionFilters, range: DecisionWindow, declinePercent = DECLINE_PERCENT) {
  const current = total();
  const previous = total();
  const trend: DecisionSeries[] = Array.from({ length: Math.ceil(range.days / range.bucketDays) }, (_, i) => ({
    date: jakartaDate(range.split + i * range.bucketDays * DAY), priorDate: jakartaDate(range.start + i * range.bucketDays * DAY),
    currentGmv: 0, previousGmv: 0, currentOrders: 0, previousOrders: 0,
  }));
  const shops = new Map<string, { name: string; area: string; current: CommerceTotal; previous: CommerceTotal }>();
  const items = new Map<string, { name: string; shop: string; current: number; previous: number }>();
  const categories = new Map<string, { current: number; previous: number; previousPaid: number }>();
  const seen = new Set<string>();
  let excludedDemo = 0;
  let unattributed = 0;

  for (const order of orders) {
    if (!Number.isFinite(order.createdAt) || order.createdAt < range.start || order.createdAt >= range.end || seen.has(order.id)) continue;
    seen.add(order.id);
    if (order.demo || demoId(order.id) || demoId(order.businessId)) {
      excludedDemo++;
      continue;
    }
    const shop = catalog.shops.get(order.businessId);
    if (filters.area && shop?.area !== filters.area) continue;
    const selected = order.createdAt >= range.split ? 'current' : 'previous';
    const summary = selected === 'current' ? current : previous;
    const { lines, verified } = entryLines(order, catalog);
    const matched = filters.category ? lines.filter(line => line.category === filters.category) : lines;
    if (filters.category && matched.length === 0) continue;

    const eligible = paidOrder(order);
    const gmv = filters.category ? matched.reduce((sum, item) => sum + item.net, 0) : orderGmv(order);
    const cancelled = isCancelled(order);
    const complete = order.fulfillmentStatus === 'selesai';
    const shopRow = shops.get(order.businessId) ?? {
      name: shop?.name || order.businessName?.slice(0, 100) || 'UMKM tidak tersedia',
      area: shop?.area || 'Area belum tercatat', current: total(), previous: total(),
    };
    shops.set(order.businessId, shopRow);
    for (const aggregate of [summary, shopRow[selected]]) {
      aggregate.gmv += gmv;
      aggregate.orders++;
      if (eligible) aggregate.paid++;
      if (cancelled) aggregate.cancelled++;
      else if (complete) aggregate.completed++;
      else aggregate.open++;
    }
    const offset = order.createdAt - (selected === 'current' ? range.split : range.start);
    const bucket = trend[Math.floor(offset / (range.bucketDays * DAY))];
    if (selected === 'current') {
      bucket.currentOrders++;
      bucket.currentGmv += gmv;
    } else {
      bucket.previousOrders++;
      bucket.previousGmv += gmv;
    }

    const categoryValues = new Map<string, number>();
    if (eligible && !verified && !filters.category && gmv > 0) categoryValues.set(UNKNOWN, gmv);
    if (eligible && verified) {
      for (const line of matched) {
        const label = catalog.categories.get(line.category) || UNKNOWN;
        categoryValues.set(label, (categoryValues.get(label) ?? 0) + line.net);
      }
    }
    if (selected === 'current') unattributed += categoryValues.get(UNKNOWN) ?? 0;
    for (const [label, value] of categoryValues) {
      const row = categories.get(label) ?? { current: 0, previous: 0, previousPaid: 0 };
      row[selected] += value;
      if (selected === 'previous' && value > 0) row.previousPaid++;
      categories.set(label, row);
    }
    if (eligible && complete) {
      for (const line of matched) {
        if (demoId(line.id)) continue;
        const row = items.get(line.id) ?? { name: line.name, shop: shopRow.name, current: 0, previous: 0 };
        row[selected] += line.quantity;
        items.set(line.id, row);
      }
    }
  }

  const shopRows = Array.from(shops, ([id, value]) => ({ id, ...value }));
  current.tradingShops = shopRows.filter(row => row.current.orders > 0).length;
  previous.tradingShops = shopRows.filter(row => row.previous.orders > 0).length;
  const baseRank = (row: typeof shopRows[number]) => ({
    id: row.id, name: row.name, context: row.area, href: shopHref(row.id),
  });
  const enough = (row: typeof shopRows[number]) => row.previous.paid >= MIN_BASELINE_ORDERS && row.previous.gmv > 0;
  const shopGmv = safeRank(shopRows.filter(row => row.current.gmv > 0).map(row => ({
    ...baseRank(row), value: row.current.gmv, change: percentChange(row.current.gmv, row.previous.gmv),
  })));
  const shopCompleted = safeRank(shopRows.filter(row => row.current.completed > 0).map(row => ({
    ...baseRank(row), value: row.current.completed, change: percentChange(row.current.completed, row.previous.completed),
  })));
  const shopGrowth = safeRank(shopRows.filter(row => enough(row) && row.current.gmv > row.previous.gmv).map(row => ({
    ...baseRank(row), value: percentChange(row.current.gmv, row.previous.gmv)!, change: null,
  })));
  const declining = shopRows.filter(row => enough(row) && catalog.shops.get(row.id)?.active
    && (percentChange(row.current.gmv, row.previous.gmv) ?? 0) < -declinePercent)
    .map(row => ({ ...baseRank(row), change: percentChange(row.current.gmv, row.previous.gmv)! }))
    .sort((a, b) => a.change - b.change);
  const topUnits = safeRank(Array.from(items, ([id, value]) => ({
    id, name: value.name, context: value.shop, value: value.current, change: percentChange(value.current, value.previous),
    href: catalog.items.has(id) ? itemHref(catalog.items.get(id)!) : '#peringkat',
  })).filter(row => row.value > 0));
  const categoryRows = Array.from(categories, ([name, values]) => ({
    name, value: values.current, previous: values.previous, change: percentChange(values.current, values.previous),
    enough: values.previousPaid >= MIN_BASELINE_ORDERS,
  })).filter(row => row.value > 0 || row.previous > 0).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'id'));
  const categoryGrowth = categoryRows.filter(row => row.name !== UNKNOWN && row.enough && (row.change ?? 0) > 0)
    .sort((a, b) => (b.change ?? 0) - (a.change ?? 0))[0] ?? null;

  return {
    current, previous, trend, shopGmv, shopCompleted, shopGrowth, declining: declining.slice(0, 3), decliningCount: declining.length,
    topUnits, categories: categoryRows, categoryGrowth, excludedDemo, unattributed,
  };
}

const interactions = new Set(['PRODUCT_VIEW', 'SERVICE_VIEW', 'BUSINESS_VIEW', 'WHATSAPP_CLICK', 'MARKETPLACE_CLICK', 'SHARE_CLICK', 'OJEK_CHAT_CLICK']);

export function aggregateDecisionTraffic(events: DecisionEvent[], catalog: DecisionCatalog, filters: DecisionFilters, range: DecisionWindow, coverage: number) {
  const seen = new Set<string>();
  const currentSessions = new Set<string>();
  const previousSessions = new Set<string>();
  const trend = Array.from({ length: Math.ceil(range.days / range.bucketDays) }, (_, i) => ({
    date: jakartaDate(range.split + i * range.bucketDays * DAY), sessions: new Set<string>(), interactions: 0,
  }));
  const channels = { product: 0, service: 0, business: 0, contact: 0, ojek: 0 };
  const ranks = new Map<string, { current: number; previous: number }>();
  for (const event of events) {
    if (!Number.isFinite(event.at) || event.at < Math.max(range.start, coverage) || event.at >= range.end || !event.session || event.demo) continue;
    if (demoId(event.shop) || demoId(event.product) || demoId(event.service)) continue;
    const isCurrent = event.at >= range.split;
    const bucket = trend[Math.floor((event.at - range.split) / (range.bucketDays * DAY))];
    if (event.kind === 'PAGE_VIEW') {
      (isCurrent ? currentSessions : previousSessions).add(event.session);
      if (isCurrent) bucket.sessions.add(event.session);
      continue;
    }
    if (!interactions.has(event.kind)) continue;
    const item = catalog.items.get(event.product || event.service);
    const shopId = item?.shopId || event.shop;
    if ((filters.area && catalog.shops.get(shopId)?.area !== filters.area) || (filters.category && item?.category !== filters.category)) continue;
    const key = JSON.stringify([event.session, jakartaDate(event.at), event.kind, item?.id || shopId]);
    if (seen.has(key)) continue;
    seen.add(key);
    if (isCurrent) {
      bucket.interactions++;
      if (event.kind === 'PRODUCT_VIEW') channels.product++;
      else if (event.kind === 'SERVICE_VIEW') channels.service++;
      else if (event.kind === 'BUSINESS_VIEW') channels.business++;
      else if (event.kind === 'OJEK_CHAT_CLICK') channels.ojek++;
      else channels.contact++;
    }
    if (item) {
      const rank = ranks.get(item.id) ?? { current: 0, previous: 0 };
      rank[isCurrent ? 'current' : 'previous']++;
      ranks.set(item.id, rank);
    }
  }
  const previousAvailable = range.start >= coverage;
  function rankKind(kind: DecisionItem['kind']) {
    return safeRank(Array.from(ranks, ([id, count]) => {
      const item = catalog.items.get(id)!;
      return {
        id, name: item.name, context: catalog.shops.get(item.shopId)?.name ?? 'UMKM',
        href: itemHref(item), value: count.current, change: previousAvailable ? percentChange(count.current, count.previous) : null,
        kind: item.kind,
      };
    }).filter(row => row.kind === kind && row.value > 0));
  }
  return {
    sessions: currentSessions.size, previousSessions: previousAvailable ? previousSessions.size : null,
    coverageFrom: jakartaDate(Math.max(range.split, coverage)),
    trend: trend.filter(day => (jakartaStart(day.date) ?? 0) >= coverage)
      .map(day => ({ date: day.date, sessions: day.sessions.size, interactions: day.interactions })),
    channels, products: rankKind('produk'), services: rankKind('jasa'),
  };
}
