import { MarketplaceError } from '@/lib/server/marketplace';
import { shopDetail } from '@/lib/server/admin-monitoring';
import { requireSession } from '@/lib/server/session';

// GET /api/admin/umkm/{id}: ringkasan toko, angka 30 hari, dan daftar produk/jasa tanpa stok atau harga modal.
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(request, ['superadmin']);
    if (session instanceof Response) return session;
    const { id } = await params;
    return Response.json(await shopDetail(id), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    console.error('[admin-umkm-detail]', error);
    return Response.json({ error: 'Permintaan belum dapat diproses.' }, { status: 500, headers: NO_STORE });
  }
}
