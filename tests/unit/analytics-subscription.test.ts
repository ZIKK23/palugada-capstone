import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardStats } from '@/lib/firestore/analytics';

// Cache analitik hidup di modul; tiap tes memuat modul baru supaya tidak saling bocor.
let subscribeAnalytics: typeof import('@/lib/firestore/analytics').subscribeAnalytics;

interface Sent { clauses: { kind: string; field?: string; op?: string; value?: unknown; count?: number }[] }
interface Row { id: string; at: string }

const NOW = Date.parse('2026-11-25T10:00:00Z');
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const page = (rows: Row[]) => new Response(JSON.stringify({documents:rows.map(({id,at})=>({
  name:`projects/p/databases/(default)/documents/analytics_events/${id}`,
  fields:{event_type:{stringValue:'PAGE_VIEW'},session_id:{stringValue:id},createdAt:{timestampValue:at}},
}))}));

describe('langganan analitik dashboard', () => {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  let tab: EventTarget & { visibilityState: string };
  let seen: DashboardStats[];
  let stop: () => void;
  const sent = (call: number) => JSON.parse(String(fetchMock.mock.calls[call][1].body)) as Sent;
  const cursor = (call: number) => sent(call).clauses.find(clause=>clause.kind==='where');
  const minute = () => vi.advanceTimersByTimeAsync(60_000);
  const start = async () => { stop = subscribeAnalytics(stats=>seen.push(stats),()=>{}); await vi.advanceTimersByTimeAsync(0); };
  const show = async (state: 'visible'|'hidden') => {
    tab.visibilityState = state;
    tab.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
  };

  beforeEach(async () => {
    vi.resetModules();
    ({ subscribeAnalytics } = await import('@/lib/firestore/analytics'));
    vi.useFakeTimers({now:NOW});
    seen = [];
    stop = () => {};
    tab = Object.assign(new EventTarget(),{visibilityState:'visible'});
    fetchMock.mockReset().mockImplementation(async()=>page([]));
    vi.stubGlobal('window',{});
    vi.stubGlobal('document',tab);
    vi.stubGlobal('fetch',fetchMock);
  });
  afterEach(() => { stop(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('memuat penuh sekali, lalu hanya meminta event sejak yang terakhir', async () => {
    const newest = '2026-11-25T09:59:50.123456Z';
    fetchMock.mockResolvedValueOnce(page([{id:'b',at:newest},{id:'a',at:ago(60)}]))
      .mockResolvedValueOnce(page([{id:'c',at:ago(-30)},{id:'b',at:newest}]));
    await start();
    expect(cursor(0)).toBeUndefined();
    expect(sent(0).clauses).toContainEqual({kind:'limit',count:1000});
    expect(seen.at(-1)?.totalEvents).toBe(2);
    await minute();
    expect(cursor(1)).toEqual({kind:'where',field:'createdAt',op:'>=',value:{timestampValue:newest}});
    expect(seen.at(-1)?.totalEvents).toBe(3);
    await minute();
    expect(cursor(2)?.value).toEqual({timestampValue:ago(-30)});
    expect(seen.at(-1)?.totalEvents).toBe(3);
  });

  it('menyimpan paling banyak 1.000 event', async () => {
    fetchMock.mockResolvedValueOnce(page(Array.from({length:1000},(_,index)=>({id:`e${index}`,at:ago(index + 1)}))))
      .mockResolvedValueOnce(page([{id:'baru',at:ago(0)},{id:'e0',at:ago(1)}]));
    await start();
    await minute();
    expect(seen.at(-1)?.totalEvents).toBe(1000);
    expect(seen.at(-1)?.recentEvents[0].event_id).toBe('baru');
  });

  it('tidak menahan kursor pada event bertanggal masa depan', async () => {
    fetchMock.mockResolvedValueOnce(page([{id:'palsu',at:'2099-01-01T00:00:00Z'},{id:'asli',at:ago(5)}]));
    await start();
    await minute();
    expect(cursor(1)?.value).toEqual({timestampValue:ago(5)});
  });

  it('berhenti membaca selama tab tersembunyi dan langsung membaca saat kembali', async () => {
    await start();
    await show('hidden');
    for (let count = 0; count < 5; count++) await minute();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await show('visible');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await show('hidden');
    await show('visible');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await minute();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('mencoba lagi dari kursor yang sama setelah gagal dan berhenti saat dilepas', async () => {
    vi.spyOn(console,'error').mockImplementation(()=>{});
    fetchMock.mockResolvedValueOnce(page([{id:'a',at:ago(5)}])).mockResolvedValueOnce(new Response('{}',{status:429}));
    await start();
    await minute();
    expect(seen).toHaveLength(1);
    await minute();
    expect(cursor(2)?.value).toEqual({timestampValue:ago(5)});
    expect(seen.at(-1)?.totalEvents).toBe(1);
    stop();
    await minute();
    await show('visible');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('kembali ke dashboard memakai data tab ini tanpa membaca ulang', async () => {
    fetchMock.mockResolvedValueOnce(page([{id:'a',at:ago(5)}]));
    await start();
    stop();
    await vi.advanceTimersByTimeAsync(20_000);
    seen = [];
    await start();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)?.totalEvents).toBe(1);
    // Event baru dibaca sesuai jadwal semula (60 detik sejak pembacaan terakhir), memakai kursor.
    await vi.advanceTimersByTimeAsync(39_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cursor(1)?.value).toEqual({timestampValue:ago(5)});
  });

  it('dua pelanggan bersamaan (Strict Mode) berbagi satu pembacaan', async () => {
    const first = subscribeAnalytics(()=>{},()=>{});
    first();
    await start();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(1);
  });

  describe('salinan di sessionStorage', () => {
    let store: Map<string, string>;
    const sessionStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    };
    const reload = async () => {
      stop();
      vi.resetModules();
      ({ subscribeAnalytics } = await import('@/lib/firestore/analytics'));
      seen = [];
    };
    const startAs = async (uid: string) => {
      stop = subscribeAnalytics(stats=>seen.push(stats),()=>{},uid);
      await vi.advanceTimersByTimeAsync(0);
    };

    beforeEach(() => {
      store = new Map();
      vi.stubGlobal('window',{sessionStorage});
    });

    it('muat ulang halaman memakai salinan milik akun yang sama tanpa membaca ulang', async () => {
      fetchMock.mockResolvedValueOnce(page([{id:'a',at:ago(5)},{id:'b',at:ago(9)}]));
      await startAs('admin-1');
      await reload();
      await startAs('admin-1');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(seen.at(-1)?.totalEvents).toBe(2);
      await minute();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(cursor(1)?.value).toEqual({timestampValue:ago(5)});
    });

    it('mengabaikan salinan milik akun lain', async () => {
      fetchMock.mockResolvedValueOnce(page([{id:'a',at:ago(5)}]));
      await startAs('admin-1');
      await reload();
      await startAs('admin-2');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(cursor(1)).toBeUndefined();
    });

    it('membuang salinan yang rusak atau diubah lalu membaca ulang penuh', async () => {
      fetchMock.mockResolvedValueOnce(page([{id:'a',at:ago(5)}]));
      await startAs('admin-1');
      const [key, raw] = [...store.entries()][0];
      const tampered = JSON.parse(raw);
      tampered.events[0].session_id = { bukan: 'teks' };
      store.set(key, JSON.stringify(tampered));
      await reload();
      await startAs('admin-1');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(cursor(1)).toBeUndefined();
      store.set(key, '{rusak');
      await reload();
      await startAs('admin-1');
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('logout atau ganti akun menghapus salinan', async () => {
      fetchMock.mockResolvedValueOnce(page([{id:'a',at:ago(5)}]));
      await startAs('admin-1');
      expect(store.size).toBe(1);
      const { clearAnalyticsCache } = await import('@/lib/firestore/analytics');
      clearAnalyticsCache();
      expect(store.size).toBe(0);
    });
  });
});
