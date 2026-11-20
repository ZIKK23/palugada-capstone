import 'server-only';

import { adminAuth, adminDb, prepareAdmin } from './admin';
import { ACCESS_COOKIE, sameOrigin } from '@/lib/edge/session';
import type { UserRole } from '@/lib/firestore/types';

// ============================================================
// Verifikasi sesi untuk endpoint server (app/api/...).
//
// Browser memakai cookie HttpOnly. HTTP Bearer tetap didukung untuk klien server.
// Role berasal dari dokumen users/{uid}.
// ============================================================

export interface Session {
  uid: string;
  email: string | null;
  role: UserRole | null;
}

export async function getSession(request: Request): Promise<Session | null> {
  const header = request.headers.get('authorization') ?? '';
  const match = header.match(/^Bearer (.+)$/);
  const cookie = request.headers.get('cookie')?.split(';').map(value=>value.trim())
    .find(value=>value.startsWith(ACCESS_COOKIE+'='))?.slice(ACCESS_COOKIE.length+1);
  if (!match && (!cookie || !sameOrigin(request))) return null;

  await prepareAdmin();
  const decoded = await adminAuth().verifyIdToken(match?.[1] ?? decodeURIComponent(cookie!)).catch(()=>null);
  if (!decoded) return null;
  const snap = await adminDb().collection('users').doc(decoded.uid).get();
  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    role: (snap.get('role') as UserRole | undefined) ?? null,
  };
}

/**
 * Pakai di Route Handler:
 *   const session = await requireSession(request, ['superadmin']);
 *   if (session instanceof Response) return session;
 */
export async function requireSession(
  request: Request,
  roles?: UserRole[],
): Promise<Session | Response> {
  let session: Session | null;
  try { session = await getSession(request); }
  catch { return Response.json({error:'Layanan akun belum tersedia.'},{status:503}); }
  if (!session) {
    return Response.json({ error: 'Belum login atau sesi tidak valid.' }, { status: 401 });
  }
  if (roles && (!session.role || !roles.includes(session.role))) {
    return Response.json({ error: 'Akses ditolak.' }, { status: 403 });
  }
  return session;
}
