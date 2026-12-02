import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { jakartaDate } from '@/lib/marketplace/dates';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Jalankan dengan emulator lokal.');
}

const project = 'demo-palugada';
const app = initializeApp({ projectId: project }, 'test-inventory-erp');
const db = getFirestore(app);
const session = (uid: string) => ({ uid, role: 'seller' as const, email: `${uid}@test.local` });

vi.mock('@/lib/server/admin', () => ({ adminDb: () => db }));
vi.mock('@/lib/server/session', () => ({
  requireSession: async (request: Request) => {
    const uid = request.headers.get('x-test-seller');
    return uid ? { uid, role: 'seller' } : Response.json({ error: 'Unauthorized' }, { status: 401 });
  },
}));

const { inventoryOverview, mutateInventory } = await import('@/lib/server/inventory');
const { saveContact } = await import('@/lib/server/seller-contacts');
const { sellerFinances } = await import('@/lib/server/finances');
const { sellerWorkspace } = await import('@/lib/server/seller-workspace');

const workspaceReq = (method: string, body?: Record<string, unknown>, uid = 'seller-a') =>
  sellerWorkspace(
    new Request('http://localhost/api/seller/produk', {
      method,
      headers: { 'x-test-seller': uid },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    'produk',
  );

const TINY_IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${project}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  await Promise.all([
    db.doc('users/seller-a').set({ role: 'seller', business_id: 'shop-a' }),
    db.doc('users/seller-b').set({ role: 'seller', business_id: 'shop-b' }),
    db.doc('bisnis/shop-a').set({ owner_uid: 'seller-a', business_name: 'Toko A', is_active: true }),
    db.doc('bisnis/shop-b').set({ owner_uid: 'seller-b', business_name: 'Toko B', is_active: true }),
    db.doc('kategori/cat-prod').set({ category_name: 'Makanan', category_type: 'PRODUCT', is_active: true }),
    db.doc('produk/p-a').set({
      business_id: 'shop-a',
      product_name: 'Kopi Botol',
      product_price: 15000,
      category_id: 'cat-prod',
      is_active: true,
      stock_available: 4,
      stock_reserved: 0,
      min_stock: 5,
      unit: 'botol',
    }),
    db.doc('produk/p-a/internal/finance').set({ cost_price: 8000 }),
  ]);
});

afterAll(() => deleteApp(app));

