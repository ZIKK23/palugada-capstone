import { expect, it, vi } from 'vitest';
const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@vercel/functions', () => ({ getCache: () => ({
  get: async (key: string) => store.get(key) ?? null,
  set: async (key: string, value: unknown) => { store.set(key, value); },
}) }));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }));
const { readSharedCatalog } = await import('@/lib/firestore/catalog-shared');

it('menyimpan katalog besar dalam beberapa bagian dan menginvalidasi lewat versi', async () => {
  const documents = Array.from({ length: 4 }, (_, i) => ({
    name: String(i),
    fields: { photo: { stringValue: 'z'.repeat(700_000) } },
  }));
  const load = vi.fn(async () => ({ documents }));
  expect(await readSharedCatalog('demo/produk','versi-1',load)).toEqual({ documents });
  expect(store.size).toBe(3);
  expect(await readSharedCatalog('demo/produk','versi-1',load)).toEqual({ documents });
  expect(load).toHaveBeenCalledTimes(1);
  await readSharedCatalog('demo/produk','versi-2',load);
  expect(load).toHaveBeenCalledTimes(2);
});