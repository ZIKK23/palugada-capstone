import 'server-only';
import { adminDb } from './admin';
import { contactKey, normalizedPhone } from './contact-identity';
import { docId, MarketplaceError } from './marketplace';
import { sellerBusiness } from './orders';
import type { Session } from './session';

export async function listContacts(session: Session, id: string | null) {
  const businessId = await sellerBusiness(session);
  const db = adminDb();
  if (id) {
    const contact = await db.doc(`contacts/${docId(id)}`).get();
    if (contact.get('business_id') !== businessId) throw new MarketplaceError('Kontak tidak ditemukan.',404);
    const history = await db.collection('orders').where('contactId','==',contact.id)
      .orderBy('createdAt','desc').limit(25).get();
    const orders = history.docs.filter(doc=>doc.get('businessId')===businessId)
      .map(doc=>({id:doc.id,total:doc.get('total'),createdAt:doc.get('createdAt'),status:doc.get('fulfillmentStatus')}));
    return { orders };
  }
  const snapshot = await db.collection('contacts').where('business_id','==',businessId).limit(200).get();
  return { contacts: snapshot.docs.map(doc=>({...doc.data(),id:doc.id})) };
}

export async function saveContact(session: Session, input: Record<string, unknown>) {
  const businessId = await sellerBusiness(session);
  const db = adminDb();
  const { name,kind,archived } = input;
  const phone = normalizedPhone(input.phone);
  if ((kind !== 'buyer' && kind !== 'vendor') || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100
    || (input.phone !== '' && !phone) || typeof archived !== 'boolean') throw new MarketplaceError('Nama, jenis kontak, atau nomor telepon tidak valid.');
  if (input.id === undefined && !phone) throw new MarketplaceError('Isi nomor kontak baru.');
  const ref = input.id === undefined ? db.collection('contacts').doc() : db.doc(`contacts/${docId(input.id)}`);
  await db.runTransaction(async tx => {
    const [shop,user,previous] = await Promise.all([
      tx.get(db.doc(`bisnis/${businessId}`)),tx.get(db.doc(`users/${session.uid}`)),tx.get(ref),
    ]);
    if (shop.get('owner_uid') !== session.uid || user.get('role') !== 'seller' || user.get('business_id') !== businessId) throw new MarketplaceError('Akses toko berubah.',403);
    if (input.id !== undefined && previous.get('business_id') !== businessId) throw new MarketplaceError('Kontak tidak ditemukan.',404);
    if (previous.exists && previous.get('kind') !== kind) throw new MarketplaceError('Jenis kontak tidak dapat diubah.');
    const phoneRef = (value: string) => db.doc(`contact_phone_links/${contactKey(businessId,kind,value)}`);
    const oldPhone = normalizedPhone(previous.get('phone'));
    const next = phone ? await tx.get(phoneRef(phone)) : null;
    if (next?.exists && next.get('contactId') !== ref.id) throw new MarketplaceError('Nomor sudah tersimpan untuk jenis kontak ini.',409);
    const old = oldPhone && oldPhone !== phone ? await tx.get(phoneRef(oldPhone)) : null;
    if (old?.get('contactId') === ref.id) tx.delete(old.ref);
    if (next && !next.exists) tx.create(next.ref,{contactId:ref.id});
    tx.set(ref,{ business_id:businessId, kind, name:name.trim(), phone, archived, createdAt:previous.get('createdAt') ?? Date.now(), updatedAt:Date.now() });
  });
  return { id:ref.id };
}
