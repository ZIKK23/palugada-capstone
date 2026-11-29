// Tes Fase 8a: tetapkan penjual untuk UMKM lama (lib/server/owner-invites.ts)
// terhadap Firestore + Auth Emulator. Jalankan: npm run test:server
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const PROJECT = 'demo-palugada';
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Tes ini wajib jalan di emulator (npm run test:server).');
}

const app = initializeApp({ projectId: PROJECT }, 'test-owner-invites');
const db = getFirestore(app);
const auth = getAuth(app);

vi.mock('@/lib/server/admin', () => ({ adminDb: () => db, adminAuth: () => auth }));
const invites = await import('@/lib/server/owner-invites');
const { DecisionError, healSellerClaims } = await import('@/lib/server/seller-applications');

const SUPER = 'uid-super';
const BUYER = 'uid-buyer';
const OTHER = 'uid-other';
const SELLER = 'uid-seller';

async function clearAll() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

const emailOf = (uid: string) => `${uid}@x.id`;

beforeEach(async () => {
  await clearAll();
  const people: [string, string, string | null][] = [
    [BUYER, 'pelanggan', null], [OTHER, 'pelanggan', null], [SELLER, 'seller', 'toko-seller'], [SUPER, 'superadmin', null],
  ];
  for (const [uid, role, businessId] of people) {
    await auth.createUser({ uid, email: emailOf(uid), displayName: `Nama ${uid}`, emailVerified: true });
    await db.doc(`users/${uid}`).set({ email: emailOf(uid), role, business_id: businessId, displayName: `Nama ${uid}` });
  }
  await db.doc('bisnis/umkm-lama').set({ business_name: 'Warung Lama', owner_uid: null, is_active: true, business_phone: '0812' });
  await db.doc('bisnis/umkm-lama-2').set({ business_name: 'Kios Kedua', owner_uid: null, is_active: true });
  await db.doc('bisnis/toko-seller').set({ business_name: 'Toko Seller', owner_uid: SELLER, is_active: true });
});

afterAll(async () => {
  await deleteApp(app);
});

const audits = async () => (await db.collection('audit_logs').get()).docs.map((d) => d.data());
const invite = async (id = 'umkm-lama') => (await db.doc(`owner_invites/${id}`).get()).data();
const uidOf = (email: string) => email.split('@')[0];
const send = (businessId = 'umkm-lama', email = emailOf(BUYER), name = 'Warung Lama') =>
  invites.createInvite(SUPER, businessId, email, name, uidOf(email.trim().toLowerCase()));

describe('pratinjau', () => {
  it('menampilkan akun tanpa mengubah data', async () => {
    const before = (await db.collection('owner_invites').get()).size;
    const p = await invites.previewOwner(` ${emailOf(BUYER).toUpperCase()} `);
    expect(p).toMatchObject({ uid: BUYER, email: emailOf(BUYER), display_name: `Nama ${BUYER}`, role: 'pelanggan', eligible: true });
    expect(p.created_at).toBeTruthy();
    expect((await db.collection('owner_invites').get()).size).toBe(before);
    expect(await audits()).toHaveLength(0);
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBeNull();
  });

  it('email tidak ditemukan', async () => {
    await expect(invites.previewOwner('tidak-ada@x.id')).rejects.toThrow(/Tidak ada akun/);
    await expect(send('umkm-lama', 'tidak-ada@x.id')).rejects.toBeInstanceOf(DecisionError);
  });

  it('nama dari Auth, bukan dari users/{uid} yang bisa diubah pemilik', async () => {
    await db.doc(`users/${BUYER}`).update({ displayName: 'Superadmin Resmi' });
    expect((await invites.previewOwner(emailOf(BUYER))).display_name).toBe(`Nama ${BUYER}`);
  });

  it('email belum terverifikasi ditandai tidak layak dan tidak bisa diundang', async () => {
    await auth.updateUser(BUYER, { emailVerified: false });
    const p = await invites.previewOwner(emailOf(BUYER));
    expect(p.eligible).toBe(false);
    expect(p.problems.join(' ')).toMatch(/belum diverifikasi/);
    await expect(send()).rejects.toThrow(/belum diverifikasi/);
    expect(await invite()).toBeUndefined();
  });

  it('akun seller atau superadmin ditandai tidak layak', async () => {
    expect((await invites.previewOwner(emailOf(SELLER))).eligible).toBe(false);
    expect((await invites.previewOwner(emailOf(SUPER))).eligible).toBe(false);
  });
});

