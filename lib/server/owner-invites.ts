import 'server-only';

import { FieldValue, Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './admin';
import {
  assertSellerCandidate,
  assertUnownedBusiness,
  DecisionError,
  syncSellerClaims,
  writeOwnership,
} from './seller-applications';

// ============================================================
// Fase 8a: superadmin menetapkan penjual untuk UMKM lama (owner_uid == null).
// Dua langkah: superadmin mengonfirmasi (undangan), pemilik akun menerima.
// owner_invites/{businessId}: satu undangan aktif per toko. Server saja.
// ============================================================

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
export const validBusinessId = (id: string) => ID_PATTERN.test(id);
const UNVERIFIED = 'Email akun ini belum diverifikasi. Minta pemilik akun memverifikasi email dari halaman Profil.';

export type InviteStatus = 'menunggu' | 'diterima' | 'ditolak' | 'dibatalkan' | 'kedaluwarsa';

export interface InviteView {
  business_id: string;
  business_name: string;
  uid: string;
  email: string;
  status: InviteStatus;
  expires_at: string | null;
  created_at: string | null;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
const iso = (value: unknown) => (value instanceof Timestamp ? value.toDate().toISOString() : null);
const expired = (invite: DocumentData, now = Date.now()) =>
  !(invite.expiresAt instanceof Timestamp) || invite.expiresAt.toMillis() <= now;

function toView(id: string, d: DocumentData): InviteView {
  const status = d.status === 'menunggu' && expired(d) ? 'kedaluwarsa' : (d.status as InviteStatus);
  return {
    business_id: id,
    business_name: (d.business_name as string) ?? '',
    uid: d.uid as string,
    email: d.email as string,
    status,
    expires_at: iso(d.expiresAt),
    created_at: iso(d.createdAt),
  };
}

async function findAccount(email: string) {
  const clean = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new DecisionError('Format email tidak valid.', 400);
  try {
    return await adminAuth().getUserByEmail(clean);
  } catch (err) {
    if ((err as { code?: string }).code === 'auth/user-not-found') {
      throw new DecisionError('Tidak ada akun terdaftar dengan email ini.', 404);
    }
    throw err;
  }
}

function assertNoPendingApplication(app: DocumentData | undefined) {
  if (app?.status === 'menunggu') {
    throw new DecisionError('Akun ini punya pengajuan seller yang masih menunggu. Putuskan lewat menu Pengajuan.');
  }
}

/** Langkah 1: pratinjau akun. Tidak mengubah data apa pun. */
export async function previewOwner(email: string) {
  const account = await findAccount(email);
  const db = adminDb();
  const [userSnap, appSnap] = await db.getAll(
    db.collection('users').doc(account.uid),
    db.collection('seller_applications').doc(account.uid),
  );
  const user = userSnap.data();
  const problems: string[] = [];
  if (!account.emailVerified) problems.push(UNVERIFIED);
  try { assertSellerCandidate(user); } catch (err) { problems.push((err as Error).message); }
  try { assertNoPendingApplication(appSnap.data()); } catch (err) { problems.push((err as Error).message); }
  return {
    uid: account.uid,
    email: account.email ?? normalizeEmail(email),
    // Nama dan email dari Auth, bukan dari users/{uid} yang bisa diubah pemilik akun.
    display_name: account.displayName ?? null,
    providers: account.providerData.map((p) => p.providerId),
    created_at: account.metadata.creationTime ? new Date(account.metadata.creationTime).toISOString() : null,
    role: (user?.role as string | undefined) ?? null,
    eligible: problems.length === 0,
    problems,
  };
}

/** Langkah 2: superadmin mengonfirmasi dengan mengetik ulang nama toko. Toko tetap tanpa pemilik. */
export async function createInvite(actorUid: string, businessId: string, email: string, confirmName: string, previewedUid: string) {
  if (!validBusinessId(businessId)) throw new DecisionError('Toko tidak valid.', 400);
  const account = await findAccount(email);
  // Harus akun yang sama dengan yang dilihat superadmin saat pratinjau.
  if (!previewedUid || account.uid !== previewedUid) throw new DecisionError('Akun untuk email ini berubah. Periksa ulang akun.', 409);
  if (!account.emailVerified) throw new DecisionError(UNVERIFIED);
  const db = adminDb();
  const businessRef = db.collection('bisnis').doc(businessId);
  const inviteRef = db.collection('owner_invites').doc(businessId);
  const userRef = db.collection('users').doc(account.uid);
  const appRef = db.collection('seller_applications').doc(account.uid);

  return db.runTransaction(async (tx) => {
    const [bizSnap, inviteSnap, userSnap, appSnap] = await Promise.all([
      tx.get(businessRef), tx.get(inviteRef), tx.get(userRef), tx.get(appRef),
    ]);
    assertUnownedBusiness(bizSnap);
    const businessName = (bizSnap.get('business_name') as string) ?? '';
    if (normalizeName(confirmName) !== normalizeName(businessName)) {
      throw new DecisionError('Nama toko yang diketik tidak sama.', 400);
    }
    assertSellerCandidate(userSnap.data());
    assertNoPendingApplication(appSnap.data());

    const now = FieldValue.serverTimestamp();
    const previous = inviteSnap.data();
    if (previous?.status === 'menunggu') {
      if (!expired(previous)) throw new DecisionError('Toko ini sudah punya undangan aktif. Batalkan dulu bila ingin mengganti.');
      tx.set(db.collection('audit_logs').doc(), {
        action: 'owner_invite.expire', actor_uid: actorUid, target: `owner_invites/${businessId}`,
        business_id: businessId, invitee_uid: previous.uid, createdAt: now,
      });
    }

    const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_TTL_MS);
    tx.set(inviteRef, {
      business_id: businessId,
      business_name: businessName,
      uid: account.uid,
      email: account.email ?? normalizeEmail(email),
      status: 'menunggu',
      invited_by: actorUid,
      createdAt: now,
      expiresAt,
      decidedAt: null,
      decided_by: null,
    });
    tx.set(db.collection('audit_logs').doc(), {
      action: 'owner_invite.create', actor_uid: actorUid, target: `owner_invites/${businessId}`,
      business_id: businessId, invitee_uid: account.uid, createdAt: now,
    });
    return { business_id: businessId, uid: account.uid, expires_at: expiresAt.toDate().toISOString() };
  });
}

/** Superadmin membatalkan undangan yang belum diterima. */
export async function cancelInvite(actorUid: string, businessId: string) {
  if (!validBusinessId(businessId)) throw new DecisionError('Toko tidak valid.', 400);
  const db = adminDb();
  const inviteRef = db.collection('owner_invites').doc(businessId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(inviteRef);
    if (!snap.exists) throw new DecisionError('Undangan tidak ditemukan.', 404);
    if (snap.get('status') !== 'menunggu') throw new DecisionError('Undangan ini sudah tidak menunggu.');
    const now = FieldValue.serverTimestamp();
    tx.update(inviteRef, { status: 'dibatalkan', decidedAt: now, decided_by: actorUid });
    tx.set(db.collection('audit_logs').doc(), {
      action: 'owner_invite.cancel', actor_uid: actorUid, target: `owner_invites/${businessId}`,
      business_id: businessId, invitee_uid: snap.get('uid'), createdAt: now,
    });
  });
}

