import { db,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  where,
  Timestamp,
  addDoc,
  serverTimestamp,
} from '@/lib/firestore/client';
import type { AnalyticsEvent, EventType } from './types';
import { clearStoredAnalytics, readStoredAnalytics, writeStoredAnalytics } from './analytics-storage';

export type { AnalyticsEvent, EventType };

/* ============================================================
   Aggregated result types untuk Dashboard
   ============================================================ */
export interface DashboardStats {
  totalSessions:    number;                       // unique visitor sessions
  totalEvents:      number;                       // total event count
  topProducts:      { name: string; count: number; type?: 'produk' | 'jasa' }[];
  topBusinesses:    { name: string; count: number }[];
  eventTypeCounts:  Record<EventType, number>;
  recentEvents:     AnalyticsEvent[];
  dailyStats:       { date: string; sessions: number; clicks: number }[]; // TREND_DAYS hari, lama → baru
  deltas: {
    sessions: { delta: string; dir: 'up' | 'down' };
    events:   { delta: string; dir: 'up' | 'down' };
    waClicks: { delta: string; dir: 'up' | 'down' };
    mpClicks: { delta: string; dir: 'up' | 'down' };
  };
}

const ANALYTICS_COL = 'analytics_events';
/** Rentang tren terpanjang di dasbor dan metrik Ojek. */
export const TREND_DAYS = 90;
/**
 * Masa simpan event. Kebijakan TTL Firestore pada `expireAt` (firestore.indexes.json)
 * menghapus event setelah tanggal ini; jangan lebih pendek dari TREND_DAYS.
 */
const RETENTION_MS = TREND_DAYS * 86_400_000;

/* ============================================================
   Helper: parse Firestore doc → AnalyticsEvent
   ============================================================ */
function toAnalyticsEvent(id: string, data: Record<string, unknown>): AnalyticsEvent {
  // Fallback for events recorded with old structure (PBI-13, 14, 15)
  const rawType = (data.Channel_Click_Type as string) || (data.event_type as string) || '';
  let eventType: EventType = 'PRODUCT_VIEW';
  
  if (rawType === 'view_item') {
    eventType = data.service_id ? 'SERVICE_VIEW' : 'PRODUCT_VIEW';
  } else if (rawType === 'click_wa' || rawType === 'WHATSAPP_CLICK') {
    eventType = 'WHATSAPP_CLICK';
  } else if (rawType === 'click_marketplace' || rawType === 'MARKETPLACE_CLICK') {
    eventType = 'MARKETPLACE_CLICK';
  } else if (rawType === 'view_business' || rawType === 'BUSINESS_VIEW') {
    eventType = 'BUSINESS_VIEW';
  } else if (rawType === 'click_share' || rawType === 'SHARE_CLICK') {
    eventType = 'SHARE_CLICK';
  } else if (rawType === 'page_view' || rawType === 'PAGE_VIEW') {
    eventType = 'PAGE_VIEW';
  } else if (rawType) {
    eventType = rawType as EventType;
  }

  // Fallback for timestamp keys
  const rawCreatedAt = data.createdAt || data.timestamp || data.Click_Timestamp;
  const createdAt = rawCreatedAt instanceof Timestamp ? rawCreatedAt.toDate() : new Date();

  // Extract display names
  const itemName = (data.Top_Clicked_Item as string) || 
                   (data.product_id ? (data.destination_url as string) : null) ||
                   (data.service_id ? (data.destination_url as string) : null) ||
                   null;

  const businessName = (data.Top_Business_Profile as string) || 
                       (data.business_id && data.event_type === 'BUSINESS_VIEW' ? (data.destination_url as string) : null) ||
                       null;

  return {
    event_id:        id,
    session_id:      (data.session_id as string) || '',
    business_id:     (data.business_id as string) || null,
    product_id:      (data.product_id as string) || null,
    service_id:      (data.service_id as string) || null,
    event_type:      eventType,
    destination_url: (data.destination_url as string) || (data.Marketplace_URL as string) || (data.WA_Number as string) || null,
    createdAt,
    itemName,
    businessName,
  };
}

/* ============================================================
   Helper: aggregate events → DashboardStats
   ============================================================ */
