import 'server-only';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import type { Order } from '@/lib/marketplace/contracts';
import type { Session } from './session';

type OrderAction = 'bukti' | 'terima_qris' | 'tolak_qris' | 'catat_tunai' |
  'proses' | 'siap' | 'antar' | 'selesai' | 'batal' | 'refund' | 'kedaluwarsa';

const allowedActions = new Set<OrderAction>([
  'bukti','terima_qris','tolak_qris','catat_tunai','proses','siap','antar','selesai','batal','refund','kedaluwarsa',
]);
const closed = (order: Order) => ['selesai','dibatalkan','kedaluwarsa'].includes(order.fulfillmentStatus);
export const openStatuses = ['menunggu','diproses','siap','dalam_pengantaran'];
const canExpire = (order: Order, now: number) =>
  order.paymentMethod === 'qris' && (order.paymentStatus === 'menunggu' || order.paymentStatus === 'ditolak')
  && order.fulfillmentStatus === 'menunggu' && order.paymentDeadlineAt !== null && order.paymentDeadlineAt <= now;

export async function sellerBusiness(session: Session): Promise<string> {
  const db = adminDb();
  const user = await db.doc(`users/${session.uid}`).get();
  const businessId = user.get('business_id');
  if (user.get('role') !== 'seller' || typeof businessId !== 'string' || !businessId || businessId.includes('/')) {
    throw new MarketplaceError('Toko belum ditautkan.', 403);
  }
  const business = await db.doc(`bisnis/${businessId}`).get();
  if (business.get('owner_uid') !== session.uid) throw new MarketplaceError('Akses toko ditolak.', 403);
  return businessId;
}

export async function buyerOrderUpdates(uid: string) {
  const document = await adminDb().collection('buyer_order_updates').doc(uid).get();
  return { revision: document.get('revision') ?? 0 };
}

export async function listOrders(session: Session, seller: boolean, status: string | null = null) {
  const db = adminDb();
  const value = seller ? await sellerBusiness(session) : session.uid;
  await expireOverdueOrders({ field: seller ? 'businessId' : 'buyerId', value });
  const open = openStatuses.filter(item => status === 'aktif' || status === item);
  if (seller && open.length) {
    // Semua pesanan terbuka, supaya daftarnya sama dengan jumlah di ringkasan. Diurutkan di sini agar tidak butuh indeks baru.
    const result = await db.collection('orders').where('businessId','==',value).where('fulfillmentStatus','in',open).get();
    return withBuyerNames(result.docs.map(doc => doc.data() as Order).sort((a,b) => b.createdAt - a.createdAt));
  }
  const result = await db.collection('orders').where(seller ? 'businessId' : 'buyerId','==',value)
    .orderBy('createdAt','desc').limit(50).get();
  const orders = result.docs.map(doc => doc.data() as Order);
  return seller ? withBuyerNames(orders) : orders;
}

/** Nama pembeli menurut kontak toko; hanya untuk tampilan seller. */
async function withBuyerNames(orders: Order[]): Promise<Order[]> {
  const db = adminDb();
  const ids = [...new Set(orders.flatMap(order => order.contactId ? [order.contactId] : []))];
  const contacts = ids.length ? await db.getAll(...ids.map(id => db.doc(`contacts/${id}`)),{fieldMask:['name']}) : [];
  const names = new Map(contacts.map(contact => [contact.id,contact.get('name')]));
  return orders.map(order => ({ ...order, buyerName: names.get(order.contactId ?? '') ?? order.address?.recipient ?? 'Pembeli' }));
}

export async function orderDetail(session: Session, id: unknown, seller: boolean) {
  const ref = adminDb().doc(`orders/${docId(id)}`);
  const order = (await ref.get()).data() as Order | undefined;
  if (!order) throw new MarketplaceError('Pesanan tidak ditemukan.',404);
  if (seller ? order.businessId !== await sellerBusiness(session) : order.buyerId !== session.uid) {
    throw new MarketplaceError('Akses pesanan ditolak.',403);
  }
  const [payment, history] = await Promise.all([
    ref.collection('private').doc('payment').get(), ref.collection('history').orderBy('createdAt','desc').limit(30).get(),
  ]);
  return {
    order: seller ? (await withBuyerNames([order]))[0] : order,
    qrisImage: seller ? null : payment.get('qrisImage') ?? null,
    proof: payment.get('proof') ?? null,
    history: history.docs.map(item => ({ ...item.data(), id: item.id })),
  };
}

