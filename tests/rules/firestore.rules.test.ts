// Tes Firestore Security Rules (Fase 1).
// Jalankan: npm run test:rules  (otomatis menyalakan Firestore Emulator, tanpa menyentuh nonprod/prod)
import { readFileSync } from 'node:fs';
import { AREAS } from '@/lib/marketplace/areas';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

// Pemeran
const SUPER = 'uid-super';
const SELLER_A = 'uid-seller-a';
const SELLER_B = 'uid-seller-b';
const SELLER_C = 'uid-seller-c';
const BUYER = 'uid-buyer';

const as = {
  guest: () => env.unauthenticatedContext().firestore(),
  buyer: () => env.authenticatedContext(BUYER, { role: 'pelanggan' }).firestore(),
  sellerA: () => env.authenticatedContext(SELLER_A, { role: 'seller', business_id: 'toko-a' }).firestore(),
  sellerB: () => env.authenticatedContext(SELLER_B, { role: 'seller', business_id: 'toko-b' }).firestore(),
  sellerC: () => env.authenticatedContext(SELLER_C, { role: 'seller', business_id: 'toko-off' }).firestore(),
  superadmin: () => env.authenticatedContext(SUPER, { role: 'superadmin' }).firestore(),
  // Role lama `admin` tidak lagi dikenali.
  legacyAdmin: () => env.authenticatedContext('uid-legacy', { role: 'admin' }).firestore(),
};

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-palugada',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', BUYER), { email: 'buyer@x.id', role: 'pelanggan' });
    await setDoc(doc(db, 'users', SELLER_A), { email: 'a@x.id', role: 'seller', business_id: 'toko-a' });
    await setDoc(doc(db, 'bisnis', 'toko-a'), { business_name: 'Toko A', owner_uid: SELLER_A, is_active: true });
    await setDoc(doc(db, 'bisnis', 'toko-b'), { business_name: 'Toko B', owner_uid: SELLER_B, is_active: true });
    await setDoc(doc(db, 'bisnis', 'toko-lama'), { business_name: 'UMKM Lama', owner_uid: null, is_active: true });
    await setDoc(doc(db, 'bisnis', 'toko-off'), { business_name: 'Nonaktif', owner_uid: SELLER_C, is_active: false });
    // Data salah: owner_uid seller A tertaut ke toko kedua (claim business_id tetap toko-a).
    await setDoc(doc(db, 'bisnis', 'toko-a2'), { business_name: 'Toko A kedua', owner_uid: SELLER_A, is_active: true });
    await setDoc(doc(db, 'produk', 'p-a2'), { product_name: 'Produk A2', business_id: 'toko-a2', is_active: true });
    await setDoc(doc(db, 'produk', 'p-a'), { product_name: 'Kopi A', business_id: 'toko-a', is_active: true, clickCount: 3, like_count: 2 });
    await setDoc(doc(db, 'produk', 'p-a-off'), { product_name: 'Draft A', business_id: 'toko-a', is_active: false });
    await setDoc(doc(db, 'produk', 'p-b'), { product_name: 'Teh B', business_id: 'toko-b', is_active: true });
    await setDoc(doc(db, 'jasa', 'j-a'), { service_name: 'Servis A', business_id: 'toko-a', is_active: true });
    await setDoc(doc(db, 'kategori', 'k1'), { category_name: 'Makanan', is_active: true });
    await setDoc(doc(db, 'kategori', 'k-off'), { category_name: 'Lama', is_active: false });
    await setDoc(doc(db, 'ulasan', 'r-buyer'), { item_id: 'p-a', item_type: 'product', user_id: BUYER, rating: 4, comment: 'enak' });
    await setDoc(doc(db, 'analytics_events', 'e1'), { event_type: 'PRODUCT_VIEW' });
  });
});