function toLocalDateStr(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}function aggregateEvents(events: AnalyticsEvent[]): DashboardStats {
  // Total unique sessions (exclude server-session placeholder)
  const realEvents = events.filter(e => e.session_id && e.session_id !== 'server-session');
  const totalSessions = new Set(realEvents.map((e) => e.session_id)).size;
  const totalEvents   = events.length;

  // Tren harian TREND_DAYS hari terakhir; dasbor memotongnya ke 7/30/90 hari.
  const dailyDataMap: Record<string, { sessions: Set<string>; clicks: number }> = {};
  const trendDays: string[] = [];

  for (let i = TREND_DAYS - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = toLocalDateStr(d);
    trendDays.push(dateStr);
    dailyDataMap[dateStr] = {
      sessions: new Set<string>(),
      clicks: 0
    };
  }

  // Event type counts
  const eventTypeCounts: Record<EventType, number> = {
    BUSINESS_VIEW:     0,
    PRODUCT_VIEW:      0,
    SERVICE_VIEW:      0,
    WHATSAPP_CLICK:    0,
    MARKETPLACE_CLICK: 0,
    SHARE_CLICK:       0,
    PAGE_VIEW:         0,
  };

  // Top products & services — keyed by product_id or service_id, name from itemName or Top_Clicked_Item
  const productCount: Record<string, number> = {};
  const productNames: Record<string, string> = {};
  const productTypes: Record<string, 'produk' | 'jasa'> = {};

  // Top businesses — keyed by business_id or businessName, count ANY interaction
  // We count: BUSINESS_VIEW + WHATSAPP_CLICK + MARKETPLACE_CLICK toward that UMKM
  const bizCount: Record<string, number> = {};
  const bizDisplayNames: Record<string, string> = {};

  for (const e of events) {
    if (e.event_type in eventTypeCounts) {
      eventTypeCounts[e.event_type]++;
    }

    // Track product & service popularity (PRODUCT_VIEW + SERVICE_VIEW)
    if ((e.event_type === 'PRODUCT_VIEW' || e.event_type === 'SERVICE_VIEW')) {
      const key = e.product_id || e.service_id;
      if (key) {
        productCount[key] = (productCount[key] ?? 0) + 1;
        // Prefer itemName (Top_Clicked_Item) over destination_url
        const displayName = e.itemName || e.destination_url;
        if (displayName) productNames[key] = displayName;
        productTypes[key] = (e.service_id || e.event_type === 'SERVICE_VIEW') ? 'jasa' : 'produk';
      }
    }

    // Track UMKM popularity: any engagement event that has a business context
    // Use businessName (Top_Business_Profile) as key when business_id is missing
    const bizKey = e.business_id || e.businessName;
    const bizName = e.businessName || e.business_id;
    if (
      bizKey &&
      (e.event_type === 'BUSINESS_VIEW' ||
       e.event_type === 'WHATSAPP_CLICK' ||
       e.event_type === 'MARKETPLACE_CLICK' ||
       e.event_type === 'SHARE_CLICK')
    ) {
      bizCount[bizKey] = (bizCount[bizKey] ?? 0) + 1;
      if (bizName) bizDisplayNames[bizKey] = bizName;
    }

    // Populate daily stats if date is in range
    const eventDate = e.createdAt;
    if (eventDate) {
      const dateStr = toLocalDateStr(eventDate);
      if (dateStr in dailyDataMap) {
        if (e.session_id && e.session_id !== 'server-session') {
          dailyDataMap[dateStr].sessions.add(e.session_id);
        }
        if (
          e.event_type === 'WHATSAPP_CLICK' ||
          e.event_type === 'MARKETPLACE_CLICK' ||
          e.event_type === 'SHARE_CLICK'
        ) {
          dailyDataMap[dateStr].clicks++;
        }
      }
    }
  }

  const topProducts = Object.entries(productCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id, count]) => ({
      name: productNames[id] || id,
      count,
      type: productTypes[id] || 'produk',
    }));

  const topBusinesses = Object.entries(bizCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, count]) => ({ name: bizDisplayNames[id] || id, count }));

  const recentEvents = events.slice(0, 20);

  const dailyStats = trendDays.map((date) => ({
    date,
    sessions: dailyDataMap[date].sessions.size,
    clicks: dailyDataMap[date].clicks,
  }));

  // Calculate Deltas: Bulan Ini (Current Month) vs Bulan Lalu (Previous Month)
  const now = new Date();
  const startCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const startPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();

  const currSessions = new Set<string>();
  const prevSessions = new Set<string>();
  let currEvents = 0;
  let prevEvents = 0;
  let currWa = 0;
  let prevWa = 0;
  let currMp = 0;
  let prevMp = 0;

  for (const e of events) {
    if (!e.createdAt) continue;
    const t = e.createdAt.getTime();
    if (t >= startCurrentMonth) {
      if (e.session_id && e.session_id !== 'server-session') {
        currSessions.add(e.session_id);
      }
      currEvents++;
      if (e.event_type === 'WHATSAPP_CLICK') currWa++;
      if (e.event_type === 'MARKETPLACE_CLICK') currMp++;
    } else if (t >= startPrevMonth && t < startCurrentMonth) {
      if (e.session_id && e.session_id !== 'server-session') {
        prevSessions.add(e.session_id);
      }
      prevEvents++;
      if (e.event_type === 'WHATSAPP_CLICK') prevWa++;
      if (e.event_type === 'MARKETPLACE_CLICK') prevMp++;
    }
  }

  function formatDelta(curr: number, prev: number): { delta: string; dir: 'up' | 'down' } {
    if (prev === 0) {
      if (curr === 0) return { delta: '0%', dir: 'up' };
      return { delta: '+100%', dir: 'up' };
    }
    const pct = ((curr - prev) / prev) * 100;
    const formatted = Math.abs(pct).toFixed(1).replace('.', ',');
    if (pct >= 0) {
      return { delta: `+${formatted}%`, dir: 'up' };
    } else {
      return { delta: `−${formatted}%`, dir: 'down' };
    }
  }

  const deltas = {
    sessions: formatDelta(currSessions.size, prevSessions.size),
    events: formatDelta(currEvents, prevEvents),
    waClicks: formatDelta(currWa, prevWa),
    mpClicks: formatDelta(currMp, prevMp),
  };

  return { totalSessions, totalEvents, topProducts, topBusinesses, eventTypeCounts, recentEvents, dailyStats, deltas };
}

