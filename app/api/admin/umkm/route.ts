// Memasang penanda versi katalog, supaya cache agregat dibuang saat katalog berubah.
import '@/lib/firestore/catalog-version';
import { MarketplaceError } from '@/lib/server/marketplace';
import { cachedShopAggregates } from '@/lib/server/admin-monitoring';
import { requireSession } from '@/lib/server/session';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  try {
    const session = await requireSession(request, ['superadmin']);
    if (session instanceof Response) return session;
    return Response.json(await cachedShopAggregates(), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    console.error('[admin-umkm]', error);
    return Response.json({ error: 'Permintaan belum dapat diproses.' }, { status: 500, headers: NO_STORE });
  }
}
