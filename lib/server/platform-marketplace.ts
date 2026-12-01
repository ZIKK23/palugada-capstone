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

// Ojek hanya penghubung: tidak ada tarif atau transaksi, jadi yang terukur adalah minat (klik "Chat pengemudi").
export async function ojekMetrics(days: number) {
  if (![7,30,90].includes(days)) throw new MarketplaceError('Pilih rentang 7, 30, atau 90 hari.');
  const db = adminDb();
  const today = Math.floor((Date.now()+OFFSET)/DAY)*DAY-OFFSET;
  const start = today - (days - 1)*DAY;
  const end = today + DAY;
  const [drivers, events] = await Promise.all([
    db.collection('ojek').limit(100).get(),
    db.collection('analytics_events').where('event_type','==','OJEK_CHAT_CLICK')
      .where('createdAt','>=',new Date(start)).where('createdAt','<',new Date(end)).limit(20001).get(),
  ]);
  if (events.size > 20000) throw new MarketplaceError('Pilih rentang lebih pendek untuk memuat seluruh klik.');
  const trend = new Map<string,{date:string;clicks:number}>();
  for (let time=start; time<end; time+=DAY) trend.set(localDate(time),{date:localDate(time),clicks:0});
  const names = new Map(drivers.docs.map(doc=>[doc.id,String(doc.get('name') ?? '')]));
  const perDriver = new Map<string,{id:string;name:string;clicks:number}>();
  const visitors = new Set<string>();
  for (const doc of events.docs) {
    const at = doc.get('createdAt')?.toMillis?.();
    const bucket = typeof at === 'number' ? trend.get(localDate(at)) : undefined;
    if (bucket) bucket.clicks++;
    const session = doc.get('session_id');
    if (typeof session === 'string' && session && session !== 'server-session') visitors.add(session);
    const id = String(doc.get('ojek_id') ?? '');
    if (!id) continue;
    const entry = perDriver.get(id) ?? {id,name:names.get(id) || String(doc.get('Top_Clicked_Item') || 'Kontak terhapus'),clicks:0};
    entry.clicks++;
    perDriver.set(id,entry);
  }
  const active = drivers.docs.filter(doc=>doc.get('active')===true).length;
  return {
    active,hidden:drivers.size-active,clicks:events.size,visitors:visitors.size,
    top:[...perDriver.values()].sort((a,b)=>b.clicks-a.clicks || a.name.localeCompare(b.name,'id')).slice(0,5),
    trend:[...trend.values()],
  };
}