describe('buat undangan', () => {
  it('toko tetap tanpa pemilik sampai diterima; audit tercatat', async () => {
    const r = await send('umkm-lama', emailOf(BUYER), '  warung   LAMA ');
    expect(r.uid).toBe(BUYER);
    expect(await invite()).toMatchObject({ uid: BUYER, email: emailOf(BUYER), status: 'menunggu', invited_by: SUPER, business_name: 'Warung Lama' });
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBeNull();
    expect((await db.doc(`users/${BUYER}`).get()).get('role')).toBe('pelanggan');
    expect((await audits()).map((a) => a.action)).toEqual(['owner_invite.create']);
  });

  it('harus akun yang sama dengan yang dipratinjau', async () => {
    await expect(invites.createInvite(SUPER, 'umkm-lama', emailOf(BUYER), 'Warung Lama', OTHER)).rejects.toThrow(/berubah/);
    await expect(invites.createInvite(SUPER, 'umkm-lama', emailOf(BUYER), 'Warung Lama', '')).rejects.toThrow(/berubah/);
    expect(await invite()).toBeUndefined();
  });

  it('toko yang sudah dihapus dan ID toko tidak valid ditolak', async () => {
    await db.doc('bisnis/umkm-lama').update({ deletedAt: new Date() });
    await expect(send()).rejects.toThrow(/sudah dihapus/);
    await expect(send('bisnis/umkm-lama-2')).rejects.toMatchObject({ status: 400 });
    await expect(invites.respondInvite(BUYER, 'a/b', true)).rejects.toMatchObject({ status: 404 });
  });

  it('nama toko yang diketik harus sama', async () => {
    await expect(send('umkm-lama', emailOf(BUYER), 'Warung Baru')).rejects.toThrow(/tidak sama/);
    expect(await invite()).toBeUndefined();
  });

  it('akun sudah seller atau superadmin ditolak', async () => {
    await expect(send('umkm-lama', emailOf(SELLER))).rejects.toThrow(/hanya pelanggan/);
    await expect(send('umkm-lama', emailOf(SUPER))).rejects.toThrow(/hanya pelanggan/);
  });

  it('toko yang sudah punya pemilik ditolak', async () => {
    await expect(send('toko-seller', emailOf(BUYER), 'Toko Seller')).rejects.toThrow(/sudah punya pemilik/);
  });

  it('akun dengan pengajuan menunggu ditolak', async () => {
    await db.doc(`seller_applications/${BUYER}`).set({ status: 'menunggu', business_name: 'X' });
    await expect(send()).rejects.toThrow(/Pengajuan/);
  });

  it('satu undangan aktif per toko (berurutan maupun bersamaan)', async () => {
    await send();
    await expect(send('umkm-lama', emailOf(OTHER))).rejects.toThrow(/undangan aktif/);
    await db.doc('owner_invites/umkm-lama-2').delete().catch(() => {});
    const out = await Promise.allSettled([send('umkm-lama-2', emailOf(BUYER), 'Kios Kedua'), send('umkm-lama-2', emailOf(OTHER), 'Kios Kedua')]);
    expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
  });

  it('undangan kedaluwarsa boleh diganti dan dicatat', async () => {
    await send();
    await db.doc('owner_invites/umkm-lama').update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    await send('umkm-lama', emailOf(OTHER));
    expect((await invite())!.uid).toBe(OTHER);
    expect((await audits()).map((a) => a.action).sort()).toEqual(['owner_invite.create', 'owner_invite.create', 'owner_invite.expire']);
  });
});