/** Untuk /admin/umkm: undangan per toko dan email pemilik toko yang sudah bertuan. */
export async function adminInviteOverview() {
  const db = adminDb();
  const [invites, owned] = await Promise.all([
    db.collection('owner_invites').where('status', '==', 'menunggu').get(),
    db.collection('bisnis').where('owner_uid', '!=', null).select('owner_uid').get(),
  ]);
  const ownerUids = [...new Set(owned.docs.map((d) => d.get('owner_uid') as string).filter(Boolean))];
  // Email dari Auth (bukan users/{uid}, yang bisa diubah pemilik akun). getUsers maks. 100 per panggilan.
  const emailByUid = new Map<string, string | null>();
  for (let i = 0; i < ownerUids.length; i += 100) {
    const { users } = await adminAuth().getUsers(ownerUids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const u of users) emailByUid.set(u.uid, u.email ?? null);
  }
  return {
    invites: invites.docs.map((d) => toView(d.id, d.data())),
    owners: Object.fromEntries(owned.docs.map((d) => [d.id, emailByUid.get(d.get('owner_uid')) ?? null])),
  };
}

/** Undangan yang menunggu jawaban akun ini (kartu di Profil). */
export async function myInvites(uid: string) {
  const snap = await adminDb().collection('owner_invites').where('uid', '==', uid).where('status', '==', 'menunggu').get();
  return snap.docs.map((d) => toView(d.id, d.data())).filter((v) => v.status === 'menunggu');
}

