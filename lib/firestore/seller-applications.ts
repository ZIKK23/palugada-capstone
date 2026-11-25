import { db,
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  Timestamp,
} from '@/lib/firestore/client';
import { accountFetch } from '@/lib/account/client';
import type { SellerApplication } from './types';

// ============================================================
// Pengajuan seller (Fase 2). Browser hanya mengirim/ajukan ulang;
// keputusan lewat endpoint server /api/admin/seller-applications/...
// ============================================================

const COLLECTION = 'seller_applications';

export interface ApplicationInput {
  business_name: string;
  business_phone: string;
  business_address: string;
  area_name: string;
  business_logo_url: string;
}

const toDate = (v: unknown) => (v instanceof Timestamp ? v.toDate() : null);

function toApplication(uid: string, d: Record<string, unknown>): SellerApplication {
  return {
    uid,
    business_name: (d.business_name as string) ?? '',
    business_phone: (d.business_phone as string) ?? '',
    business_address: (d.business_address as string) ?? '',
    area_name: (d.area_name as string) ?? '',
    business_logo_url: (d.business_logo_url as string) ?? '',
    status: (d.status as SellerApplication['status']) ?? 'menunggu',
    decision_note: (d.decision_note as string) ?? null,
    can_reapply: d.can_reapply === true,
    business_id: (d.business_id as string) ?? null,
    submittedAt: toDate(d.submittedAt),
    decidedAt: toDate(d.decidedAt),
    decidedBy: (d.decidedBy as string) ?? null,
  };
}

/** Normalisasi nomor: buang spasi/tanda hubung, +62 → 62. */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s-]/g, '').replace(/^\+/, '');
}
export const PHONE_PATTERN = /^(08|62)[0-9]{8,13}$/;

export async function getMyApplication(uid: string): Promise<SellerApplication | null> {
  const snap = await getDoc(doc(db, COLLECTION, uid));
  const data = snap.data();
  return data ? toApplication(uid, data) : null;
}

/** Kirim pengajuan baru, atau ajukan ulang bila sebelumnya ditolak (dan diizinkan). */
export async function submitApplication(uid: string, input: ApplicationInput, isResubmit: boolean) {
  const data = { ...input, status: 'menunggu', submittedAt: serverTimestamp() };
  if (isResubmit) await updateDoc(doc(db, COLLECTION, uid), data);
  else await setDoc(doc(db, COLLECTION, uid), data);
}

export async function getAllApplications(): Promise<SellerApplication[]> {
  const snap = await getDocs(collection(db, COLLECTION));
  return snap.docs
    .map((d) => toApplication(d.id, d.data()))
    .sort((a, b) => (b.submittedAt?.getTime() ?? 0) - (a.submittedAt?.getTime() ?? 0));
}

async function callDecision(uid: string, action: 'approve' | 'reject', body: object) {
  const res = await accountFetch(`/api/admin/seller-applications/${encodeURIComponent(uid)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Gagal (${res.status})`);
  return json;
}

export const approveApplication = (uid: string, linkBusinessId: string | null) =>
  callDecision(uid, 'approve', { link_business_id: linkBusinessId });

export const rejectApplication = (uid: string, note: string, canReapply: boolean) =>
  callDecision(uid, 'reject', { note, can_reapply: canReapply });
