import 'server-only';

import { adminAuth, adminDb } from './admin';
import type { UserRole } from '@/lib/firestore/types';

// ============================================================
// Verifikasi sesi untuk endpoint server (app/api/...).
//
// Browser mengirim ID token Firebase di header:
//   Authorization: Bearer <await auth.currentUser.getIdToken()>
//
// Role diambil dari data server (users/{uid}), BUKAN dari isi request.
// Di Fase 1 sumbernya beralih ke custom claims.
// ============================================================

export interface Session {
  uid: string;
  email: string | null;
  role: UserRole | null;
}

export async function getSession(request: Request): Promise<Session | null> {
  const header = request.headers.get('authorization') ?? '';
  const match = header.match(/^Bearer (.+)$/);
  if (!match) return null;

  try {
    const decoded = await adminAuth().verifyIdToken(match[1]);
    const snap = await adminDb().collection('users').doc(decoded.uid).get();
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
      role: (snap.get('role') as UserRole | undefined) ?? null,
    };
  } catch {
    return null;
  }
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
  const session = await getSession(request);
  if (!session) {
    return Response.json({ error: 'Belum login atau sesi tidak valid.' }, { status: 401 });
  }
  if (roles && (!session.role || !roles.includes(session.role))) {
    return Response.json({ error: 'Akses ditolak.' }, { status: 403 });
  }
  return session;
}
