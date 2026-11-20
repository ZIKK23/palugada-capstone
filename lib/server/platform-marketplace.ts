import 'server-only';
import { adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import { normalizedPhone } from './contact-identity';
import type { Session } from './session';
import type { DriverListing } from '@/lib/marketplace/ojek';

const DAY = 86_400_000;
const OFFSET = 7 * 3_600_000;
const localDate = (value: number) => new Date(value + OFFSET).toISOString().slice(0,10);

function required(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new MarketplaceError(`${label} harus ${min}–${max} karakter.`);
  }
  return value.trim();
}

export async function listDriverListings() {
  const snapshot = await adminDb().collection('ojek').limit(100).get();
  return snapshot.docs.map(doc=>({...doc.data(),id:doc.id}) as DriverListing);
}

export async function saveDriverListing(session: Session, input: Record<string,unknown>) {
  const db = adminDb();
  const ref = input.id ? db.doc(`ojek/${docId(input.id)}`) : db.collection('ojek').doc();
  const phone = normalizedPhone(input.phone);
  if (!phone || typeof input.active !== 'boolean') throw new MarketplaceError('Nomor WhatsApp atau status tidak valid.');
  const data = {
    name:required(input.name,'Nama',2,100),description:required(input.description,'Deskripsi',3,400),
    hours:required(input.hours,'Jam operasional',3,100),phone,active:input.active,
  };
  await db.runTransaction(async tx => {
    const [user,existing] = await Promise.all([tx.get(db.doc(`users/${session.uid}`)),tx.get(ref)]);
    if (user.get('role') !== 'superadmin') throw new MarketplaceError('Akses ditolak.',403);
    if (input.id && !existing.exists) throw new MarketplaceError('Kontak Ojek tidak ditemukan.',404);
    if (!existing.exists && (await tx.get(db.collection('ojek').limit(100))).size >= 100) throw new MarketplaceError('Batas direktori 100 kontak.');
    tx.set(ref,{...data,updatedAt:Date.now()});
    tx.create(db.collection('audit_logs').doc(),{
      actor_uid:session.uid,action:existing.exists ? 'ojek.update' : 'ojek.create',target:ref.path,createdAt:Date.now(),
    });
  });
  return {id:ref.id};
}

export async function removeDriverListing(session: Session, id: unknown) {
  const db = adminDb();
  const ref = db.doc(`ojek/${docId(id)}`);
  await db.runTransaction(async tx => {
    const [user,existing] = await Promise.all([tx.get(db.doc(`users/${session.uid}`)),tx.get(ref)]);
    if (user.get('role') !== 'superadmin') throw new MarketplaceError('Akses ditolak.',403);
    if (!existing.exists) return;
    tx.delete(ref);
    tx.create(db.collection('audit_logs').doc(),{actor_uid:session.uid,action:'ojek.delete',target:ref.path,createdAt:Date.now()});
  });
}

export async function moderateReview(session: Session, input: Record<string,unknown>) {
  const reason = required(input.reason,'Alasan moderasi',5,500);
  const db = adminDb();
  const ref = db.doc(`ulasan/${docId(input.id)}`);
  await db.runTransaction(async tx => {
    const [user,review] = await Promise.all([tx.get(db.doc(`users/${session.uid}`)),tx.get(ref)]);
    if (user.get('role') !== 'superadmin') throw new MarketplaceError('Akses ditolak.',403);
    if (!review.exists) throw new MarketplaceError('Ulasan tidak ditemukan.',404);
    const now = Date.now();
    tx.create(db.doc(`review_archive/${ref.id}`),{ original:review.data(),actor_uid:session.uid, reason, archivedAt:now });
    tx.delete(ref);
    tx.create(db.collection('audit_logs').doc(),{
      actor_uid:session.uid,action:'review.moderate',target:ref.path,reason,createdAt:now,
    });
  });
}

export async function platformMetrics(days: number) {
  if (![7,30,90].includes(days)) throw new MarketplaceError('Pilih rentang 7, 30, atau 90 hari.');
  const db = adminDb();
  const today = Math.floor((Date.now()+OFFSET)/DAY)*DAY-OFFSET;
  const start = today - (days - 1)*DAY;
  const end = today + DAY;
  const [activeSellers, applications, orders] = await Promise.all([
    db.collection('bisnis').where('is_active','==',true).where('owner_uid','>', '').count().get(),
    db.collection('seller_applications').where('submittedAt','>=',new Date(start)).where('submittedAt','<',new Date(end)).count().get(),
    db.collection('orders').where('createdAt','>=',start).where('createdAt','<',end).limit(5001).get(),
  ]);
  if (orders.size > 5000) throw new MarketplaceError('Pilih rentang lebih pendek untuk memuat seluruh pesanan.');
  const trend = new Map<string,{date:string;orders:number;cancelled:number;gmv:number}>();
  for (let time=start; time<end; time+=DAY) trend.set(localDate(time),{date:localDate(time),orders:0,cancelled:0,gmv:0});
  for (const doc of orders.docs) {
    const bucket = trend.get(localDate(doc.get('createdAt')))!;
    bucket.orders++;
    if (['dibatalkan','kedaluwarsa'].includes(doc.get('fulfillmentStatus'))) bucket.cancelled++;
    else if (doc.get('paymentStatus')==='lunas') bucket.gmv += Math.max(0,Number(doc.get('subtotal') ?? 0)-Number(doc.get('discount') ?? 0));
  }
  return {activeSellers:activeSellers.data().count,applications:applications.data().count,orders:orders.size,
    gmv:[...trend.values()].reduce((sum,day)=>sum+day.gmv,0),
    cancelled:[...trend.values()].reduce((sum,day)=>sum+day.cancelled,0),trend:[...trend.values()]};
}
