import 'server-only';

import { FieldValue, type DocumentData, type DocumentReference, type DocumentSnapshot, type Transaction } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './admin';
import { generateSlug } from '@/lib/firestore/types';

// ============================================================
// Keputusan pengajuan seller (Fase 2). HANYA dipanggil dari endpoint
// superadmin. Semua perubahan dalam satu transaksi; aman diulang.
// ============================================================

export class DecisionError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}

// ---------- Aturan satu seller satu toko (dipakai approve dan undangan pemilik) ----------

/** Akun harus pelanggan dan belum punya toko. */
export function assertSellerCandidate(user: DocumentData | undefined) {
  if (!user) throw new DecisionError('Akun tidak ditemukan.', 404);
  if (user.role !== 'pelanggan') throw new DecisionError(`Akun berrole "${user.role}", hanya pelanggan yang bisa menjadi seller.`);
  if (user.business_id) throw new DecisionError('Akun ini sudah punya toko. Satu seller hanya boleh satu toko.');
}

/** Toko lama harus ada dan belum punya pemilik. */
export function assertUnownedBusiness(snap: DocumentSnapshot) {
  if (!snap.exists) throw new DecisionError('Toko yang dipilih tidak ditemukan.', 404);
  if (snap.get('owner_uid')) throw new DecisionError('Toko yang dipilih sudah punya pemilik.');
  if (snap.get('deletedAt')) throw new DecisionError('Toko yang dipilih sudah dihapus.');
}

/** Tulis kepemilikan (dalam transaksi, setelah semua tx.get). Data toko lain tidak diubah. */
export function writeOwnership(tx: Transaction, userRef: DocumentReference, businessRef: DocumentReference, uid: string, linkExisting: boolean) {
  const now = FieldValue.serverTimestamp();
  if (linkExisting) tx.update(businessRef, { owner_uid: uid, updatedAt: now });
  tx.update(userRef, { role: 'seller', business_id: businessRef.id, updatedAt: now });
}

/** Pulihkan claims seller yang tertinggal (misalnya sinkron gagal setelah transaksi). */
export async function healSellerClaims(uid: string): Promise<boolean> {
  const snap = await adminDb().collection('users').doc(uid).get();
  const businessId = snap.get('business_id');
  if (snap.get('role') !== 'seller' || typeof businessId !== 'string' || !businessId) return false;
  const claims = (await adminAuth().getUser(uid)).customClaims ?? {};
  if (claims.role === 'seller' && claims.business_id === businessId) return false;
  await syncSellerClaims(uid, businessId);
  return true;
}

/** Samakan custom claims dengan users/{uid}. Dipanggil ulang saat approve diulang. */
export async function syncSellerClaims(uid: string, businessId: string) {
  const user = await adminAuth().getUser(uid);
  await adminAuth().setCustomUserClaims(uid, {
    ...(user.customClaims ?? {}),
    role: 'seller',
    business_id: businessId,
  });
}

export async function approveApplication(
  uid: string,
  actorUid: string,
  linkBusinessId: string | null,
): Promise<{ businessId: string; alreadyApproved: boolean }> {
  const db = adminDb();
  const appRef = db.collection('seller_applications').doc(uid);
  const userRef = db.collection('users').doc(uid);

  const result = await db.runTransaction(async (tx) => {
    const [appSnap, userSnap] = await Promise.all([tx.get(appRef), tx.get(userRef)]);
    if (!appSnap.exists) throw new DecisionError('Pengajuan tidak ditemukan.', 404);
    const app = appSnap.data()!;

    // Diulang setelah berhasil: tidak membuat toko kedua.
    if (app.status === 'disetujui' && app.business_id) {
      return { businessId: app.business_id as string, alreadyApproved: true };
    }
    if (app.status !== 'menunggu') throw new DecisionError('Pengajuan ini tidak sedang menunggu keputusan.');
    if (!userSnap.exists) throw new DecisionError('Akun pemohon tidak ditemukan.', 404);

    const user = userSnap.data()!;
    assertSellerCandidate(user);

    let businessRef;
    if (linkBusinessId) {
      businessRef = db.collection('bisnis').doc(linkBusinessId);
      assertUnownedBusiness(await tx.get(businessRef));
    } else {
      businessRef = db.collection('bisnis').doc();
      tx.set(businessRef, {
        business_name: app.business_name,
        business_phone: app.business_phone,
        business_address: app.business_address,
        business_logo_url: app.business_logo_url,
        business_description: null,
        slug: generateSlug(app.business_name),
        marketplace: null,
        area_name: app.area_name ?? null,
        latitude: null,
        longitude: null,
        owner_name: user.displayName ?? null,
        owner_uid: uid,
        is_active: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        deletedAt: null,
      });
    }

    const now = FieldValue.serverTimestamp();
    tx.update(appRef, {
      status: 'disetujui',
      business_id: businessRef.id,
      decision_note: null,
      can_reapply: false,
      decidedAt: now,
      decidedBy: actorUid,
    });
    writeOwnership(tx, userRef, businessRef, uid, Boolean(linkBusinessId));
    tx.set(db.collection('audit_logs').doc(), {
      action: 'seller_application.approve',
      actor_uid: actorUid,
      target: `seller_applications/${uid}`,
      business_id: businessRef.id,
      linked_existing: Boolean(linkBusinessId),
      createdAt: now,
    });
    return { businessId: businessRef.id, alreadyApproved: false };
  });

  // Claims di luar transaksi: bila gagal, mengulang approve akan menyamakannya lagi.
  await syncSellerClaims(uid, result.businessId);
  return result;
}

export async function rejectApplication(uid: string, actorUid: string, note: string, canReapply: boolean) {
  const db = adminDb();
  const appRef = db.collection('seller_applications').doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(appRef);
    if (!snap.exists) throw new DecisionError('Pengajuan tidak ditemukan.', 404);
    if (snap.get('status') !== 'menunggu') throw new DecisionError('Pengajuan ini tidak sedang menunggu keputusan.');

    const now = FieldValue.serverTimestamp();
    tx.update(appRef, {
      status: 'ditolak',
      decision_note: note,
      can_reapply: canReapply,
      business_id: null,
      decidedAt: now,
      decidedBy: actorUid,
    });
    tx.set(db.collection('audit_logs').doc(), {
      action: 'seller_application.reject',
      actor_uid: actorUid,
      target: `seller_applications/${uid}`,
      note,
      can_reapply: canReapply,
      createdAt: now,
    });
  });
}