/** Langkah 3: pemilik akun menerima atau menolak. Hanya penerima undangan yang bisa. */
export async function respondInvite(uid: string, businessId: string, accept: boolean) {
  if (!validBusinessId(businessId)) throw new DecisionError('Undangan tidak ditemukan.', 404);
  // Dicek ulang saat menerima: email masih terverifikasi dan masih email yang diundang.
  const account = accept ? await adminAuth().getUser(uid) : null;
  const db = adminDb();
  const inviteRef = db.collection('owner_invites').doc(businessId);
  const businessRef = db.collection('bisnis').doc(businessId);
  const userRef = db.collection('users').doc(uid);
  const appRef = db.collection('seller_applications').doc(uid);

  const result = await db.runTransaction(async (tx) => {
    const [inviteSnap, bizSnap, userSnap, appSnap] = await Promise.all([
      tx.get(inviteRef), tx.get(businessRef), tx.get(userRef), tx.get(appRef),
    ]);
    const invite = inviteSnap.data();
    // Undangan orang lain diperlakukan seperti tidak ada.
    if (!invite || invite.uid !== uid) throw new DecisionError('Undangan tidak ditemukan.', 404);

    // Diulang setelah berhasil: tidak menulis apa pun lagi.
    if (accept && invite.status === 'diterima' && userSnap.get('business_id') === businessId) {
      return { outcome: 'accepted' as const, alreadyAccepted: true };
    }
    if (invite.status !== 'menunggu') throw new DecisionError('Undangan ini sudah tidak berlaku.');

    const now = FieldValue.serverTimestamp();
    if (expired(invite)) {
      tx.update(inviteRef, { status: 'kedaluwarsa', decidedAt: now, decided_by: uid });
      tx.set(db.collection('audit_logs').doc(), {
        action: 'owner_invite.expire', actor_uid: uid, target: `owner_invites/${businessId}`,
        business_id: businessId, invitee_uid: uid, createdAt: now,
      });
      return { outcome: 'expired' as const, alreadyAccepted: false };
    }

    if (!accept) {
      tx.update(inviteRef, { status: 'ditolak', decidedAt: now, decided_by: uid });
      tx.set(db.collection('audit_logs').doc(), {
        action: 'owner_invite.reject', actor_uid: uid, target: `owner_invites/${businessId}`,
        business_id: businessId, invitee_uid: uid, createdAt: now,
      });
      return { outcome: 'rejected' as const, alreadyAccepted: false };
    }

    if (!account?.emailVerified || normalizeEmail(account.email ?? '') !== invite.email) {
      throw new DecisionError('Email akun harus terverifikasi dan sama dengan email yang diundang.', 403);
    }
    assertSellerCandidate(userSnap.data());
    assertNoPendingApplication(appSnap.data());
    assertUnownedBusiness(bizSnap);

    writeOwnership(tx, userRef, businessRef, uid, true);
    tx.update(inviteRef, { status: 'diterima', decidedAt: now, decided_by: uid });
    tx.set(db.collection('audit_logs').doc(), {
      action: 'business.assign_owner', actor_uid: uid, target: `bisnis/${businessId}`,
      business_id: businessId, owner_uid: uid, invited_by: invite.invited_by ?? null,
      via: `owner_invites/${businessId}`, createdAt: now,
    });
    return { outcome: 'accepted' as const, alreadyAccepted: false };
  });

  if (result.outcome === 'expired') throw new DecisionError('Undangan sudah kedaluwarsa. Minta superadmin mengirim ulang.', 410);
  // Claims di luar transaksi: bila gagal, menerima ulang akan menyamakannya lagi.
  if (result.outcome === 'accepted') await syncSellerClaims(uid, businessId);
  return result;
}
