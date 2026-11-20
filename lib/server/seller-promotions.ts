import 'server-only';
import { adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import { sellerBusiness } from './orders';
import type { Promotion } from '@/lib/marketplace/promotions';
import type { Session } from './session';

export async function listPromotions(session: Session) {
  const businessId = await sellerBusiness(session);
  const db = adminDb();
  const [promotions,products] = await Promise.all([
    db.collection('promos').where('business_id','==',businessId).limit(100).get(),
    db.collection('produk').where('business_id','==',businessId).get(),
  ]);
  return {
    promotions: promotions.docs.map(doc=>({...doc.data(),id:doc.id})),
    products: products.docs.filter(doc=>!doc.get('deletedAt')).map(doc=>({id:doc.id,name:String(doc.get('product_name') ?? '')})),
  };
}

export async function savePromotion(session: Session, input: Record<string, unknown>) {
  const businessId = await sellerBusiness(session);
  const db = adminDb();
  const promos = db.collection('promos');
  const promotionRef = input.id === undefined ? promos.doc() : promos.doc(docId(input.id));
  const { name,type,amount,startsAt,endsAt,active } = input;
  if (typeof name !== 'string' || name.trim().length < 3 || name.trim().length > 100) throw new MarketplaceError('Nama promo harus 3–100 karakter.');
  if ((type !== 'fixed' && type !== 'percent') || typeof amount !== 'number' || !Number.isSafeInteger(amount)
    || amount <= 0 || amount > (type === 'percent' ? 100 : 1e12)) throw new MarketplaceError('Nilai potongan tidak valid.');
  if (typeof startsAt !== 'number' || typeof endsAt !== 'number' || !Number.isSafeInteger(startsAt) || !Number.isSafeInteger(endsAt)
    || startsAt <= 0 || endsAt <= startsAt || endsAt > 8e15 || typeof active !== 'boolean') throw new MarketplaceError('Atur periode dan status promo yang valid.');
  if (!Array.isArray(input.productIds) || !input.productIds.length || input.productIds.length > 30) throw new MarketplaceError('Pilih 1–30 produk.');
  const productIds = [...new Set(input.productIds.map(docId))];
  const promotion: Omit<Promotion,'id'> = {name:name.trim(),type,amount,startsAt,endsAt,active,productIds};
  await db.runTransaction(async tx => {
    const [shop,user,previous] = await Promise.all([
      tx.get(db.doc(`bisnis/${businessId}`)),tx.get(db.doc(`users/${session.uid}`)),tx.get(promotionRef),
    ]);
    if (shop.get('owner_uid') !== session.uid || user.get('role') !== 'seller' || user.get('business_id') !== businessId) throw new MarketplaceError('Akses toko berubah.',403);
    if (input.id !== undefined && !previous.exists) throw new MarketplaceError('Promo tidak ditemukan.',404);
    if (previous.exists && previous.get('business_id') !== businessId) throw new MarketplaceError('Promo bukan milik toko ini.',403);
    const products = await tx.getAll(...productIds.map(id=>db.doc(`produk/${id}`)));
    if (products.some(product=>!product.exists || product.get('business_id')!==businessId || product.get('deletedAt'))) throw new MarketplaceError('Pilih produk milik toko Anda.');
    if (!previous.exists && (await tx.get(promos.where('business_id','==',businessId).limit(100))).size >= 100) throw new MarketplaceError('Toko sudah memiliki 100 promo.');
    tx.set(promotionRef,{...promotion,business_id:businessId,updatedAt:Date.now()});
    tx.create(db.collection('audit_logs').doc(),{actor_uid:session.uid,business_id:businessId,action:previous.exists?'promo.update':'promo.create',target:promotionRef.path,createdAt:Date.now()});
  });
  return { id: promotionRef.id };
}