/* ============================================================
   Pantau koleksi analytics_events untuk dashboard.
   Muatan pertama membaca sampai 1.000 event; setelah itu hanya event
   baru yang diambil, dan pembacaan berhenti selama tab tidak terlihat.
   Event bersifat tambah-saja di Rules, jadi data lama tidak perlu dibaca ulang.

   Hasilnya disimpan di memori tab (bukan per komponen) dan disalin ke
   sessionStorage per UID superadmin (analytics-storage.ts): kembali ke /admin
   dari menu lain atau memuat ulang halaman (F5) langsung memakai data ini dan
   hanya meminta event baru, paling cepat POLL_MS setelah pembacaan terakhir.
   Tab baru tetap memuat penuh sekali.
   ============================================================ */
const MAX_EVENTS = 1000;
const POLL_MS = 60_000;

interface AnalyticsCache {
  /** Pemilik data (UID superadmin); data akun lain tidak pernah dipakai. */
  uid?: string;
  events: AnalyticsEvent[];
  cursor?: Timestamp;
  loadedAt?: number;
  inflight?: Promise<void>;
}
let cache: AnalyticsCache = { events: [] };

/** Pastikan cache milik `uid`: ganti akun mengosongkannya, lalu coba pulihkan dari sessionStorage. */
function adoptCache(uid: string | undefined) {
  if (cache.uid === uid && (cache.loadedAt !== undefined || cache.inflight)) return;
  if (cache.uid !== uid) cache = { uid, events: [] };
  const stored = uid ? readStoredAnalytics(uid) : null;
  if (stored) {
    cache.events = stored.events;
    cache.cursor = stored.cursor ? new Timestamp(stored.cursor) : undefined;
    cache.loadedAt = stored.loadedAt;
  }
}

/** Satu pembacaan untuk semua pelanggan; dipakai bersama bila dipanggil bersamaan (mis. Strict Mode). */
function refreshAnalytics(): Promise<void> {
  const target = cache;
  target.inflight ??= (async () => {
    try {
      const snapshot = await getDocs(query(
        collection(db, ANALYTICS_COL),
        ...(target.cursor ? [where('createdAt', '>=', target.cursor)] : []),
        orderBy('createdAt', 'desc'),
        limit(MAX_EVENTS),
      ));
      // Akun berganti selama membaca: hasilnya milik akun lama, jangan disimpan.
      if (cache !== target) return;
      const rows = snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() as Record<string, unknown> }));
      // Siapa pun boleh membuat event, jadi createdAt dari masa depan tidak boleh menahan kursor.
      const now = Date.now();
      const newest = rows.map((row) => row.data.createdAt)
        .find((value): value is Timestamp => value instanceof Timestamp && value.toDate().getTime() <= now);
      target.cursor = newest ?? target.cursor;
      // ">=" ikut mengembalikan event terakhir, supaya event berwaktu sama tidak terlewat.
      const ids = new Set(rows.map((row) => row.id));
      target.events = [
        ...rows.map((row) => toAnalyticsEvent(row.id, row.data)),
        ...target.events.filter((event) => !ids.has(event.event_id)),
      ].slice(0, MAX_EVENTS);
      target.loadedAt = now;
      if (target.uid) writeStoredAnalytics(target.uid, { events: target.events, cursor: target.cursor?.value, loadedAt: now });
    } finally {
      target.inflight = undefined;
    }
  })();
  return target.inflight;
}

/** Kosongkan cache analitik (memori dan sessionStorage); dipanggil saat logout atau ganti akun. */
export function clearAnalyticsCache() {
  cache = { events: [] };
  clearStoredAnalytics();
}