function transition(order: Order, action: OrderAction, now: number) {
  const payment = order.paymentStatus;
  const fulfillment = order.fulfillmentStatus;
  const open = !closed(order);
  const conflict = () => { throw new MarketplaceError('Tindakan tidak tersedia untuk status pesanan ini.',409); };
  switch (action) {
    case 'bukti':
      if (order.paymentMethod !== 'qris' || order.paymentDeadlineAt === null || now >= order.paymentDeadlineAt
        || !open || !['menunggu','ditolak'].includes(payment)) return conflict();
      return { paymentStatus: 'bukti_dikirim' as const };
    case 'terima_qris':
    case 'tolak_qris':
      if (payment !== 'bukti_dikirim' || !open) return conflict();
      return { paymentStatus: action === 'terima_qris' ? 'lunas' as const : 'ditolak' as const };
    case 'catat_tunai':
      if (order.paymentMethod !== 'tunai' || payment !== 'menunggu'
        || !['siap','dalam_pengantaran'].includes(fulfillment)) return conflict();
      return { paymentStatus: 'lunas' as const };
    case 'proses':
      if (fulfillment !== 'menunggu' || (order.paymentMethod === 'qris' && payment !== 'lunas')) return conflict();
      return { fulfillmentStatus: 'diproses' as const };
    case 'siap':
      if (fulfillment !== 'diproses') return conflict();
      return { fulfillmentStatus: 'siap' as const };
    case 'antar':
      if (fulfillment !== 'siap' || order.fulfillmentMethod !== 'antar') return conflict();
      return { fulfillmentStatus: 'dalam_pengantaran' as const };
    case 'selesai':
      if (payment !== 'lunas' || fulfillment !== (order.fulfillmentMethod === 'antar' ? 'dalam_pengantaran' : 'siap')) return conflict();
      return { fulfillmentStatus: 'selesai' as const };
    case 'batal':
      if (!open) return conflict();
      return { fulfillmentStatus: 'dibatalkan' as const, ...(payment === 'lunas' ? { paymentStatus: 'refund_pending' as const } : {}) };
    case 'refund':
      if (fulfillment !== 'dibatalkan' || payment !== 'refund_pending') return conflict();
      return { paymentStatus: 'dikembalikan' as const };
    case 'kedaluwarsa':
      if (!canExpire(order,now)) return conflict();
      return { fulfillmentStatus: 'kedaluwarsa' as const };
  }
}

export async function updateOrder(session: Session, id: unknown, input: Record<string, unknown>, seller: boolean) {
  const action = input.action as OrderAction;
  if (!allowedActions.has(action)) throw new MarketplaceError('Tindakan pesanan tidak valid.');
  if (seller ? action === 'bukti' : action !== 'bukti' && action !== 'kedaluwarsa') {
    throw new MarketplaceError('Tindakan ini memerlukan akses yang berbeda.',403);
  }
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length > 500 || (['batal','tolak_qris','refund'].includes(action) && reason.length < 5)) {
    throw new MarketplaceError('Alasan harus terdiri dari 5–500 karakter.');
  }
  const proof = input.proof;
  if (action === 'bukti' && (typeof proof !== 'string' || proof.length > 400000
    || !/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(proof))) {
    throw new MarketplaceError('Pilih bukti pembayaran PNG, JPEG, atau WebP.');
  }
  const sellerId = seller ? await sellerBusiness(session) : null;
  return applyOrderAction(docId(id),action,reason,proof,session.uid,sellerId);
}