describe('stok: hanya server', () => {
  it('harga modal tidak dapat dibaca langsung dari katalog atau dokumen privat', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'produk', 'p-a', 'internal', 'finance'), { cost_price: 100 });
    });
    for (const db of [as.guest(), as.sellerA(), as.sellerB()]) {
      await assertFails(getDoc(doc(db, 'produk', 'p-a', 'internal', 'finance')));
    }
  });
  it('seller dan superadmin tidak bisa menulis stok langsung dari browser', async () => {
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { stock_available: 10 }));
    await assertFails(updateDoc(doc(as.superadmin(), 'produk', 'p-a'), { stock_reserved: 1 }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { cost_price: 100 }));
    await assertFails(updateDoc(doc(as.sellerA(), 'bisnis', 'toko-a'), { payment_qris: true }));
    await assertFails(setDoc(doc(as.sellerA(), 'produk', 'p-new'), { business_id: 'toko-a', product_name: 'Baru', stock_available: 1 }));
  });
  it('produk dengan saldo stok tidak dapat dihapus untuk melewati alur stok', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await updateDoc(doc(ctx.firestore(), 'produk', 'p-a'), { stock_available: 5, stock_reserved: 0 });
    });
    await assertFails(deleteDoc(doc(as.sellerA(), 'produk', 'p-a')));
    await assertFails(deleteDoc(doc(as.superadmin(), 'produk', 'p-a')));
  });
});

describe('data marketplace', () => {
  it('dokumen pesanan, bukti pembayaran, kontak, harga modal, serta jurnal melalui server saja', async () => {
    const paths = [
      ['orders', 'order-1'], ['orders', 'order-1', 'private', 'payment'],
      ['contacts', 'c-1'], ['ledger_entries', 'entry-1'],
    ];
    await env.withSecurityRulesDisabled(async ctx => {
      for (const [collection, ...segments] of paths) await setDoc(doc(ctx.firestore(), collection, ...segments), { business_id: 'toko-a' });
    });
    for (const [collection, ...segments] of paths) {
      for (const db of [as.guest(), as.buyer(), as.sellerA(), as.superadmin()]) await assertFails(getDoc(doc(db, collection, ...segments)));
    }
  });
  it('undangan pemilik toko (owner_invites) tertutup untuk browser, termasuk penerima dan superadmin', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'owner_invites', 'toko-lama'), { uid: BUYER, status: 'menunggu' });
    });
    for (const db of [as.guest(), as.buyer(), as.sellerA(), as.superadmin()]) {
      await assertFails(getDoc(doc(db, 'owner_invites', 'toko-lama')));
      await assertFails(getDocs(query(collection(db, 'owner_invites'), where('uid', '==', BUYER))));
      await assertFails(updateDoc(doc(db, 'owner_invites', 'toko-lama'), { status: 'diterima' }));
      await assertFails(setDoc(doc(db, 'owner_invites', 'toko-baru'), { uid: BUYER, status: 'menunggu' }));
    }
  });
  it('publik hanya dapat melihat kontak Ojek aktif', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'ojek', 'visible'), { active: true });
      await setDoc(doc(ctx.firestore(), 'ojek', 'hidden'), { active: false });
    });
    await assertSucceeds(getDocs(query(collection(as.guest(), 'ojek'), where('active', '==', true))));
    await assertFails(getDoc(doc(as.guest(), 'ojek', 'hidden')));
    await assertFails(updateDoc(doc(as.superadmin(), 'ojek', 'visible'), { active: false }));
  });
});

describe('users: role tidak bisa diubah dari browser', () => {
  it('pelanggan tidak bisa menaikkan role sendiri', async () => {
    await assertFails(updateDoc(doc(as.buyer(), 'users', BUYER), { role: 'superadmin' }));
    await assertFails(updateDoc(doc(as.buyer(), 'users', BUYER), { role: 'seller' }));
  });
  it('pelanggan tidak bisa menautkan dirinya ke toko', async () => {
    await assertFails(updateDoc(doc(as.buyer(), 'users', BUYER), { business_id: 'toko-a' }));
  });
  it('pelanggan bisa mengubah profil sendiri', async () => {
    await assertSucceeds(updateDoc(doc(as.buyer(), 'users', BUYER), { displayName: 'Budi', noTelepon: '0812' }));
  });
  it('akun baru hanya boleh dibuat sebagai pelanggan', async () => {
    const ctx = env.authenticatedContext('uid-baru').firestore();
    await assertFails(setDoc(doc(ctx, 'users', 'uid-baru'), { email: 'n@x.id', role: 'superadmin' }));
    await assertFails(setDoc(doc(ctx, 'users', 'uid-baru'), { email: 'n@x.id', role: 'pelanggan', business_id: 'toko-a' }));
    await assertSucceeds(setDoc(doc(ctx, 'users', 'uid-baru'), { email: 'n@x.id', role: 'pelanggan', createdAt: serverTimestamp() }));
  });
  it('user tidak bisa membaca atau membuat dokumen user lain', async () => {
    await assertFails(getDoc(doc(as.buyer(), 'users', SELLER_A)));
    await assertFails(setDoc(doc(as.buyer(), 'users', 'uid-lain'), { role: 'pelanggan' }));
  });
  it('superadmin bisa membaca user lain', async () => {
    await assertSucceeds(getDoc(doc(as.superadmin(), 'users', BUYER)));
  });
});

