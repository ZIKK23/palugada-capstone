import { requireSession } from '@/lib/server/session';
import { DecisionError } from '@/lib/server/seller-applications';
import { adminInviteOverview, cancelInvite, createInvite, previewOwner, validBusinessId } from '@/lib/server/owner-invites';

// Fase 8a: tetapkan penjual untuk UMKM lama. Khusus superadmin.
// GET  -> { invites, owners }
// POST { action: 'preview', email }
//      { action: 'create', business_id, email, confirm_name, uid }  (uid dari pratinjau)
//      { action: 'cancel', business_id }

const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function failure(err: unknown, label: string) {
  if (err instanceof DecisionError) return Response.json({ error: err.message }, { status: err.status });
  console.error(`[owner-invites] ${label}`, err);
  return Response.json({ error: 'Gagal memproses undangan pemilik.' }, { status: 500 });
}

export async function GET(request: Request) {
  const session = await requireSession(request, ['superadmin']);
  if (session instanceof Response) return session;
  try {
    return Response.json(await adminInviteOverview(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return failure(err, 'overview');
  }
}

export async function POST(request: Request) {
  const session = await requireSession(request, ['superadmin']);
  if (session instanceof Response) return session;
  const body = await request.json().catch(() => ({}));
  const action = text(body?.action, 20);
  const businessId = text(body?.business_id);
  try {
    if (action === 'preview') return Response.json({ account: await previewOwner(text(body?.email)) });
    if (!validBusinessId(businessId)) return Response.json({ error: 'Toko belum dipilih.' }, { status: 400 });
    if (action === 'create') {
      const invite = await createInvite(session.uid, businessId, text(body?.email), text(body?.confirm_name), text(body?.uid, 128));
      return Response.json({ ok: true, invite });
    }
    if (action === 'cancel') {
      await cancelInvite(session.uid, businessId);
      return Response.json({ ok: true });
    }
    return Response.json({ error: 'Aksi tidak dikenal.' }, { status: 400 });
  } catch (err) {
    return failure(err, action);
  }
}