async function applyOrderAction(id: string, action: OrderAction, reason: string, proof: unknown, uid: string | null, sellerId: string | null) {
  const db = adminDb();
  const ref = db.doc(`orders/${id}`);
  return db.runTransaction(async tx => {
    const current = await tx.get(ref);
    const order = current.data() as Order | undefined;
    if (!order) throw new MarketplaceError('Pesanan tidak ditemukan.',404);
    if (uid && (sellerId ? order.businessId !== sellerId : order.buyerId !== uid)) throw new MarketplaceError('Akses pesanan ditolak.',403);
    if (sellerId) {
      const [shop,user] = await Promise.all([tx.get(db.doc(`bisnis/${sellerId}`)),tx.get(db.doc(`users/${uid}`))]);
      if (shop.get('owner_uid') !== uid || user.get('business_id') !== sellerId || user.get('role') !== 'seller') {
        throw new MarketplaceError('Akses toko berubah.',403);
      }
    }
    const now = Date.now();
    const changes = transition(order,action,now);
    const finance = action === 'selesai' ? await tx.get(ref.collection('private').doc('finance')) : null;
    if (['selesai','batal','kedaluwarsa'].includes(action)) {
      const unitsById = new Map(order.items.map(item => [item.productId,item.quantity]));
      const products = await tx.getAll(...order.items.map(item => db.doc(`produk/${item.productId}`)));
      for (const product of products) {
        const reserved = product.get('stock_reserved');
        const available = product.get('stock_available');
        const units = unitsById.get(product.id)!;
        if (!product.exists || !Number.isSafeInteger(reserved) || reserved < units || !Number.isSafeInteger(available) || available < 0) {
          throw new MarketplaceError('Saldo stok perlu direkonsiliasi sebelum pesanan dapat diperbarui.',409);
        }
        tx.update(product.ref, { stock_reserved: reserved - units, ...(action === 'selesai' ? {} : { stock_available: available + units }) });
        tx.create(db.collection('stock_movements').doc(),{
          business_id:order.businessId,actor_uid:uid ?? 'system',target:product.ref.path,productId:product.id,
          action:action === 'selesai' ? 'order_completed' : 'order_released',
          delta:action === 'selesai' ? 0 : units,reservedDelta:-units,quantity:units,source_id:order.id,createdAt:now,
        });
      }
    }
    if (action === 'bukti') tx.set(ref.collection('private').doc('payment'),{ proof, submittedAt: now },{merge:true});
    if (['terima_qris','catat_tunai','refund'].includes(action)) {
      const refund = action === 'refund';
      tx.create(db.doc(`ledger_entries/order_${order.id}_${refund ? 'refund' : 'payment'}`), {
        business_id: order.businessId, direction: refund ? 'keluar' : 'masuk',
        amount: order.total, gross: order.subtotal, discount: order.discount ?? 0, deliveryFee: order.deliveryFee,
        account: order.paymentMethod, source_type: 'order', source_id: order.id,
        createdAt: now, actor_uid: uid, description: refund ? reason : 'Pembayaran pesanan',
      });
    }
    if (finance) {
      const cost = finance.get('cogs');
      tx.create(db.doc(`ledger_entries/order_${order.id}_cogs`),{
        business_id:order.businessId,direction:'nonkas',account:'harga_modal',amount:cost ?? 0,cost_known:typeof cost==='number',
        recognizedRevenue:order.total,source_type:'order',source_id:order.id,description:'Pendapatan dan harga modal pesanan selesai',createdAt:now,actor_uid:uid,
      });
    }
    tx.update(ref,{...changes,updatedAt:now});
    if (sellerId && order.buyerId) {
      tx.set(db.collection('buyer_order_updates').doc(order.buyerId), { revision: FieldValue.increment(1) }, { merge: true });
    }
    tx.create(ref.collection('history').doc(), {
      action, actorId: uid ?? 'system', createdAt: now, reason: reason || null,
      paymentStatus: changes.paymentStatus ?? order.paymentStatus,
      fulfillmentStatus: changes.fulfillmentStatus ?? order.fulfillmentStatus,
    });
    return { ...order, ...changes, updatedAt: now };
  });
}

type ExpirationScope = { field: 'businessId' | 'buyerId'; value: string };

export async function overdueOrderIds(scope?: ExpirationScope, transaction?: Transaction) {
  let query = adminDb().collection('orders')
    .where('fulfillmentStatus','==','menunggu')
    .where('paymentStatus','in',['menunggu','ditolak'])
    .where('paymentDeadlineAt','>',0).where('paymentDeadlineAt','<=',Date.now())
    .orderBy('paymentDeadlineAt');
  if (scope) query = query.where(scope.field,'==',scope.value);
  query = query.limit(scope ? 10 : 50);
  const pending = transaction ? await transaction.get(query) : await query.get();
  return pending.docs.map(order => order.id);
}

export async function expireOrderIds(ids: string[]) {
  let expired = 0;
  let skipped = 0;
  for (const id of ids) {
    try {
      await applyOrderAction(id,'kedaluwarsa','Pembayaran melewati tenggat.',undefined,null,null);
      expired++;
    } catch (error) {
      if (!(error instanceof MarketplaceError) || (error.status !== 409 && error.status !== 404)) throw error;
      skipped++;
    }
  }
  return { expired, skipped };
}

export async function expireOverdueOrders(scope?: ExpirationScope) {
  return expireOrderIds(await overdueOrderIds(scope));
}
