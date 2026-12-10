import { FirestoreError, type exchangeFirestore, type FirestoreRequest, type WireDocument } from './wire';

// ============================================================
// Cache pembacaan katalog di server (halaman publik).
//
// Firestore menghitung tiap dokumen, jadi satu kunjungan beranda berarti
// membaca seluruh katalog aktif. Hasilnya dipakai ulang selama LIST_MS dan
// dibuang bila penanda versinya berubah (catalog-version.ts).
// Cache memori menjadi lapisan pertama. Vercel dapat berbagi daftar melalui cache runtime.
// ============================================================

type Result = Awaited<ReturnType<typeof exchangeFirestore>>;
interface Entry { stamp: string; until: number; value: Promise<Result>; last?: { data: Result; at: number } }
interface CatalogState { entries: Map<string, Entry>; version?: () => Promise<string>;
  sharedRead?: (key: string, version: string, load: () => Promise<{ documents: WireDocument[] }>) => Promise<{ documents: WireDocument[] }> }

// Perubahan lewat endpoint sudah membuang cache (catalog-version.ts), jadi batas waktu ini
// hanya jaring pengaman. 15 menit: satu instance membaca katalog paling banyak 96x sehari.
export const LIST_MS = 15 * 60_000;
// Satu dokumen dibaca beberapa kali dalam satu render (metadata, SEO, isi); cukup digabung sebentar
// supaya harga dan stok di halaman detail tetap baru.
const DOCUMENT_MS = 5_000;
const RETRY_MS = 30_000;
const STALE_MS = 24 * 60 * 60_000;
const MAX_ENTRIES = 100;

// globalThis: bundel halaman yang berbeda tetap memakai satu cache.
const shared = globalThis as typeof globalThis & { palugadaCatalog?: CatalogState };
export const catalogState: CatalogState = (shared.palugadaCatalog ??= { entries: new Map() });

const temporary = (error: unknown) => !(error instanceof FirestoreError) || error.status === 429 || error.status >= 500;

export async function cachedCatalogRead(project: string, input: FirestoreRequest, load: () => Promise<Result>): Promise<Result> {
  const { entries } = catalogState;
  const key = JSON.stringify([project, input]);
  // Tanpa penanda, batas waktu saja yang berlaku.
  const stamp = await Promise.resolve(catalogState.version?.()).catch(() => undefined) ?? '';
  const now = Date.now();
  const entry = entries.get(key);
  if (entry && entry.stamp === stamp && now < entry.until) return entry.value;

  const last = entry?.last && now - entry.last.at < STALE_MS ? entry.last : undefined;
  const { sharedRead } = catalogState;
  const retrieve = input.operation === 'query' && stamp && sharedRead
    ? () => sharedRead(key, stamp, async () => {
      const result = await load();
      return { documents: result.documents ?? [] };
    })
    : load;
  const next: Entry = {
    stamp, until: now + (input.operation === 'query' ? LIST_MS : DOCUMENT_MS), last,
    value: retrieve().then((data) => {
      next.last = { data, at: Date.now() };
      return data;
    }, (error) => {
      if (last && temporary(error)) {
        // Kuota habis atau Firestore terganggu: tampilkan data terakhir, coba lagi sebentar lagi.
        console.error('[katalog] memakai data terakhir:', error);
        next.until = Date.now() + RETRY_MS;
        return last.data;
      }
      if (entries.get(key) === next) entries.delete(key);
      throw error;
    }),
  };
  entries.delete(key);
  entries.set(key, next);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  return next.value;
}

/** Penghitung suka/klik (hanya transform) dan ulasan tidak mengubah isi katalog. */
export const changesCatalog = (input: FirestoreRequest) => ['produk', 'jasa', 'bisnis', 'kategori', 'ojek'].includes(input.collection)
  && (input.operation === 'delete' || (input.operation === 'write' && Object.keys(input.fields).length > 0));
