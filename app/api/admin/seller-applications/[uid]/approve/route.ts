import { refreshCatalog } from '@/lib/firestore/catalog-version';
import { requireSession } from '@/lib/server/session';
import { approveApplication, DecisionError } from '@/lib/server/seller-applications';

// POST /api/admin/seller-applications/{uid}/approve
// body: { link_business_id?: string }  — kosong = buat toko baru dari data pengajuan
export async function POST(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const session = await requireSession(request, ['superadmin']);
  if (session instanceof Response) return session;

  const { uid } = await params;
  const body = await request.json().catch(() => ({}));
  const link = typeof body?.link_business_id === 'string' && body.link_business_id.trim()
    ? body.link_business_id.trim()
    : null;

  try {
    const result = await approveApplication(uid, session.uid, link);
    // Toko baru atau pemilik baru: katalog publik dan agregat /admin/umkm perlu dimuat ulang.
    refreshCatalog();
    return Response.json({ ok: true, business_id: result.businessId, already_approved: result.alreadyApproved });
  } catch (err) {
    if (err instanceof DecisionError) return Response.json({ error: err.message }, { status: err.status });
    console.error('[approve seller]', err);
    return Response.json({ error: 'Gagal menyetujui pengajuan.' }, { status: 500 });
  }
}