describe('Manajemen Rantai Pasok: Inventaris & Pembelian ERP', () => {
  it('creates Raw, Semi Finished, and Finished Goods items with optional stock, prices, and image', async () => {
    const seller = session('seller-a');
    const raw = await mutateInventory(seller, {
      key: 'erp-create-raw-item-01',
      action: 'create_item',
      name: 'Biji Kopi Arabika',
      itemType: 'raw_material',
      unit: 'kg',
      stock: 5.5,
      unitCost: 120000,
      sellingPrice: null,
      imageUrl: TINY_IMG,
    });
    const semi = await mutateInventory(seller, {
      key: 'erp-create-semi-item-02',
      action: 'create_item',
      name: 'Sirup Gula Aren',
      itemType: 'semi_finished',
      unit: 'liter',
      unitCost: 35000,
    });
    const fg = await mutateInventory(seller, {
      key: 'erp-create-fg-item-03',
      action: 'create_item',
      name: 'Kopi Susu 1L',
      itemType: 'finished_goods',
      unit: 'botol',
      stock: 10,
      unitCost: 22000,
      sellingPrice: 45000,
      imageUrl: TINY_IMG,
    });

    const overview = await inventoryOverview(seller, '7');
    expect(overview.items).toHaveLength(4); // p-a + 3 new items
    expect(overview.items.find(i => i.id === raw.id)).toMatchObject({
      name: 'Biji Kopi Arabika',
      itemType: 'raw_material',
      stock: 5.5,
      unitCost: 120000,
      sellingPrice: null,
      imageUrl: TINY_IMG,
    });
    expect(overview.items.find(i => i.id === semi.id)).toMatchObject({
      itemType: 'semi_finished',
      stock: 0,
      unitCost: 35000,
    });
    expect(overview.items.find(i => i.id === fg.id)).toMatchObject({
      itemType: 'finished_goods',
      inCatalog: false,
      stock: 10,
      sellingPrice: 45000,
    });
    // Dua item punya stok awal > 0 -> dua mutasi initial
    expect(overview.movements.filter(m => m.action === 'initial')).toHaveLength(2);
  });

  it('publishes selected Finished Goods from Inventaris into catalog Produk without duplicating stock', async () => {
    const seller = session('seller-a');
    const fg = await mutateInventory(seller, {
      key: 'erp-fg-publish-01',
      action: 'create_item',
      name: 'Keripik Pisang',
      itemType: 'finished_goods',
      unit: 'bungkus',
      stock: 12,
      unitCost: 7000,
      sellingPrice: 12000,
      imageUrl: TINY_IMG,
    });
    const raw = await mutateInventory(seller, {
      key: 'erp-raw-no-publish',
      action: 'create_item',
      name: 'Pisang Mentah',
      itemType: 'raw_material',
      unit: 'kg',
      stock: 3.5,
    });

    // GET /api/seller/produk returns only unpublished Finished Goods
    const getRes = await (await workspaceReq('GET')).json();
    expect(getRes.inventoryFinishedGoods.map((g: { id: string }) => g.id)).toEqual([fg.id]);

    // Raw material cannot be published as catalog product
    const badRes = await workspaceReq('POST', {
      product_name: 'Pisang Mentah',
      product_price: 5000,
      category_id: 'cat-prod',
      from_material_id: raw.id,
    });
    expect(badRes.status).toBe(400);

    // Publish Finished Goods to catalog
    const pubRes = await workspaceReq('POST', {
      product_name: 'Keripik Pisang',
      product_description: 'Gurih renyah',
      product_price: 12000,
      cost_price: 7000,
      unit: 'bungkus',
      category_id: 'cat-prod',
      thumbnail_url: TINY_IMG,
      from_material_id: fg.id,
      stock_available: 999, // harus diabaikan, pakai saldo inventaris (12)
    });
    expect(pubRes.status).toBe(201);
    const { id: prodId } = await pubRes.json();

    const prodDoc = await db.doc(`produk/${prodId}`).get();
    expect(prodDoc.data()).toMatchObject({
      product_name: 'Keripik Pisang',
      stock_available: 12,
      unit: 'bungkus',
      material_id: fg.id,
      is_active: true,
    });
    expect((await db.doc(`produk/${prodId}/internal/finance`).get()).get('cost_price')).toBe(7000);
    expect((await db.doc(`materials/${fg.id}`).get()).get('product_id')).toBe(prodId);

    // Inventaris menampilkan item sekali saja (sebagai produk katalog, tidak dobel)
    const overview = await inventoryOverview(seller, '7');
    expect(overview.items.filter(i => i.name === 'Keripik Pisang')).toHaveLength(1);
    expect(overview.items.find(i => i.id === prodId)).toMatchObject({ refKind: 'produk', inCatalog: true, stock: 12 });

    // Tidak bisa dipublikasikan dua kali
    const dupRes = await workspaceReq('POST', {
      product_name: 'Keripik Pisang 2',
      product_price: 12000,
      category_id: 'cat-prod',
      from_material_id: fg.id,
    });
    expect(dupRes.status).toBe(409);
  });

  it('receives a PO into the linked catalog product when the Finished Goods item was published after ordering', async () => {
    const seller = session('seller-a');
    const vendor = await saveContact(seller, { kind: 'vendor', name: 'CV Keripik', phone: '081234567891', archived: false });
    const fg = await mutateInventory(seller, {
      key: 'erp-fg-late-publish', action: 'create_item', name: 'Keripik Singkong',
      itemType: 'finished_goods', unit: 'bungkus', stock: 4, unitCost: 6000, sellingPrice: 10000,
    });
    const po = await mutateInventory(seller, {
      key: 'erp-po-late-publish', action: 'purchase', vendorId: vendor.id, purchasedAt: jakartaDate(Date.now()),
      items: [{ mode: 'existing', itemKind: 'materials', itemId: fg.id, quantity: 5, unitCost: 6000 }],
    });
    const pubRes = await workspaceReq('POST', {
      product_name: 'Keripik Singkong', product_price: 10000, category_id: 'cat-prod', from_material_id: fg.id,
    });
    expect(pubRes.status).toBe(201);
    const { id: prodId } = await pubRes.json();

    await mutateInventory(seller, { key: 'erp-receive-late-pub', action: 'receive', id: po.id });

    expect((await db.doc(`produk/${prodId}`).get()).get('stock_available')).toBe(9);
    expect((await db.doc(`materials/${fg.id}`).get()).get('stock')).toBe(4);
    expect((await db.doc(`stock_movements/purchase_${po.id}`).get()).data()).toMatchObject({
      target: `produk/${prodId}`, productId: prodId, before: 4, after: 9,
    });
  });

  it('creates multi-item PO with inline new item, receives atomically into stock & ledger, and supports cancellation', async () => {
    const seller = session('seller-a');
    const vendor = await saveContact(seller, { kind: 'vendor', name: 'CV Sumber Pangan', phone: '081234567890', archived: false });
    const raw = await mutateInventory(seller, {
      key: 'erp-po-raw-000001',
      action: 'create_item',
      name: 'Gula Pasir',
      itemType: 'raw_material',
      unit: 'kg',
      stock: 2,
      unitCost: 15000,
    });

    // Multi-item PO: existing raw material + existing catalog produk + brand new item inline!
    const po = await mutateInventory(seller, {
      key: 'erp-multi-po-00001',
      action: 'purchase',
      vendorId: vendor.id,
      purchasedAt: jakartaDate(Date.now()),
      reference: 'PO-MULTI-01',
      items: [
        { mode: 'existing', itemKind: 'materials', itemId: raw.id, quantity: 3.5, unitCost: 16000 }, // 56.000
        { mode: 'existing', itemKind: 'produk', itemId: 'p-a', quantity: 6, unitCost: 8000 },        // 48.000
        { mode: 'new', name: 'Cup Plastik', itemType: 'raw_material', unit: 'pack', quantity: 2, unitCost: 12000 }, // 24.000
      ],
    });

    const poDoc = (await db.doc(`purchases/${po.id}`).get()).data()!;
    expect(poDoc.status).toBe('menunggu');
    expect(poDoc.total).toBe(128000);
    expect(poDoc.items).toHaveLength(3);
    const newItemId = poDoc.items[2].itemId as string;

    // Barang baru langsung muncul di Inventaris dengan stok 0 (belum diterima)
    expect((await db.doc(`materials/${newItemId}`).get()).data()).toMatchObject({
      name: 'Cup Plastik',
      stock: 0,
      unit_cost: 12000,
      item_type: 'raw_material',
    });

    // Terima PO (2 kali -> idempoten)
    await mutateInventory(seller, { key: 'erp-receive-po-01', action: 'receive', id: po.id });
    await mutateInventory(seller, { key: 'erp-receive-po-02', action: 'receive', id: po.id });

    expect((await db.doc(`materials/${raw.id}`).get()).get('stock')).toBe(5.5);
    expect((await db.doc('produk/p-a').get()).get('stock_available')).toBe(10);
    expect((await db.doc(`materials/${newItemId}`).get()).get('stock')).toBe(2);

    const ledger = await sellerFinances(seller, new URLSearchParams());
    expect(ledger.totals.purchases).toBe(128000);
    expect(ledger.entries).toHaveLength(1);

    // PO yang sudah diterima tidak bisa dibatalkan
    await expect(
      mutateInventory(seller, { key: 'erp-cancel-received', action: 'cancel_purchase', id: po.id, reason: 'Sudah terlanjur' }),
    ).rejects.toMatchObject({ status: 409 });

    // Buat PO kedua lalu batalkan sebelum diterima
    const po2 = await mutateInventory(seller, {
      key: 'erp-po-to-cancel-1',
      action: 'purchase',
      vendorId: vendor.id,
      purchasedAt: jakartaDate(Date.now()),
      items: [{ mode: 'existing', itemKind: 'materials', itemId: raw.id, quantity: 1, unitCost: 15000 }],
    });
    await mutateInventory(seller, { key: 'erp-cancel-po-0001', action: 'cancel_purchase', id: po2.id, reason: 'Vendor tutup sementara' });
    expect((await db.doc(`purchases/${po2.id}`).get()).data()).toMatchObject({
      status: 'dibatalkan',
      cancelReason: 'Vendor tutup sementara',
    });
    // PO dibatalkan tidak bisa diterima
    await expect(
      mutateInventory(seller, { key: 'erp-receive-cancelled', action: 'receive', id: po2.id }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('configures replenishment rules per item, generates recommendations, and groups POs by vendor', async () => {
    const seller = session('seller-a');
    const vendor1 = await saveContact(seller, { kind: 'vendor', name: 'Vendor Satu', phone: '081111111111', archived: false });
    const vendor2 = await saveContact(seller, { kind: 'vendor', name: 'Vendor Dua', phone: '082222222222', archived: false });
    const raw = await mutateInventory(seller, {
      key: 'erp-repl-raw-00001',
      action: 'create_item',
      name: 'Susu Cair',
      itemType: 'raw_material',
      unit: 'liter',
      stock: 2,
      unitCost: 18000,
    });
    const semi = await mutateInventory(seller, {
      key: 'erp-repl-semi-0001',
      action: 'create_item',
      name: 'Krimer Racik',
      itemType: 'semi_finished',
      unit: 'kg',
      stock: 10, // di atas batas min -> tidak masuk rekomendasi
      unitCost: 40000,
    });

    // Sebelum disetting -> belum ada rekomendasi
    expect((await inventoryOverview(seller, '7')).replenishment).toHaveLength(0);

    // Atur replenishment untuk produk katalog (stok 4 <= min 5), raw material (stok 2 <= min 3), dan semi (stok 10 > min 2)
    await mutateInventory(seller, {
      key: 'erp-rule-prod-0001',
      action: 'set_replenishment',
      kind: 'produk',
      id: 'p-a',
      enabled: true,
      minStock: 5,
      reorderQty: 20,
      defaultVendorId: vendor1.id,
    });
    await mutateInventory(seller, {
      key: 'erp-rule-raw-00001',
      action: 'set_replenishment',
      kind: 'materials',
      id: raw.id,
      enabled: true,
      minStock: 3,
      reorderQty: 10,
      defaultVendorId: vendor1.id,
    });
    await mutateInventory(seller, {
      key: 'erp-rule-semi-0001',
      action: 'set_replenishment',
      kind: 'materials',
      id: semi.id,
      enabled: true,
      minStock: 2,
      reorderQty: 5,
      defaultVendorId: vendor2.id,
    });

    const overview = await inventoryOverview(seller, '7');
    expect(overview.replenishment).toHaveLength(2);
    expect(overview.replenishment.map(r => r.id).sort()).toEqual(['p-a', raw.id].sort());

    // Buat PO replenishment untuk 2 item ber-vendor sama + 1 item vendor beda -> menghasilkan tepat 2 PO
    const created = await mutateInventory(seller, {
      key: 'erp-create-repl-pos',
      action: 'create_replenishment_pos',
      purchasedAt: jakartaDate(Date.now()),
      items: [
        { itemKind: 'produk', itemId: 'p-a', vendorId: vendor1.id, quantity: 20, unitCost: 8000 },
        { itemKind: 'materials', itemId: raw.id, vendorId: vendor1.id, quantity: 10, unitCost: 18000 },
        { itemKind: 'materials', itemId: semi.id, vendorId: vendor2.id, quantity: 5, unitCost: 40000 },
      ],
    });

    expect(created.purchaseIds).toHaveLength(2);
    const after = await inventoryOverview(seller, '7');
    expect(after.purchases.filter(p => p.source === 'replenishment')).toHaveLength(2);
    // Vendor 1 menerima 1 PO dengan 2 item
    const poVendor1 = after.purchases.find(p => p.vendorId === vendor1.id)!;
    expect(poVendor1.items).toHaveLength(2);
    expect(poVendor1.total).toBe(20 * 8000 + 10 * 18000);
    // pendingOrderedQty mencerminkan PO menunggu
    expect(after.replenishment.find(r => r.id === 'p-a')?.pendingOrderedQty).toBe(20);
  });

  it('isolates inventory, purchases, and replenishment across shops', async () => {
    const sellerA = session('seller-a');
    const sellerB = session('seller-b');
    const vendorA = await saveContact(sellerA, { kind: 'vendor', name: 'Vendor A', phone: '081234567899', archived: false });
    const rawA = await mutateInventory(sellerA, {
      key: 'erp-iso-raw-a-0001',
      action: 'create_item',
      name: 'Rahasia A',
      itemType: 'raw_material',
      unit: 'kg',
    });

    await expect(
      mutateInventory(sellerB, {
        key: 'erp-iso-steal-upd1',
        action: 'update_item',
        kind: 'materials',
        id: rawA.id,
        name: 'Diambil B',
        unit: 'kg',
      }),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      mutateInventory(sellerB, {
        key: 'erp-iso-steal-po01',
        action: 'purchase',
        vendorId: vendorA.id,
        purchasedAt: jakartaDate(Date.now()),
        items: [{ mode: 'existing', itemKind: 'materials', itemId: rawA.id, quantity: 1, unitCost: 1000 }],
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
