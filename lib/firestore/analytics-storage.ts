import type { AnalyticsEvent, EventType } from './types';

// ============================================================
// Salinan cache analitik dasbor di sessionStorage, supaya muat ulang /admin
// (F5) di tab yang sama tidak membaca ulang sampai 1.000 event.
//
// Keamanan:
// - Disimpan per UID superadmin; data milik akun lain atau versi lama dibuang.
// - Dihapus saat logout atau akun berganti (context/AuthContext.tsx).
// - Isi dianggap tidak tepercaya (bisa diubah lewat DevTools): bentuknya diperiksa,
//   dan data yang aneh dibuang sehingga dasbor membaca ulang dari Firestore.
// ============================================================

const KEY = 'palugada.admin-analytics';
const VERSION = 1;
const MAX_EVENTS = 1000;

export interface StoredAnalytics {
  events: AnalyticsEvent[];
  cursor?: string;     // nilai Timestamp (ISO) untuk kueri berikutnya
  loadedAt: number;
}

const text = (value: unknown, max = 2000) => typeof value === 'string' && value.length <= max;
const nullableText = (value: unknown) => value === null || text(value);
const iso = (value: unknown) => text(value, 40) && Number.isFinite(Date.parse(value as string));

function toEvent(raw: unknown): AnalyticsEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  // Jenis event tidak dibatasi ke EventType: koleksi juga berisi OJEK_CHAT_CLICK dan jenis lama.
  if (!text(e.event_id, 200) || !text(e.session_id, 200) || !text(e.event_type, 60)) return null;
  for (const key of ['business_id', 'product_id', 'service_id', 'destination_url', 'itemName', 'businessName']) {
    if (e[key] !== undefined && !nullableText(e[key])) return null;
  }
  if (e.createdAt !== undefined && !iso(e.createdAt)) return null;
  return {
    event_id: e.event_id as string,
    session_id: e.session_id as string,
    business_id: (e.business_id as string | null) ?? null,
    product_id: (e.product_id as string | null) ?? null,
    service_id: (e.service_id as string | null) ?? null,
    event_type: e.event_type as EventType,
    destination_url: (e.destination_url as string | null) ?? null,
    ...(e.createdAt !== undefined ? { createdAt: new Date(e.createdAt as string) } : {}),
    itemName: (e.itemName as string | null | undefined) ?? null,
    businessName: (e.businessName as string | null | undefined) ?? null,
  };
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage; } catch { return null; }
}

export function readStoredAnalytics(uid: string): StoredAnalytics | null {
  const store = storage();
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Record<string, unknown>;
    const valid = data && data.v === VERSION && data.uid === uid
      && typeof data.loadedAt === 'number' && data.loadedAt <= Date.now()
      && (data.cursor === undefined || iso(data.cursor))
      && Array.isArray(data.events) && data.events.length <= MAX_EVENTS;
    const events = valid ? (data.events as unknown[]).map(toEvent) : [];
    if (!valid || events.some(event => event === null)) {
      store?.removeItem(KEY);
      return null;
    }
    return { events: events as AnalyticsEvent[], cursor: data.cursor as string | undefined, loadedAt: data.loadedAt as number };
  } catch {
    store?.removeItem(KEY);
    return null;
  }
}

export function writeStoredAnalytics(uid: string, data: StoredAnalytics) {
  try {
    storage()?.setItem(KEY, JSON.stringify({ v: VERSION, uid, ...data }));
  } catch {
    // Penuh atau diblokir browser: lewati, dasbor tetap jalan dengan cache memori.
    clearStoredAnalytics();
  }
}

export function clearStoredAnalytics() {
  try { storage()?.removeItem(KEY); } catch { /* tidak ada yang perlu dihapus */ }
}
