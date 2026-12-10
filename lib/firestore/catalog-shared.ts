import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { getCache } from '@vercel/functions';
import { catalogState } from './catalog-cache';
import './catalog-version';
import type { WireDocument } from './wire';

const MAX_CHUNK_BYTES = 1_500_000;
const MANIFEST_TTL = 15 * 60;
const CHUNK_TTL = MANIFEST_TTL + 60;

function pack(documents: WireDocument[]) {
  const chunks: WireDocument[][] = [];
  let current: WireDocument[] = [];
  let size = 2;
  for (const doc of documents) {
    const bytes = Buffer.byteLength(JSON.stringify(doc), 'utf8') + 1;
    if (bytes + 2 > MAX_CHUNK_BYTES) return null;
    if (size + bytes > MAX_CHUNK_BYTES) {
      chunks.push(current);
      current = [];
      size = 2;
    }
    current.push(doc);
    size += bytes;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

export async function readSharedCatalog(key: string, version: string, load: () => Promise<{ documents: WireDocument[] }>) {
  let cache: ReturnType<typeof getCache>;
  try {
    cache = getCache();
  } catch {
    return load();
  }
  const root = 'palugada-katalog-v1-' + createHash('sha256').update(version).update('\0').update(key).digest('hex');
  try {
    const manifest = await cache.get(root) as { generation: string; count: number } | null;
    if (manifest && typeof manifest.generation === 'string' && Number.isSafeInteger(manifest.count)
      && manifest.count >= 0 && manifest.count <= 100) {
      const parts = await Promise.all(Array.from({ length: manifest.count }, (_, i) =>
        cache.get(root + '-' + manifest.generation + '-' + i)));
      if (parts.every(Array.isArray)) return { documents: (parts as WireDocument[][]).flat() };
    }
  } catch {
    // Cache platform boleh gagal tanpa memblokir katalog.
  }

  const result = await load();
  const chunks = pack(result.documents);
  if (!chunks || chunks.length > 100) return result;
  const generation = randomUUID();
  try {
    await Promise.all(chunks.map((chunk, i) =>
      cache.set(root + '-' + generation + '-' + i, chunk, { ttl: CHUNK_TTL })));
    // Satu manifest hanya menunjuk satu generasi, setelah seluruh bagiannya siap.
    await cache.set(root, { generation, count: chunks.length }, { ttl: MANIFEST_TTL });
  } catch {
    // Data yang sudah dibaca tetap dapat dipakai oleh cache memori.
  }
  return result;
}
if (process.env.VERCEL === '1') catalogState.sharedRead = readSharedCatalog;
