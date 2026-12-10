import { MarketplaceError } from '@/lib/server/marketplace';
import { cachedPlatformMetrics } from '@/lib/server/admin-monitoring';
import { cachedAdminOperations } from '@/lib/server/admin-operations';
import { requireSession } from '@/lib/server/session';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  try {
    const session = await requireSession(request, ['superadmin']);
    if (session instanceof Response) return session;
    const params = new URL(request.url).searchParams;
    if (params.get('view') === 'operations') {
      return Response.json(await cachedAdminOperations(), { headers: NO_STORE });
    }
    const days = Number(params.get('days') ?? 30);
    return Response.json(await cachedPlatformMetrics(days), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    console.error('[admin-monitoring]', error);
    return Response.json({ error: 'Permintaan belum dapat diproses.' }, { status: 500, headers: NO_STORE });
  }
}