describe('katalog: baca publik hanya yang aktif', () => {
  it('pengunjung bisa membaca produk aktif lewat query is_active', async () => {
    await assertSucceeds(getDocs(query(collection(as.guest(), 'produk'), where('is_active', '==', true))));
    await assertSucceeds(getDoc(doc(as.guest(), 'produk', 'p-a')));
  });
  it('pengunjung tidak bisa membaca produk nonaktif atau query tanpa filter', async () => {
    await assertFails(getDoc(doc(as.guest(), 'produk', 'p-a-off')));
    await assertFails(getDocs(collection(as.guest(), 'produk')));
  });
  it('pemilik toko bisa membaca produk nonaktif miliknya, toko lain tidak', async () => {
    await assertSucceeds(getDoc(doc(as.sellerA(), 'produk', 'p-a-off')));
    await assertFails(getDoc(doc(as.sellerB(), 'produk', 'p-a-off')));
  });
  it('superadmin bisa membaca semua, termasuk query tanpa filter', async () => {
    await assertSucceeds(getDocs(collection(as.superadmin(), 'produk')));
    await assertSucceeds(getDocs(collection(as.superadmin(), 'bisnis')));
    await assertSucceeds(getDocs(collection(as.superadmin(), 'kategori')));
  });
  it('bisnis & kategori nonaktif tidak terbaca publik', async () => {
    await assertFails(getDoc(doc(as.guest(), 'bisnis', 'toko-off')));
    await assertFails(getDoc(doc(as.guest(), 'kategori', 'k-off')));
    await assertSucceeds(getDoc(doc(as.sellerC(), 'bisnis', 'toko-off')));
    await assertFails(getDoc(doc(as.sellerA(), 'bisnis', 'toko-off')));
  });
});