export function subscribeAnalytics(
  callback: (stats: DashboardStats) => void,
  onError?: (err: Error) => void,
  /** UID superadmin yang login; tanpa UID, cache hanya di memori dan tidak disimpan. */
  uid?: string,
): () => void {
  adoptCache(uid);
  let active = true;
  let due = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function poll() {
    try {
      await refreshAnalytics();
      if (active) callback(aggregateEvents(cache.events));
    } catch (err) {
      if (!active) return;
      console.error('[analytics_events] snapshot error:', err);
      onError?.(err instanceof Error ? err : new Error('Firebase tidak tersedia.'));
    } finally {
      if (active) timer = setTimeout(tick, POLL_MS);
    }
  }

  function tick() {
    due = document.visibilityState === 'hidden';
    if (!due) void poll();
  }
  function resume() {
    if (due) tick();
  }

  document.addEventListener('visibilitychange', resume);
  if (cache.loadedAt === undefined) {
    tick();
  } else {
    // Data tab ini sudah ada: tampilkan langsung, baca event baru sesuai jadwal semula.
    callback(aggregateEvents(cache.events));
    timer = setTimeout(tick, Math.max(0, cache.loadedAt + POLL_MS - Date.now()));
  }
  return () => {
    active = false;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', resume);
  };
}

/* ============================================================
   One-shot fetch
   ============================================================ */
export async function fetchAnalyticsStats(): Promise<DashboardStats> {
  const q = query(
    collection(db, ANALYTICS_COL),
    orderBy('createdAt', 'desc'),
    limit(1000),
  );
  const snapshot = await getDocs(q);
  const events: AnalyticsEvent[] = snapshot.docs.map((doc) =>
    toAnalyticsEvent(doc.id, doc.data() as Record<string, unknown>)
  );
  return aggregateEvents(events);
}

// Helper to get or create a session ID stored in sessionStorage (PBI-18)
export function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'server-session';
  let sid = sessionStorage.getItem('visitor_session_id');
  if (!sid) {
    sid = `sess_${Math.random().toString(36).substring(2, 15)}_${Date.now()}`;
    sessionStorage.setItem('visitor_session_id', sid);
  }
  return sid;
}

/* ============================================================
   Track a redirect / click event (PBI-13, PBI-14, PBI-15)
   ============================================================ */
export async function trackClickEvent(
  type: string,
  metadata: {
    itemName?: string;
    businessName?: string;
    waNumber?: string;
    marketplaceUrl?: string;
    socialMedia?: string;
    productId?: string;
    serviceId?: string;
    businessId?: string;
    ojekId?: string;
  }
): Promise<void> {
  try {
    const col = collection(db, ANALYTICS_COL);
    const sessionId = getOrCreateSessionId();
    
    // Map event type to standard enum
    // OJEK_CHAT_CLICK sengaja di luar EventType: hanya dibaca metrik Ojek, bukan dashboard umum.
    let standardEventType: EventType | 'OJEK_CHAT_CLICK' = 'PRODUCT_VIEW';
    if (type === 'click_ojek') {
      standardEventType = 'OJEK_CHAT_CLICK';
    } else if (type === 'view_item') {
      standardEventType = metadata.serviceId ? 'SERVICE_VIEW' : 'PRODUCT_VIEW';
    } else if (type === 'click_wa') {
      standardEventType = 'WHATSAPP_CLICK';
    } else if (type === 'click_marketplace') {
      standardEventType = 'MARKETPLACE_CLICK';
    } else if (type === 'view_business') {
      standardEventType = 'BUSINESS_VIEW';
    } else if (type === 'click_share') {
      standardEventType = 'SHARE_CLICK';
    } else if (type === 'page_view') {
      standardEventType = 'PAGE_VIEW';
    }

    const destinationUrl = metadata.marketplaceUrl || metadata.waNumber || metadata.itemName || null;

    await addDoc(col, {
      // Old Schema fields (PBI-13, 14, 15 backward compatibility)
      Total_Visitors: 0,
      Top_Clicked_Item: metadata.itemName || '',
      Top_Business_Profile: metadata.businessName || '',
      Channel_Click_Type: type,
      timestamp: serverTimestamp(),
      Click_Timestamp: serverTimestamp(),
      WA_Number: metadata.waNumber || null,
      Marketplace_URL: metadata.marketplaceUrl || null,
      Media_Sosial: metadata.socialMedia || null,
      
      // New Schema fields (PBI-18, 19, 20 & Dashboard Chart integration)
      session_id: sessionId,
      event_type: standardEventType,
      business_id: metadata.businessId || null,
      product_id: metadata.productId || null,
      service_id: metadata.serviceId || null,
      ...(metadata.ojekId ? { ojek_id: metadata.ojekId } : {}),
      destination_url: destinationUrl,
      createdAt: serverTimestamp(),
      expireAt: new Date(Date.now() + RETENTION_MS),
    });
  } catch (error) {
    console.error('[analytics] trackClickEvent error:', error);
  }
}
