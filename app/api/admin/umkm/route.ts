import { MarketplaceError } from '@/lib/server/marketplace';
import { shopAggregates } from '@/lib/server/admin-monitoring';
import { requireSession } from '@/lib/server/session';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  try {
    const session = await requireSession(request, ['superadmin']);
    if (session instanceof Response) return session;
    return Response.json(await shopAggregates(), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    console.error('[admin-umkm]', error);
    return Response.json({ error: 'Permintaan belum dapat diproses.' }, { status: 500, headers: NO_STORE });
  }
}