describe('katalog: tulis hanya pemilik toko atau superadmin', () => {
  it('seller A bisa membuat, mengubah, menghapus produk tokonya', async () => {
    await assertSucceeds(setDoc(doc(as.sellerA(), 'produk', 'p-baru'), { product_name: 'Baru', business_id: 'toko-a', is_active: true }));
    await assertSucceeds(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { product_price: 15000 }));
    await assertSucceeds(deleteDoc(doc(as.sellerA(), 'produk', 'p-a-off')));
    await assertSucceeds(updateDoc(doc(as.sellerA(), 'jasa', 'j-a'), { service_name: 'Servis A+' }));
  });
  it('seller A tidak bisa menyentuh produk toko B', async () => {
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-b'), { product_price: 1 }));
    await assertFails(deleteDoc(doc(as.sellerA(), 'produk', 'p-b')));
    await assertFails(setDoc(doc(as.sellerA(), 'produk', 'p-palsu'), { product_name: 'X', business_id: 'toko-b', is_active: true }));
  });
  it('seller A tidak bisa memindahkan produknya ke toko lain', async () => {
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { business_id: 'toko-b' }));
  });
  it('seller tidak bisa mengklaim UMKM lama tanpa pemilik', async () => {
    await assertFails(setDoc(doc(as.sellerA(), 'produk', 'p-x'), { product_name: 'X', business_id: 'toko-lama', is_active: true }));
    await assertFails(updateDoc(doc(as.sellerA(), 'bisnis', 'toko-lama'), { owner_uid: SELLER_A }));
  });
  it('pelanggan dan role lama `admin` tidak bisa menulis katalog', async () => {
    await assertFails(updateDoc(doc(as.buyer(), 'produk', 'p-a'), { product_price: 1 }));
    await assertFails(setDoc(doc(as.buyer(), 'produk', 'p-x'), { product_name: 'X', business_id: 'toko-a' }));
    await assertFails(updateDoc(doc(as.legacyAdmin(), 'produk', 'p-a'), { product_price: 1 }));
    await assertFails(setDoc(doc(as.legacyAdmin(), 'kategori', 'k2'), { category_name: 'X' }));
  });
  it('superadmin bisa menulis katalog dan kategori', async () => {
    await assertSucceeds(updateDoc(doc(as.superadmin(), 'produk', 'p-b'), { seo: { title: 'x' } }));
    await assertSucceeds(setDoc(doc(as.superadmin(), 'kategori', 'k2'), { category_name: 'Minuman', is_active: true }));
    await assertSucceeds(setDoc(doc(as.superadmin(), 'bisnis', 'toko-c'), { business_name: 'C', owner_uid: null, is_active: true }));
  });
    it('setting sensitif harus melalui server; pemilik tetap bisa mengubah deskripsi', async () => {
      await assertFails(updateDoc(doc(as.sellerA(), 'bisnis', 'toko-a'), { business_phone: '0812' }));
      await assertSucceeds(updateDoc(doc(as.sellerA(), 'bisnis', 'toko-a'), { business_description: 'Deskripsi usaha' }));
    await assertFails(updateDoc(doc(as.sellerA(), 'bisnis', 'toko-a'), { owner_uid: SELLER_B }));
    await assertFails(updateDoc(doc(as.sellerA(), 'bisnis', 'toko-b'), { business_phone: '0812' }));
    await assertFails(setDoc(doc(as.sellerA(), 'bisnis', 'toko-baru'), { business_name: 'Baru', owner_uid: SELLER_A }));
  });
  it('seller tidak bisa mengubah kategori global', async () => {
    await assertFails(updateDoc(doc(as.sellerA(), 'kategori', 'k1'), { category_name: 'X' }));
  });
});

