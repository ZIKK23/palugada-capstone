import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirestoreError, type FirestoreRequest } from '@/lib/firestore/wire';

// Pengganti cache Next: satu penanda yang diganti oleh revalidateTag.
const next = vi.hoisted(() => ({ stamp: 0, available: true }));
vi.mock('next/cache', () => ({
  unstable_cache: () => async () => {
    if (!next.available) throw new Error('incrementalCache missing');
    return String(next.stamp);
  },
  revalidateTag: () => { next.stamp++; },
}));
const { cachedCatalogRead, changesCatalog } = await import('@/lib/firestore/catalog-cache');
const { refreshCatalog } = await import('@/lib/firestore/catalog-version');

const MINUTE = 60_000;
let run = 0;
const list = (collection = 'produk'): FirestoreRequest => ({ operation: 'query', collection, clauses: [] });
const rows = (name: string) => ({ documents: [{ name }] });

describe('cache katalog di server', () => {
  let project: string;
  const load = vi.fn<() => Promise<ReturnType<typeof rows>>>();
  const read = (input = list()) => cachedCatalogRead(project, input, load);

  beforeEach(() => {
    vi.useFakeTimers();
    next.available = true;
    project = `proyek-${run++}`;
    load.mockReset().mockImplementation(async () => rows('baru'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('membaca Firestore sekali untuk banyak kunjungan, juga yang bersamaan', async () => {
    await Promise.all([read(), read(), read()]);
    await vi.advanceTimersByTimeAsync(14 * MINUTE);
    await read();
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    await read();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('memisahkan query yang berbeda', async () => {
    await read();
    await read(list('jasa'));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('langsung membaca ulang setelah data diubah', async () => {
    await read();
    refreshCatalog();
    await read();
    await read();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('menyimpan satu dokumen hanya sebentar', async () => {
    const one: FirestoreRequest = { operation: 'get', collection: 'produk', id: 'a' };
    await read(one);
    await read(one);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(6_000);
    await read(one);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('memakai data terakhir saat kuota habis lalu mencoba lagi', async () => {
    load.mockImplementationOnce(async () => rows('lama')).mockRejectedValueOnce(new FirestoreError(429));
    await read();
    refreshCatalog();
    expect(await read()).toEqual(rows('lama'));
    expect(await read()).toEqual(rows('lama'));
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await read()).toEqual(rows('baru'));
  });

  it('tidak menyimpan kegagalan dan tidak menutupi penolakan akses', async () => {
    load.mockRejectedValueOnce(new FirestoreError(429));
    await expect(read()).rejects.toMatchObject({ status: 429 });
    await read();
    refreshCatalog();
    load.mockRejectedValueOnce(new FirestoreError(403));
    await expect(read()).rejects.toMatchObject({ status: 403 });
    expect(await read()).toEqual(rows('baru'));
  });

  it('tetap bekerja tanpa penanda Next', async () => {
    next.available = false;
    await read();
    await read();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('hanya perubahan isi katalog yang menyegarkan cache', () => {
    const write = (collection: string, fields: object): FirestoreRequest =>
      ({ operation: 'write', collection, id: 'a', mode: 'update', fields, transforms: [] }) as FirestoreRequest;
    expect(changesCatalog(write('produk', { product_name: { stringValue: 'x' } }))).toBe(true);
    expect(changesCatalog({ operation: 'delete', collection: 'jasa', id: 'a' })).toBe(true);
    expect(changesCatalog(write('produk', {}))).toBe(false);
    expect(changesCatalog(write('ulasan', { rating: { integerValue: '5' } }))).toBe(false);
    expect(changesCatalog(list())).toBe(false);
  });
});
