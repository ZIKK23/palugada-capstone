import 'server-only';
import { createHash } from 'node:crypto';
import { adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import { sellerBusiness } from './orders';
import { jakartaStart } from '@/lib/marketplace/dates';
import type { Session } from './session';

const DAY = 86_400_000;
const OFFSET = 7 * 3_600_000;
// Penahan salah ketik tahun; catatan pembelian tidak bisa diedit.
const FIRST_PURCHASE = Date.parse('2020-01-01T00:00:00+07:00');
const JAKARTA_DAY = (time: number) => Math.floor((time + OFFSET) / DAY) * DAY - OFFSET;

function text(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new MarketplaceError(`${label} harus ${min}–${max} karakter.`);
  }
  return value.trim();
}

function positive(value: unknown, label: string, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1e9 || (integer && !Number.isSafeInteger(value))) {
    throw new MarketplaceError(`${label} harus angka positif.`);
  }
  return value;
}

export async function inventoryOverview(session: Session, requestedDays: string | null) {
  const businessId = await sellerBusiness(session);
  const targetDays = Number(requestedDays || '7');
  if (!Number.isInteger(targetDays) || targetDays < 1 || targetDays > 30) throw new MarketplaceError('Target stok 1–30 hari.');
  const db = adminDb();
  const end = JAKARTA_DAY(Date.now());
  const start = end - 14 * DAY;
  const [products,materials,purchases,movements,sales,vendors] = await Promise.all([
    db.collection('produk').where('business_id','==',businessId).get(),
    db.collection('materials').where('business_id','==',businessId).get(),
    db.collection('purchases').where('business_id','==',businessId).orderBy('createdAt','desc').limit(50).get(),
    db.collection('stock_movements').where('business_id','==',businessId).orderBy('createdAt','desc').limit(50).get(),
    db.collection('stock_movements').where('business_id','==',businessId).where('action','==','order_completed')
      .where('createdAt','>=',start).where('createdAt','<',end).get(),
    db.collection('contacts').where('business_id','==',businessId).where('kind','==','vendor').get(),
  ]);
  const sold = new Map<string,number>();
  const firstSale = new Map<string,number>();
  for (const movement of sales.docs) {
    const id = movement.get('productId');
    sold.set(id,(sold.get(id) ?? 0) + Number(movement.get('quantity') ?? 0));
    firstSale.set(id,Math.min(firstSale.get(id) ?? end,movement.get('createdAt')));
  }
  const names = new Map([
    ...products.docs.map(doc => [doc.ref.path,doc.get('product_name')] as const),
    ...materials.docs.map(doc => [doc.ref.path,doc.get('name')] as const),
  ]);
  return {
    targetDays, salesWindow: { start, end },
    products: products.docs.map(doc=>{
      const available = Number(doc.get('stock_available') ?? 0);
      const minimum = Number(doc.get('min_stock') ?? 0);
      const since = doc.get('inventoryStartedAt');
      const historyKnown = typeof since === 'number';
      // Hari kalender WIB sejak stok dicatat. Produk lama bisa punya penjualan sebelum tanggal itu.
      const from = historyKnown ? JAKARTA_DAY(Math.min(since,firstSale.get(doc.id) ?? end)) : end;
      const coveredDays = Math.max(0,Math.min(14,(end - from) / DAY));
      const averageDays = historyKnown ? coveredDays : 14;
      const recorded = sold.get(doc.id) ?? 0;
      const average = recorded / (averageDays || 1);
      return {
        id:doc.id,name:doc.get('product_name'),active:doc.get('is_active') === true,average,available,reserved:Number(doc.get('stock_reserved') ?? 0),
        low:available <= minimum, minimum, coveredDays, historyKnown, averageDays, sold:recorded,
        target: Math.ceil(average * targetDays), recommendation: Math.max(0, Math.ceil(average * targetDays) - available),
      };
    }),
    materials: materials.docs.map(doc=>({...doc.data(),id:doc.id})),
    purchases: purchases.docs.map(doc=>({...doc.data(),id:doc.id})),
    movements: movements.docs.map(doc=>({...doc.data(),id:doc.id,name:names.get(doc.get('target')) ?? 'Barang dihapus'})),
    vendors: vendors.docs.filter(doc=>!doc.get('archived')).map(doc=>({ id:doc.id, name:doc.get('name') })),
  };
}

