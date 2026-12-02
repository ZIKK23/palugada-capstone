import { refreshCatalog } from '@/lib/firestore/catalog-version';
import { requireSession } from '@/lib/server/session';
import { DecisionError, healSellerClaims } from '@/lib/server/seller-applications';
import { myInvites, respondInvite, validBusinessId } from '@/lib/server/owner-invites';

// Fase 8a: undangan mengelola toko untuk akun yang sedang login.
// GET  -> { invites, claims_synced }  (seller: pulihkan claims yang tertinggal)
// POST { business_id, action: 'accept' | 'reject' }

export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  try {
    if (session.role === 'seller') {
      return Response.json({ invites: [], claims_synced: await healSellerClaims(session.uid) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    return Response.json({ invites: await myInvites(session.uid), claims_synced: false }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[owner-invites] mine', err);
    return Response.json({ error: 'Gagal memuat undangan.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const body = await request.json().catch(() => ({}));
  const businessId = typeof body?.business_id === 'string' ? body.business_id.trim().slice(0, 200) : '';
  const action = body?.action;
  if (!validBusinessId(businessId) || (action !== 'accept' && action !== 'reject')) {
    return Response.json({ error: 'Permintaan tidak valid.' }, { status: 400 });
  }
  try {
    const result = await respondInvite(session.uid, businessId, action === 'accept');
    // Pemilik baru mengubah kesiapan checkout toko di /admin/umkm.
    if (action === 'accept') refreshCatalog();
    return Response.json({ ok: true, outcome: result.outcome, business_id: businessId, already_accepted: result.alreadyAccepted });
  } catch (err) {
    if (err instanceof DecisionError) return Response.json({ error: err.message }, { status: err.status });
    console.error('[owner-invites] respond', err);
    return Response.json({ error: 'Gagal memproses undangan.' }, { status: 500 });
  }
}
