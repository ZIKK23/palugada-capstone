import { refreshCatalog } from '@/lib/firestore/catalog-version';
import { deactivateCatalogItem, unlockCatalogItem } from '@/lib/server/admin-monitoring';
import { asRecord, MarketplaceError } from '@/lib/server/marketplace';
import { requireSession } from '@/lib/server/session';

// POST /api/admin/umkm/{id}/deactivate dan /api/admin/umkm/{id}/unlock
const ACTIONS = { deactivate: deactivateCatalogItem, unlock: unlockCatalogItem };
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: Request, { params }: { params: Promise<{ id: string; action: string }> }) {
  try {
    const session = await requireSession(request, ['superadmin']);
    if (session instanceof Response) return session;
    const { id, action } = await params;
    const run = ACTIONS[action as keyof typeof ACTIONS];
    if (!Object.hasOwn(ACTIONS, action) || !run) return Response.json({ error: 'Permintaan tidak ditemukan.' }, { status: 404, headers: NO_STORE });
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 8192) throw new MarketplaceError('Ukuran permintaan terlalu besar.', 413);
    let data: unknown;
    try { data = JSON.parse(raw); } catch { throw new MarketplaceError('Formulir tidak valid.'); }
    await run(session, id, asRecord(data));
    refreshCatalog();
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    console.error('[admin-umkm-action]', error);
    return Response.json({ error: 'Permintaan belum dapat diproses.' }, { status: 500, headers: NO_STORE });
  }
}