describe('batal', () => {
  it('batal lalu terima ditolak; toko tetap tanpa pemilik', async () => {
    await send();
    await invites.cancelInvite(SUPER, 'umkm-lama');
    expect((await invite())!.status).toBe('dibatalkan');
    await expect(invites.respondInvite(BUYER, 'umkm-lama', true)).rejects.toThrow(/tidak berlaku/);
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBeNull();
    expect((await audits()).map((a) => a.action)).toContain('owner_invite.cancel');
  });

  it('salah email bisa diperbaiki setelah dibatalkan', async () => {
    await send('umkm-lama', emailOf(OTHER));
    await invites.cancelInvite(SUPER, 'umkm-lama');
    await send();
    expect((await invite())!.uid).toBe(BUYER);
  });

  it('tidak bisa membatalkan undangan yang sudah diterima', async () => {
    await send();
    await invites.respondInvite(BUYER, 'umkm-lama', true);
    await expect(invites.cancelInvite(SUPER, 'umkm-lama')).rejects.toThrow(/tidak menunggu/);
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBe(BUYER);
  });
});

describe('terima', () => {
  it('menautkan toko, role seller, claims, dan audit; data toko lama tidak diubah', async () => {
    await send();
    const before = (await db.doc('bisnis/umkm-lama').get()).data()!;
    const r = await invites.respondInvite(BUYER, 'umkm-lama', true);
    expect(r).toMatchObject({ outcome: 'accepted', alreadyAccepted: false });

    const biz = (await db.doc('bisnis/umkm-lama').get()).data()!;
    expect(biz.owner_uid).toBe(BUYER);
    expect({ ...biz, owner_uid: null, updatedAt: undefined }).toEqual({ ...before, updatedAt: undefined });
    expect((await db.doc(`users/${BUYER}`).get()).data()).toMatchObject({ role: 'seller', business_id: 'umkm-lama' });
    expect((await auth.getUser(BUYER)).customClaims).toEqual({ role: 'seller', business_id: 'umkm-lama' });
    expect((await invite())!.status).toBe('diterima');
    const assign = (await audits()).find((a) => a.action === 'business.assign_owner');
    expect(assign).toMatchObject({ actor_uid: BUYER, business_id: 'umkm-lama', owner_uid: BUYER, invited_by: SUPER });
  });

  it('diulang tidak dobel dan menyamakan ulang claims', async () => {
    await send();
    await invites.respondInvite(BUYER, 'umkm-lama', true);
    await auth.setCustomUserClaims(BUYER, { role: 'pelanggan' });
    const again = await invites.respondInvite(BUYER, 'umkm-lama', true);
    expect(again.alreadyAccepted).toBe(true);
    expect((await auth.getUser(BUYER)).customClaims).toEqual({ role: 'seller', business_id: 'umkm-lama' });
    expect((await audits()).filter((a) => a.action === 'business.assign_owner')).toHaveLength(1);
  });

  it('kedaluwarsa ditolak dan dicatat', async () => {
    await send();
    await db.doc('owner_invites/umkm-lama').update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    await expect(invites.respondInvite(BUYER, 'umkm-lama', true)).rejects.toThrow(/kedaluwarsa/);
    expect((await invite())!.status).toBe('kedaluwarsa');
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBeNull();
    expect((await db.doc(`users/${BUYER}`).get()).get('role')).toBe('pelanggan');
    expect((await audits()).map((a) => a.action)).toContain('owner_invite.expire');
  });

  it('email diganti atau tidak lagi terverifikasi setelah diundang: terima ditolak', async () => {
    await send();
    await auth.updateUser(BUYER, { email: 'baru@x.id' });
    await expect(invites.respondInvite(BUYER, 'umkm-lama', true)).rejects.toMatchObject({ status: 403 });
    await auth.updateUser(BUYER, { email: emailOf(BUYER), emailVerified: false });
    await expect(invites.respondInvite(BUYER, 'umkm-lama', true)).rejects.toMatchObject({ status: 403 });
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBeNull();
    expect((await invite())!.status).toBe('menunggu');
    // Menolak tetap boleh.
    expect(await invites.respondInvite(BUYER, 'umkm-lama', false)).toMatchObject({ outcome: 'rejected' });
  });

  it('claims yang tertinggal setelah terima dipulihkan', async () => {
    await send();
    await invites.respondInvite(BUYER, 'umkm-lama', true);
    await auth.setCustomUserClaims(BUYER, null);
    expect(await healSellerClaims(BUYER)).toBe(true);
    expect((await auth.getUser(BUYER)).customClaims).toEqual({ role: 'seller', business_id: 'umkm-lama' });
    expect(await healSellerClaims(BUYER)).toBe(false);
    expect(await healSellerClaims(OTHER)).toBe(false);
  });

  it('akun lain tidak bisa menerima undangan orang lain', async () => {
    await send();
    await expect(invites.respondInvite(OTHER, 'umkm-lama', true)).rejects.toMatchObject({ status: 404 });
    await expect(invites.respondInvite(OTHER, 'umkm-lama', false)).rejects.toMatchObject({ status: 404 });
    expect((await invite())!.status).toBe('menunggu');
    expect((await db.doc(`users/${OTHER}`).get()).get('role')).toBe('pelanggan');
  });

  it('dua undangan untuk akun yang sama diterima bersamaan: hanya satu toko', async () => {
    await send('umkm-lama');
    await send('umkm-lama-2', emailOf(BUYER), 'Kios Kedua');
    const out = await Promise.allSettled([
      invites.respondInvite(BUYER, 'umkm-lama', true),
      invites.respondInvite(BUYER, 'umkm-lama-2', true),
    ]);
    expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const owned = await db.collection('bisnis').where('owner_uid', '==', BUYER).get();
    expect(owned.size).toBe(1);
    expect((await db.doc(`users/${BUYER}`).get()).get('business_id')).toBe(owned.docs[0].id);
  });

  it('akun yang lalu mengajukan seller ditolak saat menerima', async () => {
    await send();
    await db.doc(`seller_applications/${BUYER}`).set({ status: 'menunggu', business_name: 'X' });
    await expect(invites.respondInvite(BUYER, 'umkm-lama', true)).rejects.toThrow(/Pengajuan/);
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBeNull();
  });

  it('toko yang keburu punya pemilik ditolak', async () => {
    await send();
    await db.doc('bisnis/umkm-lama').update({ owner_uid: OTHER });
    await expect(invites.respondInvite(BUYER, 'umkm-lama', true)).rejects.toThrow(/sudah punya pemilik/);
    expect((await db.doc(`users/${BUYER}`).get()).get('role')).toBe('pelanggan');
  });
});