describe('katalog: toko berpemilik dikelola seller', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'produk', 'p-lama'), { product_name: 'Kerupuk', business_id: 'toko-lama', is_active: true });
      await setDoc(doc(db, 'jasa', 'j-lama'), { service_name: 'Jahit', business_id: 'toko-lama', is_active: true });
      await setDoc(doc(db, 'produk', 'p-lock'), {
        product_name: 'Dikunci', business_id: 'toko-a', is_active: false,
        admin_lock: { reason: 'Foto tidak sesuai', at: 1 },
      });
      await setDoc(doc(db, 'jasa', 'j-lock'), {
        service_name: 'Dikunci', business_id: 'toko-a', is_active: false,
        admin_lock: { reason: 'Foto tidak sesuai', at: 1 },
      });
    });
  });
  it('superadmin tidak bisa membuat, mengubah, atau menghapus katalog toko berpemilik', async () => {
    const db = as.superadmin();
    await assertFails(setDoc(doc(db, 'produk', 'p-sa'), { product_name: 'X', business_id: 'toko-a', is_active: true }));
    await assertFails(setDoc(doc(db, 'jasa', 'j-sa'), { service_name: 'X', business_id: 'toko-a', is_active: true }));
    await assertFails(updateDoc(doc(db, 'produk', 'p-a'), { product_price: 1 }));
    await assertFails(updateDoc(doc(db, 'produk', 'p-a'), { is_active: false }));
    await assertFails(updateDoc(doc(db, 'jasa', 'j-a'), { service_name: 'X' }));
    await assertFails(deleteDoc(doc(db, 'produk', 'p-a-off')));
    await assertFails(deleteDoc(doc(db, 'jasa', 'j-a')));
  });
  it('superadmin tidak bisa memindahkan katalog antara toko lama dan toko berpemilik', async () => {
    await assertFails(updateDoc(doc(as.superadmin(), 'produk', 'p-lama'), { business_id: 'toko-a' }));
    await assertFails(updateDoc(doc(as.superadmin(), 'produk', 'p-a'), { business_id: 'toko-lama' }));
  });
  it('superadmin tetap mengelola katalog toko lama tanpa pemilik', async () => {
    const db = as.superadmin();
    await assertSucceeds(setDoc(doc(db, 'produk', 'p-lama-2'), { product_name: 'X', business_id: 'toko-lama', is_active: true }));
    await assertSucceeds(setDoc(doc(db, 'jasa', 'j-lama-2'), { service_name: 'X', business_id: 'toko-lama', is_active: true }));
    await assertSucceeds(updateDoc(doc(db, 'produk', 'p-lama'), { product_price: 2000 }));
    await assertSucceeds(updateDoc(doc(db, 'jasa', 'j-lama'), { service_name: 'Jahit+' }));
    await assertSucceeds(deleteDoc(doc(db, 'produk', 'p-lama')));
    await assertSucceeds(deleteDoc(doc(db, 'jasa', 'j-lama')));
  });
  it('superadmin boleh mengubah SEO saja di toko berpemilik', async () => {
    await assertSucceeds(updateDoc(doc(as.superadmin(), 'produk', 'p-a'), { seo: { title: 'x' } }));
    await assertSucceeds(updateDoc(doc(as.superadmin(), 'jasa', 'j-a'), { seo: { title: 'x' } }));
    await assertFails(updateDoc(doc(as.superadmin(), 'produk', 'p-a'), { seo: { title: 'x' }, product_price: 1 }));
  });
  it('admin_lock tidak bisa ditulis dari browser oleh siapa pun', async () => {
    const lock = { reason: 'xxxxx', at: 1 };
    await assertFails(updateDoc(doc(as.superadmin(), 'produk', 'p-lama'), { admin_lock: lock }));
    await assertFails(updateDoc(doc(as.superadmin(), 'jasa', 'j-lama'), { admin_lock: lock }));
    await assertFails(setDoc(doc(as.superadmin(), 'produk', 'p-lama-3'), { product_name: 'X', business_id: 'toko-lama', admin_lock: lock }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-lock'), { admin_lock: null }));
    await assertFails(updateDoc(doc(as.sellerA(), 'jasa', 'j-lock'), { admin_lock: null }));
    await assertFails(setDoc(doc(as.sellerA(), 'jasa', 'j-baru'), { service_name: 'X', business_id: 'toko-a', admin_lock: lock }));
  });
  it('seller tidak bisa mengaktifkan item yang dikunci, tapi bisa mengubah field lain', async () => {
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-lock'), { is_active: true }));
    await assertFails(updateDoc(doc(as.sellerA(), 'jasa', 'j-lock'), { is_active: true }));
    await assertSucceeds(updateDoc(doc(as.sellerA(), 'produk', 'p-lock'), { product_name: 'Foto baru' }));
    await assertSucceeds(updateDoc(doc(as.sellerA(), 'jasa', 'j-lock'), { service_name: 'Foto baru' }));
  });
  it('seller tidak bisa menghapus atau mengarsipkan item terkunci untuk melepas kunci', async () => {
    await assertFails(deleteDoc(doc(as.sellerA(), 'produk', 'p-lock')));
    await assertFails(deleteDoc(doc(as.sellerA(), 'jasa', 'j-lock')));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-lock'), { deletedAt: 1 }));
    await assertFails(updateDoc(doc(as.sellerA(), 'jasa', 'j-lock'), { deletedAt: 1 }));
    // Dokumen tetap ada, jadi membuat ulang dengan ID yang sama ditolak sebagai create.
    await assertFails(setDoc(doc(as.sellerA(), 'jasa', 'j-lock'), { service_name: 'Baru', business_id: 'toko-a', is_active: true }));
    // Item tanpa kunci tetap bisa dihapus pemiliknya.
    await assertSucceeds(deleteDoc(doc(as.sellerA(), 'jasa', 'j-a')));
  });
  it('toko berpemilik tidak bisa dihapus superadmin, tetapi tetap bisa diedit', async () => {
    await assertFails(deleteDoc(doc(as.superadmin(), 'bisnis', 'toko-a')));
    await assertSucceeds(updateDoc(doc(as.superadmin(), 'bisnis', 'toko-a'), { business_description: 'Diperbarui' }));
    await assertSucceeds(deleteDoc(doc(as.superadmin(), 'bisnis', 'toko-lama')));
  });
});

