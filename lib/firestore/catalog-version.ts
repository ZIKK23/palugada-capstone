import 'server-only';
import { revalidateTag, unstable_cache } from 'next/cache';
import { catalogState } from './catalog-cache';

// Penanda versi katalog di cache Next, supaya perubahan lewat endpoint Edge
// maupun Node membuang cache memori. Terpisah dari catalog-cache.ts karena
// next/cache tidak boleh masuk bundel komponen browser.
const TAG = 'katalog';
const readVersion = unstable_cache(async () => crypto.randomUUID(), ['katalog-versi'], { tags: [TAG] });
// Digabung supaya beberapa query dalam satu render memakai penanda yang sama.
let pending: Promise<string> | undefined;
catalogState.version = () => (pending ??= readVersion().finally(() => { pending = undefined; }));

/** Panggil dari Route Handler setelah data katalog berubah. */
export const refreshCatalog = () => revalidateTag(TAG, { expire: 0 });
