import 'server-only';
import { createHash } from 'node:crypto';
import { adminDb } from './admin';
import { MarketplaceError } from './marketplace';
import { sellerBusiness } from './orders';
import type { Session } from './session';

const allowedExpenseAccounts = ['operasional','transportasi','lainnya'];
const timezone = 7 * 3_600_000;
const day = 86_400_000;
const jktDate = (time: number) => new Date(time + timezone).toISOString().slice(0,10);

function date(value: string, label: string) {
  const time = Date.parse(`${value}T00:00:00+07:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(time) || jktDate(time)!==value) {
    throw new MarketplaceError(`${label} tidak valid.`);
  }
  return time;
}

export async function sellerFinances(session: Session, params: URLSearchParams) {
  const businessId = await sellerBusiness(session);
  const now = Date.now();
  const endDate = params.get('end') || jktDate(now);
  const startDate = params.get('start') || jktDate(now - 29 * day);
  const start = date(startDate,'Tanggal awal');
  const end = date(endDate,'Tanggal akhir') + day;
  if (end <= start || end - start > 90 * day) throw new MarketplaceError('Periode maksimal 90 hari.');
  const db = adminDb();
  const source = params.get('source') || '';
  if (source && !['order','purchase','manual'].includes(source)) throw new MarketplaceError('Sumber jurnal tidak valid.');
  const [ledger,orders,products] = await Promise.all([
    db.collection('ledger_entries').where('business_id','==',businessId)
      .where('createdAt','>=',start).where('createdAt','<',end).orderBy('createdAt','desc').limit(1001).get(),
    db.collection('orders').where('businessId','==',businessId).where('fulfillmentStatus','in',['menunggu','diproses','siap','dalam_pengantaran']).count().get(),
    db.collection('produk').where('business_id','==',businessId).where('is_active','==',true).get(),
  ]);
  if (ledger.size > 1000) throw new MarketplaceError('Pilih periode yang lebih pendek untuk memuat seluruh jurnal.');
  const records = ledger.docs.map(doc=>({
    id:doc.id, direction:String(doc.get('direction')), amount:Number(doc.get('amount')), gross:Number(doc.get('gross') ?? 0),
    discount:Number(doc.get('discount') ?? 0), account:String(doc.get('account')), source:String(doc.get('source_type')), sourceId:String(doc.get('source_id') ?? ''),
    date:Number(doc.get('createdAt')), description:String(doc.get('description')), costKnown:doc.get('cost_known') !== false,
    recognizedRevenue:Number(doc.get('recognizedRevenue') ?? 0),
  }));
  const entries = records.filter(record=>!source || record.source===source);
  const totals = { gross:0,discount:0,income:0,expenses:0,refunds:0,purchases:0,operating:0,cogs:0,unknownCosts:0,revenue:0 };
  const trend = new Map<string,{date:string;income:number;expenses:number}>();
  for (let time=start; time<end; time+=day) trend.set(jktDate(time),{date:jktDate(time),income:0,expenses:0});
  // Laba dihitung dari semua jurnal; filter sumber hanya memengaruhi arus kas dan daftar.
  for (const record of records) {
    if (record.direction==='keluar' && record.source==='manual') totals.operating += record.amount;
    else if (record.direction==='nonkas' && record.account==='harga_modal') {
      totals.cogs += record.amount;
      totals.revenue += record.recognizedRevenue;
      if (!record.costKnown) totals.unknownCosts++;
    }
  }
  for (const entry of entries) {
    const bucket = trend.get(jktDate(entry.date))!;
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
    activeOrders:orders.data().count,
    activeProducts:products.size,
    lowStock:products.docs.filter(doc=>Number(doc.get('stock_available') ?? 0)<=Number(doc.get('min_stock') ?? 0)).length,
  };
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
    const [shop,user,previous] = await Promise.all([tx.get(db.doc(`bisnis/${businessId}`)),tx.get(db.doc(`users/${session.uid}`)),tx.get(entry)]);
    if (shop.get('owner_uid')!==session.uid || user.get('role')!=='seller' || user.get('business_id')!==businessId) {
      throw new MarketplaceError('Akses toko berubah.',403);
    }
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
