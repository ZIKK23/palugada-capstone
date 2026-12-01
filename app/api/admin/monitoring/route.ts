import { MarketplaceError } from '@/lib/server/marketplace';
import { platformMetrics } from '@/lib/server/admin-monitoring';
import { requireSession } from '@/lib/server/session';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  try {
    const session = await requireSession(request, ['superadmin']);
    if (session instanceof Response) return session;
    const days = Number(new URL(request.url).searchParams.get('days') ?? 30);
    return Response.json(await platformMetrics(days), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    console.error('[admin-monitoring]', error);
    return Response.json({ error: 'Permintaan belum dapat diproses.' }, { status: 500, headers: NO_STORE });
  }
}
