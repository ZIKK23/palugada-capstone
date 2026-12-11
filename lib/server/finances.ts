import 'server-only';
import { createHash } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { jakartaDate, jakartaStart } from '@/lib/marketplace/dates';
import { adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import { openStatuses, sellerBusiness } from './orders';
import type { Session } from './session';

const allowedExpenseAccounts = ['bahan_baku','operasional','transportasi','lainnya'];
const day = 86_400_000;

function date(value: string, label: string) {
  const time = jakartaStart(value);
  if (time === null) throw new MarketplaceError(`${label} tidak valid.`);
  return time;
}

const reversalId = (entryId: string) => `${entryId}_reversal`;

async function verifyOwner(tx: Transaction, db: Firestore, session: Session, businessId: string) {
  const [shop,user] = await Promise.all([tx.get(db.doc(`bisnis/${businessId}`)),tx.get(db.doc(`users/${session.uid}`))]);
  if (shop.get('owner_uid')!==session.uid || user.get('role')!=='seller' || user.get('business_id')!==businessId) {
    throw new MarketplaceError('Akses toko berubah.',403);
  }
}

function period(params: URLSearchParams) {
  const now = Date.now();
  const endDate = params.get('end') || jakartaDate(now);
  const startDate = params.get('start') || jakartaDate(now - 29 * day);
  const start = date(startDate,'Tanggal awal');
  const end = date(endDate,'Tanggal akhir') + day;
  if (end <= start || end - start > 90 * day) throw new MarketplaceError('Periode maksimal 90 hari.');
  return {startDate,endDate,start,end};
}

async function shopCounts(businessId: string) {
  const db = adminDb();
  const [orders,newOrders,products,materials] = await Promise.all([
    db.collection('orders').where('businessId','==',businessId).where('fulfillmentStatus','in',openStatuses).count().get(),
    db.collection('orders').where('businessId','==',businessId).where('fulfillmentStatus','==','menunggu').count().get(),
    db.collection('produk').where('business_id','==',businessId).where('is_active','==',true).get(),
    db.collection('materials').where('business_id','==',businessId).get(),
  ]);
  const lowProducts = products.docs.filter(doc=>!doc.get('deletedAt') && Number(doc.get('stock_available') ?? 0)<=Number(doc.get('min_stock') ?? 0)).length;
  const lowMaterials = materials.docs.filter(doc=>!doc.get('product_id') && !doc.get('archived') && !doc.get('deletedAt') && doc.get('replenishment_enabled')===true && Number(doc.get('stock') ?? 0)<=Number(doc.get('min_stock') ?? 0)).length;
  return {
    activeOrders:orders.data().count,
    newOrders:newOrders.data().count,
    activeProducts:products.size,
    lowStock:lowProducts + lowMaterials,
  };
}

/** Jurnal dan totalnya dalam satu periode, atau null bila melebihi 1.000 baris. */
async function ledgerReport(businessId: string, params: URLSearchParams) {
  const {startDate,endDate,start,end} = period(params);
  const source = params.get('source') || '';
  if (source && !['order','purchase','manual'].includes(source)) throw new MarketplaceError('Sumber jurnal tidak valid.');
  const ledger = await adminDb().collection('ledger_entries').where('business_id','==',businessId)
    .where('createdAt','>=',start).where('createdAt','<',end).orderBy('createdAt','desc').limit(1001).get();
  if (ledger.size > 1000) return null;
  const records = ledger.docs.map(doc=>({
    id:doc.id, direction:String(doc.get('direction')), amount:Number(doc.get('amount')), gross:Number(doc.get('gross') ?? 0),
    discount:Number(doc.get('discount') ?? 0), account:String(doc.get('account')), source:String(doc.get('source_type')), sourceId:String(doc.get('source_id') ?? ''),
    date:Number(doc.get('createdAt')), description:String(doc.get('description')), costKnown:doc.get('cost_known') !== false,
    recognizedRevenue:Number(doc.get('recognizedRevenue') ?? 0), reversalOf:(doc.get('reversal_of') as string | undefined) ?? null,
  }));
  const entries = records.filter(record=>!source || record.source===source);
  const totals = { gross:0,discount:0,income:0,expenses:0,refunds:0,purchases:0,operating:0,cogs:0,unknownCosts:0,revenue:0 };
  const trend = new Map<string,{date:string;income:number;expenses:number;revenue:number}>();
  for (let time=start; time<end; time+=day) trend.set(jakartaDate(time),{date:jakartaDate(time),income:0,expenses:0,revenue:0});
  // Laba dihitung dari semua jurnal; filter sumber hanya memengaruhi arus kas dan daftar.
  for (const record of records) {
    if (record.direction==='keluar' && record.source==='manual') totals.operating += record.amount;
    else if (record.direction==='nonkas' && record.account==='harga_modal') {
      totals.cogs += record.amount;
      totals.revenue += record.recognizedRevenue;
      trend.get(jakartaDate(record.date))!.revenue += record.recognizedRevenue;
      if (!record.costKnown) totals.unknownCosts++;
    }
  }
  for (const entry of entries) {
    const bucket = trend.get(jakartaDate(entry.date))!;
    if (entry.direction==='masuk') {
      totals.income += entry.amount;
      totals.gross += entry.gross;
      totals.discount += entry.discount;
      bucket.income += entry.amount;
    } else if (entry.direction==='keluar') {
      totals.expenses += entry.amount;
      bucket.expenses += entry.amount;
      if (entry.source==='order') totals.refunds += entry.amount;
      else if (entry.source==='purchase') totals.purchases += entry.amount;
    }
  }
  return {
    start:startDate,end:endDate,entries,totals,trend:[...trend.values()],
    cashFlow:totals.income-totals.expenses,
    estimate:totals.unknownCosts ? null : totals.revenue - totals.operating - totals.cogs,
  };
}

export async function sellerFinances(session: Session, params: URLSearchParams) {
  const businessId = await sellerBusiness(session);
  const [report,counts] = await Promise.all([ledgerReport(businessId,params),shopCounts(businessId)]);
  if (!report) throw new MarketplaceError('Pilih periode yang lebih pendek untuk memuat seluruh jurnal.');
  const db = adminDb();
  // Jurnal balik bisa berada di luar periode, jadi diperiksa lewat ID tetapnya.
  const manual = report.entries.filter(entry=>entry.source==='manual' && !entry.reversalOf);
  const reversals = manual.length ? await db.getAll(...manual.map(entry=>db.doc(`ledger_entries/${reversalId(entry.id)}`)),{fieldMask:['reversal_of']}) : [];
  const reversed = new Set(reversals.filter(doc=>doc.exists).map(doc=>doc.get('reversal_of')));
  return {...report,...counts,entries:report.entries.map(entry=>({...entry,reversed:reversed.has(entry.id)}))};
}

/** Ringkasan tanpa daftar jurnal. Jumlah pesanan dan produk tetap ada walau jurnal periode itu terlalu banyak. */
export async function sellerSummary(session: Session, params: URLSearchParams) {
  const businessId = await sellerBusiness(session);
  const {startDate,endDate} = period(params);
  const [report,counts] = await Promise.all([ledgerReport(businessId,params),shopCounts(businessId)]);
  return {...counts,start:startDate,end:endDate,ledger:report && {totals:report.totals,trend:report.trend}};
}

export async function addExpense(session: Session, input: Record<string,unknown>) {
  const businessId = await sellerBusiness(session);
  const {key,amount,description,account} = input;
  if (typeof key!=='string' || key.length<16 || key.length>80 || typeof amount!=='number' || !Number.isSafeInteger(amount)
    || amount<=0 || amount>1e12 || typeof account!=='string' || !allowedExpenseAccounts.includes(account)
    || typeof description!=='string' || description.trim().length<5 || description.length>300) {
    throw new MarketplaceError('Isi kategori, jumlah, dan keterangan pengeluaran yang valid.');
  }
  const db = adminDb();
  const id = createHash('sha256').update(JSON.stringify([businessId,session.uid,key])).digest('hex');
  const entry = db.doc(`ledger_entries/manual_${id}`);
  const fingerprint = JSON.stringify([account,amount,description.trim()]);
  await db.runTransaction(async tx=>{
    await verifyOwner(tx,db,session,businessId);
    const previous = await tx.get(entry);
    if (previous.exists) {
      if (previous.get('fingerprint')!==fingerprint) throw new MarketplaceError('Kunci pengeluaran sudah dipakai.',409);
      return;
    }
    const createdAt = Date.now();
    tx.create(entry,{business_id:businessId,direction:'keluar',amount,description:description.trim(),account,
      source_type:'manual',source_id:id,createdAt,actor_uid:session.uid,fingerprint});
    tx.create(db.collection('audit_logs').doc(),{business_id:businessId,actor_uid:session.uid,action:'expense.create',target:entry.path,createdAt});
  });
  return {id:entry.id};
}

/** Membatalkan pengeluaran manual lewat jurnal balik. Entri asal tidak diubah; nilai yang benar dicatat sebagai pengeluaran baru. */
export async function reverseExpense(session: Session, input: Record<string,unknown>) {
  const businessId = await sellerBusiness(session);
  const reason = typeof input.reason==='string' ? input.reason.trim() : '';
  if (reason.length<5 || reason.length>300) throw new MarketplaceError('Alasan harus 5–300 karakter.');
  const db = adminDb();
  const original = db.doc(`ledger_entries/${docId(input.id)}`);
  const reversal = db.doc(`ledger_entries/${reversalId(original.id)}`);
  await db.runTransaction(async tx=>{
    await verifyOwner(tx,db,session,businessId);
    const [entry,previous] = await Promise.all([tx.get(original),tx.get(reversal)]);
    if (!entry.exists || entry.get('business_id')!==businessId) throw new MarketplaceError('Pengeluaran tidak ditemukan.',404);
    if (entry.get('source_type')!=='manual' || entry.get('reversal_of')) throw new MarketplaceError('Hanya pengeluaran manual yang bisa dibatalkan.',409);
    if (previous.exists) {
      if (previous.get('reason')!==reason) throw new MarketplaceError('Pengeluaran ini sudah dibatalkan.',409);
      return;
    }
    const createdAt = Date.now();
    // Nilai negatif pada arah keluar, supaya jumlah baris buku besar tetap sama dengan ringkasan.
    tx.create(reversal,{business_id:businessId,direction:'keluar',amount:-Number(entry.get('amount')),account:entry.get('account'),
      description:`Pembatalan: ${entry.get('description')} · ${reason}`,reason,reversal_of:original.id,
      source_type:'manual',source_id:entry.get('source_id'),createdAt,actor_uid:session.uid});
    tx.create(db.collection('audit_logs').doc(),{business_id:businessId,actor_uid:session.uid,action:'expense.reverse',target:original.path,reason,createdAt});
  });
  return {id:reversal.id};
}