describe('satu seller satu toko', () => {
  it('seller tidak bisa mengelola toko kedua walau owner_uid-nya tertaut', async () => {
    await assertFails(updateDoc(doc(as.sellerA(), 'bisnis', 'toko-a2'), { business_phone: '0812' }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a2'), { product_price: 1 }));
    await assertFails(setDoc(doc(as.sellerA(), 'produk', 'p-a2-baru'), { product_name: 'X', business_id: 'toko-a2', is_active: true }));
  });
  it('seller tanpa claim business_id tidak bisa mengelola toko mana pun', async () => {
    const noClaim = env.authenticatedContext(SELLER_A, { role: 'seller' }).firestore();
    await assertFails(updateDoc(doc(noClaim, 'bisnis', 'toko-a'), { business_phone: '0812' }));
    await assertFails(updateDoc(doc(noClaim, 'produk', 'p-a'), { product_price: 1 }));
  });
  it('owner_uid tidak bisa diisi/diubah dari browser, termasuk oleh superadmin', async () => {
    await assertFails(updateDoc(doc(as.superadmin(), 'bisnis', 'toko-lama'), { owner_uid: SELLER_A }));
    await assertFails(updateDoc(doc(as.superadmin(), 'bisnis', 'toko-a'), { owner_uid: null }));
    await assertFails(setDoc(doc(as.superadmin(), 'bisnis', 'toko-d'), { business_name: 'D', owner_uid: SELLER_A, is_active: true }));
    await assertSucceeds(updateDoc(doc(as.superadmin(), 'bisnis', 'toko-lama'), { business_phone: '0812' }));
  });
});

describe('penghitung publik', () => {
  it('pengunjung bisa menaikkan clickCount tepat +1', async () => {
    await assertSucceeds(updateDoc(doc(as.guest(), 'produk', 'p-a'), { clickCount: increment(1) }));
    await assertSucceeds(updateDoc(doc(as.guest(), 'jasa', 'j-a'), { clickCount: increment(1) }));
  });
  it('pengunjung tidak bisa memanipulasi clickCount atau field lain', async () => {
    await assertFails(updateDoc(doc(as.guest(), 'produk', 'p-a'), { clickCount: increment(100) }));
    await assertFails(updateDoc(doc(as.guest(), 'produk', 'p-a'), { clickCount: increment(1), product_price: 1 }));
  });
  it('user login bisa mengubah like_count ±1, pengunjung tidak', async () => {
    await assertSucceeds(updateDoc(doc(as.buyer(), 'produk', 'p-a'), { like_count: increment(1) }));
    await assertSucceeds(updateDoc(doc(as.buyer(), 'produk', 'p-a'), { like_count: increment(-1) }));
    await assertFails(updateDoc(doc(as.buyer(), 'produk', 'p-a'), { like_count: increment(5) }));
    await assertFails(updateDoc(doc(as.guest(), 'produk', 'p-a'), { like_count: increment(1) }));
  });
});

describe('ulasan', () => {
  const review = (uid: string, rating: number) => ({
    item_id: 'p-b', item_type: 'product', user_id: uid, user_name: 'Budi', user_photo: null,
    rating, comment: 'ok', createdAt: serverTimestamp(),
  });
  it('semua orang bisa membaca ulasan', async () => {
    await assertSucceeds(getDocs(collection(as.guest(), 'ulasan')));
  });
  it('user login bisa menulis ulasan atas nama sendiri, rating 1–5', async () => {
    await assertSucceeds(addDoc(collection(as.buyer(), 'ulasan'), review(BUYER, 5)));
    await assertFails(addDoc(collection(as.buyer(), 'ulasan'), review(SELLER_A, 5)));
    await assertFails(addDoc(collection(as.buyer(), 'ulasan'), review(BUYER, 9)));
    await assertFails(addDoc(collection(as.guest(), 'ulasan'), review(BUYER, 5)));
  });
  it('penulis bisa mengubah rating/komentar sendiri, orang lain tidak', async () => {
    await assertSucceeds(updateDoc(doc(as.buyer(), 'ulasan', 'r-buyer'), { rating: 5, comment: 'mantap', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as.buyer(), 'ulasan', 'r-buyer'), { item_id: 'p-b' }));
    await assertFails(updateDoc(doc(as.sellerA(), 'ulasan', 'r-buyer'), { rating: 1 }));
  });
  it('hapus ulasan langsung ditolak untuk setiap role', async () => {
    await assertFails(deleteDoc(doc(as.buyer(), 'ulasan', 'r-buyer')));
    await assertFails(deleteDoc(doc(as.sellerA(), 'ulasan', 'r-buyer')));
    await assertFails(deleteDoc(doc(as.superadmin(), 'ulasan', 'r-buyer')));
  });
});

describe('analytics_events', () => {
  it('siapa pun bisa menambah event', async () => {
    await assertSucceeds(addDoc(collection(as.guest(), 'analytics_events'), { event_type: 'WHATSAPP_CLICK' }));
  });
  it('hanya superadmin yang bisa membaca; tidak ada yang bisa mengubah/menghapus', async () => {
    await assertFails(getDocs(collection(as.buyer(), 'analytics_events')));
    await assertSucceeds(getDocs(collection(as.superadmin(), 'analytics_events')));
    await assertFails(deleteDoc(doc(as.superadmin(), 'analytics_events', 'e1')));
    await assertFails(updateDoc(doc(as.buyer(), 'analytics_events', 'e1'), { event_type: 'X' }));
  });
});

describe('seller_applications (Fase 2)', () => {
  const LOGO = 'data:image/webp;base64,UklGRg==';
  const app = (over: Record<string, unknown> = {}) => ({
    business_name: 'Warung Budi',
    business_phone: '081234567890',
    business_address: 'Jl. Banjarsari No. 1, RT 01',
    area_name: 'CIBODAS',
    business_logo_url: LOGO,
    status: 'menunggu',
    submittedAt: serverTimestamp(),
    ...over,
  });
  it('area harus salah satu pilihan yang tersedia', async () => {
    for (const area_name of AREAS) {
      await env.clearFirestore();
      await assertSucceeds(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ area_name })));
    }
    await env.clearFirestore();
    for (const area_name of ['', 'Cibodas', 'Wilayah Lain', null, 1]) {
      await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ area_name })));
    }
    const withoutArea: Record<string, unknown> = app();
    delete withoutArea.area_name;
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), withoutArea));
  });
  const seedApp = (uid: string, data: Record<string, unknown>) =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'seller_applications', uid), data));

  it('pelanggan bisa mengajukan atas nama sendiri dengan data valid', async () => {
    await assertSucceeds(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app()));
  });
  it('tidak bisa mengajukan atas nama orang lain atau tanpa login', async () => {
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', 'uid-lain'), app()));
    await assertFails(setDoc(doc(as.guest(), 'seller_applications', BUYER), app()));
  });
  it('pemohon tidak bisa menyetujui diri sendiri atau mengisi field keputusan', async () => {
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ status: 'disetujui' })));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_id: 'toko-lama' })));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ can_reapply: true })));
  });
  it('validasi field wajib, nomor, dan gambar', async () => {
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_name: 'ab' })));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_phone: '12345' })));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_phone: '0812-3456-7890' })));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_address: 'pendek' })));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_logo_url: 'https://x.id/a.png' })));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_logo_url: 'data:text/html;base64,PGI+' })));
  });
  it('seller dan superadmin tidak bisa mengajukan', async () => {
    await assertFails(setDoc(doc(as.sellerA(), 'seller_applications', SELLER_A), app()));
    await assertFails(setDoc(doc(as.superadmin(), 'seller_applications', SUPER), app()));
  });
  it('pengajuan yang menunggu tidak bisa diubah pemohon', async () => {
    await seedApp(BUYER, { ...app(), submittedAt: new Date() });
    await assertFails(updateDoc(doc(as.buyer(), 'seller_applications', BUYER), { status: 'disetujui' }));
    await assertFails(setDoc(doc(as.buyer(), 'seller_applications', BUYER), app({ business_name: 'Ganti Nama' })));
  });
  it('ditolak + boleh ajukan ulang: pemohon bisa mengirim ulang sebagai menunggu', async () => {
    await seedApp(BUYER, { ...app(), submittedAt: new Date(), status: 'ditolak', can_reapply: true, decision_note: 'Logo buram', business_id: null });
    await assertFails(updateDoc(doc(as.buyer(), 'seller_applications', BUYER), { status: 'disetujui', submittedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as.buyer(), 'seller_applications', BUYER), { status: 'menunggu', submittedAt: serverTimestamp(), can_reapply: false }));
    await assertSucceeds(updateDoc(doc(as.buyer(), 'seller_applications', BUYER), {
      business_name: 'Warung Budi Baru', business_logo_url: LOGO, status: 'menunggu', submittedAt: serverTimestamp(),
    }));
  });
  it('ditolak tanpa izin ajukan ulang: pemohon tidak bisa mengirim ulang', async () => {
    await seedApp(BUYER, { ...app(), submittedAt: new Date(), status: 'ditolak', can_reapply: false, decision_note: 'Bukan warga' });
    await assertFails(updateDoc(doc(as.buyer(), 'seller_applications', BUYER), { status: 'menunggu', submittedAt: serverTimestamp() }));
  });
  it('baca: pemohon & superadmin saja; tidak ada yang bisa menghapus', async () => {
    await seedApp(BUYER, { ...app(), submittedAt: new Date() });
    await assertSucceeds(getDoc(doc(as.buyer(), 'seller_applications', BUYER)));
    await assertSucceeds(getDocs(collection(as.superadmin(), 'seller_applications')));
    await assertFails(getDoc(doc(as.sellerA(), 'seller_applications', BUYER)));
    await assertFails(getDocs(collection(as.buyer(), 'seller_applications')));
    await assertFails(deleteDoc(doc(as.buyer(), 'seller_applications', BUYER)));
    await assertFails(deleteDoc(doc(as.superadmin(), 'seller_applications', BUYER)));
  });
  it('superadmin tidak bisa memutuskan dari browser (harus lewat server)', async () => {
    await seedApp(BUYER, { ...app(), submittedAt: new Date() });
    await assertFails(updateDoc(doc(as.superadmin(), 'seller_applications', BUYER), { status: 'disetujui' }));
  });
  it('audit_logs tertutup untuk browser', async () => {
    await assertFails(addDoc(collection(as.superadmin(), 'audit_logs'), { action: 'x' }));
    await assertFails(getDocs(collection(as.superadmin(), 'audit_logs')));
  });
});

describe('koleksi tak terdaftar', () => {
  it('ditolak untuk semua, termasuk superadmin', async () => {
    await assertFails(setDoc(doc(as.superadmin(), 'orders', 'o1'), { total: 1 }));
    await assertFails(getDoc(doc(as.guest(), 'orders', 'o1')));
    await assertFails(setDoc(doc(as.sellerA(), 'materials', 'm1'), { name: 'Tepung' }));
    await assertFails(setDoc(doc(as.sellerA(), 'purchases', 'po1'), { total: 1000 }));
  });
});

describe('inventaris & replenishment di produk: hanya server', () => {
  it('browser tidak bisa mengisi atau mengubah field replenishment dan tautan inventaris pada produk', async () => {
    await assertFails(setDoc(doc(as.sellerA(), 'produk', 'p-repl'), {
      product_name: 'Kopi', business_id: 'toko-a', is_active: true, replenishment_enabled: true,
    }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { replenishment_enabled: true }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { reorder_qty: 10 }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { default_vendor_id: 'v-1' }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { material_id: 'm-1' }));
    await assertFails(updateDoc(doc(as.sellerA(), 'produk', 'p-a'), { unit: 'kg' }));
  });
});
