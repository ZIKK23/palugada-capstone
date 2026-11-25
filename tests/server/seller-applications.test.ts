// Tes keputusan pengajuan seller (lib/server/seller-applications.ts) terhadap
// Firestore + Auth Emulator. Jalankan: npm run test:server
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-palugada';
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Tes ini wajib jalan di emulator (npm run test:server).');
}

const app = initializeApp({ projectId: PROJECT }, 'test-server');
const db = getFirestore(app);
const auth = getAuth(app);

vi.mock('@/lib/server/admin', () => ({ adminDb: () => db, adminAuth: () => auth }));
const { approveApplication, rejectApplication, DecisionError } = await import('@/lib/server/seller-applications');

const SUPER = 'uid-super';
const BUYER = 'uid-buyer';
const OTHER = 'uid-other';

const pending = {
  business_name: 'Warung Budi',
  business_phone: '081234567890',
  business_address: 'Jl. Banjarsari No. 1',
  area_name: 'CIBODAS',
  business_logo_url: 'data:image/webp;base64,UklGRg==',
  status: 'menunggu',
  submittedAt: new Date(),
};

async function clearAll() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

beforeEach(async () => {
  await clearAll();
  for (const uid of [BUYER, OTHER]) {
    await auth.createUser({ uid, email: `${uid}@x.id` });
    await db.doc(`users/${uid}`).set({ email: `${uid}@x.id`, role: 'pelanggan', business_id: null, displayName: 'Budi' });
    await db.doc(`seller_applications/${uid}`).set(pending);
  }
  await db.doc('bisnis/umkm-lama').set({ business_name: 'UMKM Lama', owner_uid: null, is_active: true });
  await db.doc('bisnis/umkm-milik').set({ business_name: 'Sudah Dimiliki', owner_uid: 'uid-x', is_active: true });
});

afterAll(async () => {
  await deleteApp(app);
});

const audits = async () => (await db.collection('audit_logs').get()).docs.map((d) => d.data());

describe('approve: toko baru', () => {
  it('membuat satu toko aktif, role seller, claims, dan audit', async () => {
    const r = await approveApplication(BUYER, SUPER, null);
    const biz = (await db.doc(`bisnis/${r.businessId}`).get()).data()!;
    expect(biz).toMatchObject({ area_name: 'CIBODAS', business_name: 'Warung Budi', business_phone: '081234567890', owner_uid: BUYER, is_active: true, slug: 'warung-budi' });

    expect((await db.doc(`users/${BUYER}`).get()).data()).toMatchObject({ role: 'seller', business_id: r.businessId });
    expect((await db.doc(`seller_applications/${BUYER}`).get()).data()).toMatchObject({ status: 'disetujui', business_id: r.businessId, decidedBy: SUPER });
    expect((await auth.getUser(BUYER)).customClaims).toEqual({ role: 'seller', business_id: r.businessId });

    const a = await audits();
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ action: 'seller_application.approve', actor_uid: SUPER, business_id: r.businessId });
  });

  it('diulang tidak membuat toko kedua (berurutan maupun bersamaan)', async () => {
    const results = await Promise.all([
      approveApplication(BUYER, SUPER, null),
      approveApplication(BUYER, SUPER, null),
    ]);
    const again = await approveApplication(BUYER, SUPER, null);
    expect(new Set([...results, again].map((r) => r.businessId)).size).toBe(1);
    expect(again.alreadyApproved).toBe(true);

    const owned = await db.collection('bisnis').where('owner_uid', '==', BUYER).get();
    expect(owned.size).toBe(1);
    expect(await audits()).toHaveLength(1);
  });

  it('mengisi ulang claims bila sempat gagal setelah transaksi', async () => {
    const r = await approveApplication(BUYER, SUPER, null);
    await auth.setCustomUserClaims(BUYER, { role: 'pelanggan' });
    await approveApplication(BUYER, SUPER, null);
    expect((await auth.getUser(BUYER)).customClaims).toEqual({ role: 'seller', business_id: r.businessId });
  });
});

describe('approve: tautkan UMKM lama', () => {
  it('mengisi owner_uid toko lama tanpa membuat toko baru', async () => {
    const before = (await db.collection('bisnis').get()).size;
    const r = await approveApplication(BUYER, SUPER, 'umkm-lama');
    expect(r.businessId).toBe('umkm-lama');
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBe(BUYER);
    expect((await db.collection('bisnis').get()).size).toBe(before);
  });

  it('menolak toko yang sudah punya pemilik atau tidak ada', async () => {
    await expect(approveApplication(BUYER, SUPER, 'umkm-milik')).rejects.toThrow(/sudah punya pemilik/);
    await expect(approveApplication(BUYER, SUPER, 'tidak-ada')).rejects.toBeInstanceOf(DecisionError);
    expect((await db.doc(`users/${BUYER}`).get()).get('role')).toBe('pelanggan');
    expect((await db.doc(`seller_applications/${BUYER}`).get()).get('status')).toBe('menunggu');
  });

  it('dua akun berebut UMKM lama yang sama: hanya satu yang berhasil', async () => {
    const out = await Promise.allSettled([
      approveApplication(BUYER, SUPER, 'umkm-lama'),
      approveApplication(OTHER, SUPER, 'umkm-lama'),
    ]);
    expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const owner = (await db.doc('bisnis/umkm-lama').get()).get('owner_uid');
    const loser = owner === BUYER ? OTHER : BUYER;
    expect((await db.doc(`users/${loser}`).get()).get('role')).toBe('pelanggan');
  });
});

describe('approve: satu seller satu toko', () => {
  it('menolak akun yang sudah punya toko', async () => {
    await db.doc(`users/${BUYER}`).update({ business_id: 'toko-lain' });
    await expect(approveApplication(BUYER, SUPER, null)).rejects.toThrow(/sudah punya toko/);
    expect((await db.collection('bisnis').where('owner_uid', '==', BUYER).get()).size).toBe(0);
  });
  it('menolak akun non-pelanggan', async () => {
    await db.doc(`users/${BUYER}`).update({ role: 'superadmin' });
    await expect(approveApplication(BUYER, SUPER, null)).rejects.toBeInstanceOf(DecisionError);
  });
  it('menolak pengajuan yang tidak menunggu', async () => {
    await db.doc(`seller_applications/${BUYER}`).update({ status: 'ditolak' });
    await expect(approveApplication(BUYER, SUPER, null)).rejects.toThrow(/tidak sedang menunggu/);
  });
});

describe('reject', () => {
  it('menyimpan alasan, izin ajukan ulang, dan audit; role tetap pelanggan', async () => {
    await rejectApplication(BUYER, SUPER, 'Logo tidak jelas', true);
    expect((await db.doc(`seller_applications/${BUYER}`).get()).data()).toMatchObject({
      status: 'ditolak', decision_note: 'Logo tidak jelas', can_reapply: true, decidedBy: SUPER,
    });
    expect((await db.doc(`users/${BUYER}`).get()).get('role')).toBe('pelanggan');
    expect((await audits())[0]).toMatchObject({ action: 'seller_application.reject', can_reapply: true });
  });
  it('tidak bisa menolak yang sudah disetujui', async () => {
    await approveApplication(BUYER, SUPER, null);
    await expect(rejectApplication(BUYER, SUPER, 'Telat', false)).rejects.toThrow(/tidak sedang menunggu/);
    expect((await db.doc(`users/${BUYER}`).get()).get('role')).toBe('seller');
  });
});