export async function mutateInventory(session: Session, input: Record<string, unknown>) {
  const businessId = await sellerBusiness(session);
  const db = adminDb();
  const user = db.doc(`users/${session.uid}`);
  const shop = db.doc(`bisnis/${businessId}`);
  const token = text(input.key,'Kunci perubahan',16,80);
  const key = createHash('sha256').update(JSON.stringify([businessId,session.uid,token])).digest('hex');
  const operation = db.doc(`inventory_operations/${key}`);
  const fingerprint = JSON.stringify(input);
  return db.runTransaction(async tx => {
    const [member,business,previous] = await Promise.all([tx.get(user),tx.get(shop),tx.get(operation)]);
    if (member.get('role') !== 'seller' || member.get('business_id') !== businessId || business.get('owner_uid') !== session.uid) {
      throw new MarketplaceError('Akses toko berubah.',403);
    }
    if (previous.exists) {
      if (previous.get('fingerprint') !== fingerprint) throw new MarketplaceError('Kunci perubahan sudah digunakan.',409);
      return { id: previous.get('targetId') as string };
    }
    const now = Date.now();
    const owner = {business_id:businessId,actor_uid:session.uid,createdAt:now};
    let targetId: string;
    if (input.action === 'adjust') {
      const type = input.kind;
      if (type !== 'produk' && type !== 'materials') throw new MarketplaceError('Jenis stok tidak valid.');
      const target = db.doc(`${type}/${docId(input.id)}`);
      const value = input.delta;
      if (typeof value !== 'number' || value === 0) throw new MarketplaceError('Isi jumlah stok masuk atau keluar.');
      const delta = positive(Math.abs(value),'Jumlah stok',type==='produk') * Math.sign(value);
      const reason = text(input.reason,'Alasan',5,300);
      const snapshot = await tx.get(target);
      if (snapshot.get('business_id') !== businessId || snapshot.get('deletedAt')) throw new MarketplaceError('Barang tidak ditemukan.',404);
      const field = type === 'produk' ? 'stock_available' : 'stock';
      const before = Number(snapshot.get(field) ?? 0);
      const after = Math.round((before + delta) * 1000) / 1000;
      if (after < 0 || !Number.isFinite(after) || after > 1e12 || after === before) throw new MarketplaceError('Saldo stok tidak valid.',409);
      tx.update(target,{[field]:after, ...(type === 'produk' ? {
        stock_reserved:snapshot.get('stock_reserved') ?? 0,
        inventoryStartedAt:snapshot.get('inventoryStartedAt') ?? now,
      } : {})});
      tx.create(db.doc(`stock_movements/${key}`),{...owner,target:target.path,action:'adjusted',delta,before,after,reason});
      targetId = target.id;
    } else if (input.action === 'material') {
      const material = db.doc(`materials/${key}`);
      tx.create(material,{...owner,name:text(input.name,'Nama bahan',2,100),unit:text(input.unit,'Satuan',1,30),stock:0});
      targetId = material.id;
    } else if (input.action === 'purchase') {
      const materialId = docId(input.materialId);
      const vendorId = docId(input.vendorId);
      const purchasedAt = jakartaStart(input.purchasedAt);
      if (purchasedAt === null || purchasedAt > now || purchasedAt < FIRST_PURCHASE) throw new MarketplaceError('Tanggal pembelian tidak valid, terlalu lama, atau di masa depan.');
      const reference = text(input.reference ?? '','Referensi',0,200) || null;
      const amount = positive(input.quantity,'Kuantitas');
      if (Math.round(amount * 1000) / 1000 !== amount) throw new MarketplaceError('Jumlah bahan maksimal tiga angka desimal.');
      const unitCost = positive(input.unitCost,'Harga satuan',true);
      const total = Math.round(amount * unitCost);
      if (!Number.isSafeInteger(total) || total <= 0) throw new MarketplaceError('Total pembelian tidak valid.');
      const [material,vendor] = await Promise.all([tx.get(db.doc(`materials/${materialId}`)),tx.get(db.doc(`contacts/${vendorId}`))]);
      if (material.get('business_id') !== businessId || vendor.get('business_id') !== businessId || vendor.get('kind') !== 'vendor' || vendor.get('archived')) {
        throw new MarketplaceError('Pilih bahan dan vendor aktif milik toko ini.',403);
      }
      const purchase = db.doc(`purchases/${key}`);
      tx.create(purchase,{...owner,materialId,materialName:material.get('name'),vendorId,vendorName:vendor.get('name'),
        quantity:amount,unit:material.get('unit'),unitCost,total,purchasedAt,reference,status:'menunggu'});
      targetId = purchase.id;
    } else if (input.action === 'receive') {
      const purchase = db.doc(`purchases/${docId(input.id)}`);
      const snapshot = await tx.get(purchase);
      if (snapshot.get('business_id') !== businessId) throw new MarketplaceError('Pembelian tidak ditemukan.',404);
      if (snapshot.get('status') === 'diterima') return { id:purchase.id };
      const material = db.doc(`materials/${docId(snapshot.get('materialId'))}`);
      const record = await tx.get(material);
      if (record.get('business_id') !== businessId) throw new MarketplaceError('Bahan pembelian tidak ditemukan.',409);
      const before = Number(record.get('stock') ?? 0);
      const delta = Number(snapshot.get('quantity'));
      const after = Math.round((before+delta)*1000)/1000;
      if (!Number.isFinite(after) || after > 1e12) throw new MarketplaceError('Saldo bahan melebihi batas.',409);
      tx.update(material,{stock:after});
      tx.update(purchase,{status:'diterima',receivedAt:now,receivedBy:session.uid});
      tx.create(db.doc(`stock_movements/purchase_${purchase.id}`),{...owner,target:material.path,action:'purchase_received',delta,before,after,source_id:purchase.id});
      tx.create(db.doc(`ledger_entries/purchase_${purchase.id}`),{...owner,direction:'keluar',account:'persediaan',
        amount:snapshot.get('total'),source_type:'purchase',source_id:purchase.id,
        description:[`Pembelian ${snapshot.get('materialName')}`,snapshot.get('reference')].filter(Boolean).join(' · ')});
      targetId = purchase.id;
    } else throw new MarketplaceError('Tindakan inventaris tidak valid.');
    tx.create(operation,{...owner,fingerprint,targetId});
    return {id:targetId};
  });
}
