import { requireSession } from '@/lib/server/session';
import { DecisionError, rejectApplication } from '@/lib/server/seller-applications';

// POST /api/admin/seller-applications/{uid}/reject
// body: { note: string (wajib, min 5 karakter), can_reapply: boolean }
export async function POST(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const session = await requireSession(request, ['superadmin']);
  if (session instanceof Response) return session;

  const { uid } = await params;
  const body = await request.json().catch(() => ({}));
  const note = typeof body?.note === 'string' ? body.note.trim() : '';
  if (note.length < 5 || note.length > 500) {
    return Response.json({ error: 'Alasan penolakan wajib diisi (5–500 karakter).' }, { status: 400 });
  }
  if (typeof body?.can_reapply !== 'boolean') {
    return Response.json({ error: 'can_reapply wajib boolean.' }, { status: 400 });
  }

  try {
    await rejectApplication(uid, session.uid, note, body.can_reapply);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof DecisionError) return Response.json({ error: err.message }, { status: err.status });
    console.error('[reject seller]', err);
    return Response.json({ error: 'Gagal menolak pengajuan.' }, { status: 500 });
  }
}