describe('tolak dan daftar', () => {
  it('penerima menolak; toko tetap tanpa pemilik; audit', async () => {
    await send();
    expect(await invites.respondInvite(BUYER, 'umkm-lama', false)).toMatchObject({ outcome: 'rejected' });
    expect((await invite())!.status).toBe('ditolak');
    expect((await db.doc('bisnis/umkm-lama').get()).get('owner_uid')).toBeNull();
    expect((await audits()).map((a) => a.action)).toContain('owner_invite.reject');
  });

  it('daftar undangan saya hanya berisi yang menunggu dan belum kedaluwarsa', async () => {
    await send('umkm-lama');
    await send('umkm-lama-2', emailOf(BUYER), 'Kios Kedua');
    await db.doc('owner_invites/umkm-lama-2').update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    const mine = await invites.myInvites(BUYER);
    expect(mine.map((i) => i.business_id)).toEqual(['umkm-lama']);
    expect(await invites.myInvites(OTHER)).toEqual([]);
  });

  it('ringkasan admin: undangan aktif dan email pemilik', async () => {
    await send();
    const o = await invites.adminInviteOverview();
    expect(o.invites.map((i) => i.business_id)).toEqual(['umkm-lama']);
    expect(o.owners).toEqual({ 'toko-seller': emailOf(SELLER) });
  });
});
