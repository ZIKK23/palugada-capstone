import 'server-only';
import { expireOrderIds, overdueOrderIds } from './orders';
import { createHash } from 'node:crypto';
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import type { CheckoutGroup, CheckoutPreview, CheckoutSelection, DeliveryAddress, Order, OrderItem } from '@/lib/marketplace/contracts';
import { appliedDiscount, type Promotion } from '@/lib/marketplace/promotions';
import { shopCheckoutOptions, validMoney } from '@/lib/marketplace/admin-metrics';
import { contactKey, normalizedPhone } from './contact-identity';

export class MarketplaceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const MAX_ITEMS = 30;
const MAX_QUANTITY = 99;
const PAY_WINDOW_MS = 24 * 60 * 60 * 1000;

export function docId(value: unknown): string {
  if (typeof value !== 'string' || !/^[^/\u0000-\u001f]{1,128}$/.test(value) || value === '.' || value === '..' || /^__.*__$/.test(value)) {
    throw new MarketplaceError('ID tidak valid.');
  }
  return value;
}

export function quantity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_QUANTITY) {
    throw new MarketplaceError('Jumlah harus bilangan bulat antara 0 dan 99.');
  }
  return value;
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MarketplaceError('Formulir tidak valid.');
  return value as Record<string, unknown>;
}

function field(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new MarketplaceError(`${label} harus ${min}–${max} karakter.`);
  }
  return value.trim();
}

export async function saveAddress(uid: string, input: Record<string, unknown>) {
  const db = adminDb();
  const collection = db.collection(`users/${uid}/addresses`);
  const ref = input.id === undefined ? collection.doc() : collection.doc(docId(input.id));
  const phone = field(input.phone, 10, 15, 'Nomor telepon');
  if (!/^(08|62)[0-9]{8,13}$/.test(phone)) throw new MarketplaceError('Nomor telepon harus diawali 08 atau 62.');
  const address = {
    label: field(input.label, 2, 40, 'Label alamat'),
    recipient: field(input.recipient, 2, 100, 'Nama penerima'),
    phone,
    address: field(input.address, 10, 500, 'Alamat'),
  };
  await db.runTransaction(async tx => {
    const existing = await tx.get(ref);
    if (input.id !== undefined && !existing.exists) throw new MarketplaceError('Alamat tidak ditemukan.', 404);
    if (!existing.exists) {
      const addresses = await tx.get(collection.limit(10));
      if (addresses.size >= 10) throw new MarketplaceError('Maksimal 10 alamat tersimpan.');
    }
    tx.set(ref, address);
  });
  return { id: ref.id, ...address };
}

export async function listAddresses(uid: string): Promise<DeliveryAddress[]> {
  const snap = await adminDb().collection(`users/${uid}/addresses`).limit(10).get();
  return snap.docs.map(address => ({ ...address.data(), id: address.id }) as DeliveryAddress);
}

export async function removeAddress(uid: string, id: unknown) {
  await adminDb().doc(`users/${uid}/addresses/${docId(id)}`).delete();
}

export async function setCartItem(uid: string, id: unknown, amount: unknown, add = false) {
  const productId = docId(id);
  const units = quantity(amount);
  const db = adminDb();
  const cart = db.collection(`users/${uid}/cart_items`);
  const item = cart.doc(productId);
  await db.runTransaction(async tx => {
    if (!units && !add) {
      tx.delete(item);
      return;
    }
    const [product, current] = await Promise.all([tx.get(db.doc(`produk/${productId}`)), tx.get(item)]);
    const next = add ? quantity((current.get('quantity') ?? 0) + units) : units;
    if (!product.exists || product.get('is_active') !== true || product.get('deletedAt')) {
      throw new MarketplaceError('Produk ini sudah tidak tersedia.', 409);
    }
    const businessId = product.get('business_id');
    if (typeof businessId === 'string' && businessId && !businessId.includes('/')) {
      rejectOwnShop(await tx.get(db.doc(`bisnis/${businessId}`)), uid);
    }
    if (!next || !Number.isSafeInteger(product.get('stock_available')) || product.get('stock_available') < next) {
      throw new MarketplaceError('Stok produk tidak cukup.', 409);
    }
    if (!current.exists && (await tx.get(cart.limit(MAX_ITEMS))).size >= MAX_ITEMS) {
      throw new MarketplaceError(`Maksimal ${MAX_ITEMS} produk dalam satu keranjang.`);
    }
    tx.set(item, { quantity: next });
  });
}

function productItem(product: DocumentSnapshot, units: number): OrderItem {
  const name = product.get('product_name');
  const price = product.get('product_price');
  if (!product.exists || product.get('is_active') !== true || product.get('deletedAt')
      || typeof name !== 'string' || !validMoney(price)) {
    throw new MarketplaceError('Ada produk yang sudah tidak tersedia. Perbarui keranjang.', 409);
  }
  return { productId: product.id, name, price, quantity: units };
}

function rejectOwnShop(shop: DocumentSnapshot, uid: string) {
  if (shop.get('owner_uid') === uid) throw new MarketplaceError('Produk dari toko sendiri tidak bisa dibeli.', 409);
}

function shopOptions(shop: DocumentSnapshot, uid: string): CheckoutGroup {
  rejectOwnShop(shop, uid);
  if (!shop.exists || shop.get('is_active') !== true || shop.get('deletedAt')) {
    throw new MarketplaceError('Ada toko yang tidak lagi menerima pesanan.', 409);
  }
  const { paymentOptions, fulfillmentOptions, deliveryFee } = shopCheckoutOptions({
    payment_cash: shop.get('payment_cash'), payment_qris: shop.get('payment_qris'), qris_image_url: shop.get('qris_image_url'),
    fulfillment_pickup: shop.get('fulfillment_pickup'), fulfillment_delivery: shop.get('fulfillment_delivery'),
    delivery_fee: shop.get('delivery_fee'),
  });
  return {
    businessId: shop.id,
    businessName: String(shop.get('business_name') ?? 'Toko'),
    items: [],
    subtotal: 0,
    paymentOptions,
    fulfillmentOptions,
    deliveryFee,
    pickupAddress: String(shop.get('business_address') ?? ''),
    demo: shop.get('demo')===true,
  };
}

export async function cartOverview(uid: string) {
  const db = adminDb();
  const user = db.doc(`users/${uid}`);
  const [cart, addresses] = await Promise.all([user.collection('cart_items').limit(MAX_ITEMS).get(), user.collection('addresses').limit(10).get()]);
  const products = cart.empty ? [] : await db.getAll(...cart.docs.map(item => db.doc(`produk/${item.id}`)));
  const shopIds = new Set(products.map(product => product.get('business_id')).filter((id): id is string => typeof id === 'string' && Boolean(id) && !id.includes('/')));
  const shops = shopIds.size ? await db.getAll(...Array.from(shopIds, id => db.doc(`bisnis/${id}`))) : [];
  const byProductId = new Map(products.map(product => [product.id, product]));
  const byShopId = new Map(shops.map(shop => [shop.id, shop]));
  const groups = new Map<string, CheckoutGroup>();
  const unavailable: { productId: string; name: string }[] = [];

  for (const cartItem of cart.docs) {
    const product = byProductId.get(cartItem.id);
    try {
      const units = quantity(cartItem.get('quantity'));
      const shop = byShopId.get(product?.get('business_id'));
      if (!product || !shop || !units || product.get('stock_available') < units || !Number.isSafeInteger(product.get('stock_available'))) {
        throw new MarketplaceError('Stok tidak cukup.', 409);
      }
      const item = productItem(product, units);
      const group = groups.get(shop.id) ?? shopOptions(shop, uid);
      group.items.push(item);
      group.subtotal += item.price * item.quantity;
      groups.set(shop.id, group);
    } catch (error) {
      if (!(error instanceof MarketplaceError)) throw error;
      unavailable.push({ productId: cartItem.id, name: String(product?.get('product_name') ?? 'Produk tidak tersedia') });
    }
  }
  await Promise.all([...groups.values()].map(async group => {
    const snapshot = await db.collection('promos').where('business_id','==',group.businessId).where('active','==',true).limit(100).get();
    const now = Date.now();
    group.promotions = snapshot.docs.map(doc => {
      const promo = { ...doc.data(), id: doc.id } as Promotion;
      return { id: promo.id, name: promo.name, discount: appliedDiscount(promo,group.items,now) };
    }).filter(promo => promo.discount > 0).sort((a,b)=>b.discount-a.discount);
  }));
  return {
    groups: Array.from(groups.values()),
    unavailable,
    addresses: addresses.docs.map(address => ({ ...address.data(), id: address.id }) as DeliveryAddress),
  };
}

function selectionsFrom(value: unknown): Map<string, CheckoutSelection> {
  if (!Array.isArray(value) || !value.length || value.length > MAX_ITEMS) throw new MarketplaceError('Pilih pengaturan setiap toko.');
  const selections = new Map<string, CheckoutSelection>();
  for (const entry of value) {
    const item = asRecord(entry);
    const businessId = docId(item.businessId);
    if (selections.has(businessId) || (item.payment !== 'tunai' && item.payment !== 'qris')
      || (item.fulfillment !== 'ambil' && item.fulfillment !== 'antar')) {
      throw new MarketplaceError('Metode bayar atau pemenuhan tidak valid.');
    }
    selections.set(businessId, {
      businessId,
      payment: item.payment,
      fulfillment: item.fulfillment,
      addressId: item.fulfillment === 'antar' ? docId(item.addressId) : undefined,
      promotionId: item.promotionId === undefined ? undefined : docId(item.promotionId),
    });
  }
  return selections;
}

function itemSignature(items: { productId: string; quantity: number; price: number }[]) {
  return JSON.stringify(items.map(item => [item.productId,item.quantity,item.price]).sort(([a],[b]) => String(a).localeCompare(String(b))));
}

export async function previewCheckout(uid: string, input: Record<string, unknown>): Promise<CheckoutPreview> {
  const selections = selectionsFrom(input.selections);
  const cart = await cartOverview(uid);
  if (!cart.groups.length || cart.unavailable.length || cart.groups.length !== selections.size) {
    throw new MarketplaceError('Isi atau stok keranjang berubah. Tinjau kembali keranjang.',409);
  }
  const shops = cart.groups.map(group => {
    const selection = selections.get(group.businessId);
    if (!selection || !group.paymentOptions.includes(selection.payment) || !group.fulfillmentOptions.includes(selection.fulfillment)) {
      throw new MarketplaceError(`Pilihan toko ${group.businessName} berubah.`,409);
    }
    const address = cart.addresses.find(saved=>saved.id===selection.addressId) ?? null;
    if (selection.fulfillment === 'antar' && !address) {
      throw new MarketplaceError('Alamat pengantaran tidak ditemukan.',409);
    }
    const promotion = group.promotions?.find(promo=>promo.id===selection.promotionId);
    if (selection.promotionId && !promotion) throw new MarketplaceError('Promo sudah tidak berlaku.',409);
    const deliveryFee = selection.fulfillment === 'antar' ? group.deliveryFee : 0;
    const discount = promotion?.discount ?? 0;
    return {
      businessId:group.businessId, businessName:group.businessName, items:group.items,
      payment:selection.payment, fulfillment:selection.fulfillment, address, pickupAddress:group.pickupAddress,
      subtotal:group.subtotal, deliveryFee, discount, total:group.subtotal+deliveryFee-discount,
      demo: group.demo,
    };
  });
  return {shops,total:shops.reduce((total,shop)=>total+shop.total,0)};
}

export async function checkout(uid: string, input: Record<string, unknown>) {
  const idempotencyKey = field(input.key, 16, 80, 'Kunci checkout');
  const selections = selectionsFrom(input.selections);
  const expectedTotal = input.expectedTotal;
  if (!Number.isSafeInteger(expectedTotal) || Number(expectedTotal) < 0) throw new MarketplaceError('Total konfirmasi tidak valid.');
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > MAX_ITEMS) throw new MarketplaceError('Daftar barang konfirmasi tidak valid.');
  const items = itemSignature(input.items.map(value => {
    const item = asRecord(value);
    if (!validMoney(item.price)) throw new MarketplaceError('Harga konfirmasi tidak valid.');
    return { productId: docId(item.productId), quantity: quantity(item.quantity), price: item.price };
  }));
  const key = createHash('sha256').update(uid).update('\0').update(idempotencyKey).digest('hex');
  const fingerprint = JSON.stringify({ selections: Array.from(selections).sort(([a],[b]) => a.localeCompare(b)), expectedTotal, items });
  const db = adminDb();
  const user = db.doc(`users/${uid}`);
  const requestRef = db.doc(`checkout_requests/${key}`);

  const reserve = (checkExpiry: boolean) => db.runTransaction(async tx => {
    const previous = await tx.get(requestRef);
    if (previous.exists) {
      if (previous.get('fingerprint') !== fingerprint) throw new MarketplaceError('Konfirmasi berbeda dari permintaan sebelumnya.', 409);
      return { orderIds: previous.get('orderIds') as string[] };
    }
    const cart = await tx.get(user.collection('cart_items').limit(MAX_ITEMS + 1));
    if (cart.empty || cart.size > MAX_ITEMS) throw new MarketplaceError('Keranjang kosong atau melebihi batas.', 409);
    const products = await tx.getAll(...cart.docs.map(item => db.doc(`produk/${item.id}`)));
    if (checkExpiry) {
      // Ambil lingkup dari dokumen produk pada keranjang milik pembeli.
      const shopIds = [...new Set(products.map(product => docId(product.get('business_id'))))];
      if (shopIds.length !== selections.size || shopIds.some(id => !selections.has(id))) {
        throw new MarketplaceError('Isi keranjang berubah. Tinjau kembali pembagian toko.', 409);
      }
      const overdue = (await Promise.all(shopIds.map(value => overdueOrderIds({ field: 'businessId', value }, tx)))).flat();
      if (overdue.length) return { overdue } as const;
    }
    const productCosts = await tx.getAll(...products.map(product=>product.ref.collection('internal').doc('finance')));
    const costsById = new Map(productCosts.map(cost=>[cost.ref.parent.parent!.id,cost.get('cost_price')]));
    const unitsById = new Map(cart.docs.map(item => [item.id, quantity(item.get('quantity'))]));
    const productsByShop = new Map<string, OrderItem[]>();
    for (const product of products) {
      const units = unitsById.get(product.id) ?? 0;
      if (!units || !Number.isSafeInteger(product.get('stock_available')) || product.get('stock_available') < units
        || !Number.isSafeInteger(product.get('stock_reserved')) || product.get('stock_reserved') < 0) {
        throw new MarketplaceError('Stok berubah. Perbarui keranjang sebelum checkout.', 409);
      }
      const businessId = docId(product.get('business_id'));
      const items = productsByShop.get(businessId) ?? [];
      items.push(productItem(product, units));
      productsByShop.set(businessId, items);
    }
    if (productsByShop.size !== selections.size || [...productsByShop.keys()].some(id => !selections.has(id))) {
      throw new MarketplaceError('Isi keranjang berubah. Tinjau kembali pembagian toko.', 409);
    }
    if (itemSignature([...productsByShop.values()].flat()) !== items) throw new MarketplaceError('Barang atau harga berubah. Tinjau kembali keranjang.',409);
    const shops = await tx.getAll(...Array.from(productsByShop.keys(), id => db.doc(`bisnis/${id}`)));
    const addressIds = [...new Set([...selections.values()].flatMap(option => option.addressId ? [option.addressId] : []))];
    const addresses = addressIds.length ? await tx.getAll(...addressIds.map(id => user.collection('addresses').doc(id))) : [];
    const addressById = new Map(addresses.filter(address => address.exists).map(address => [address.id, { ...address.data(), id: address.id } as DeliveryAddress]));
    const now = Date.now();
    const promotionIds = [...new Set([...selections.values()].flatMap(option=>option.promotionId ? [option.promotionId] : []))];
    const promoSnapshots = promotionIds.length ? await tx.getAll(...promotionIds.map(id=>db.doc(`promos/${id}`))) : [];
    const promotionsById = new Map(promoSnapshots.filter(doc=>doc.exists).map(doc=>[doc.id,{...doc.data(),id:doc.id} as Promotion & {business_id:string}]));
    const profile = await tx.get(user);
    const orders: Order[] = shops.map(shop => {
      const options = shopOptions(shop, uid);
      const selection = selections.get(shop.id)!;
      if (!options.paymentOptions.includes(selection.payment) || !options.fulfillmentOptions.includes(selection.fulfillment)) {
        throw new MarketplaceError(`Pilihan toko ${options.businessName} berubah.`, 409);
      }
      const address = selection.addressId ? addressById.get(selection.addressId) : null;
      if (selection.fulfillment === 'antar' && !address) throw new MarketplaceError('Alamat pengantaran tidak ditemukan.', 409);
      const items = productsByShop.get(shop.id)!;
      const subtotal = items.reduce((sum,item) => sum + item.price * item.quantity, 0);
      const deliveryFee = selection.fulfillment === 'antar' ? options.deliveryFee : 0;
      const promo = selection.promotionId ? promotionsById.get(selection.promotionId) : undefined;
      const discount = promo && promo.business_id === shop.id ? appliedDiscount(promo,items,now) : 0;
      if (selection.promotionId && !discount) throw new MarketplaceError('Promo sudah tidak berlaku untuk pesanan ini.',409);
      return {
        id: createHash('sha256').update(key).update('\0').update(shop.id).digest('hex'),
        buyerId: uid, businessId: shop.id, businessName: options.businessName, items, subtotal, deliveryFee,
        total: subtotal + deliveryFee - discount, discount, promotion: promo ? { id: promo.id, name: promo.name } : null,
        contactId: contactKey(shop.id,'buyer',uid),
        paymentMethod: selection.payment, fulfillmentMethod: selection.fulfillment,
        paymentStatus: 'menunggu', fulfillmentStatus: 'menunggu', address: address ?? null, pickupAddress: options.pickupAddress,
        paymentDeadlineAt: selection.payment === 'qris' ? now + PAY_WINDOW_MS : null, createdAt: now, updatedAt: now,
        ...(options.demo ? {demo:true} : {}),
      };
    });
    const total = orders.reduce((sum,order) => sum + order.total, 0);
    if (total !== expectedTotal) throw new MarketplaceError('Harga atau ongkir berubah. Tinjau kembali total.', 409);
    const phones = orders.map(order => normalizedPhone(order.address?.phone ?? profile.get('noTelepon')));
    const phoneLinks = await Promise.all(orders.map((order,index) => phones[index]
      ? tx.get(db.doc(`contact_phone_links/${contactKey(order.businessId,'buyer',phones[index])}`)) : null));
    const aliases = await tx.getAll(...orders.map(order=>db.doc(`buyer_contact_links/${contactKey(order.businessId,'uid',uid)}`)));
    const contacts = await tx.getAll(...orders.map((order,index) => db.doc(
      `contacts/${aliases[index].get('contactId') ?? phoneLinks[index]?.get('contactId') ?? order.contactId}`,
    )));
    for (let index=0; index<orders.length; index++) {
      const order = orders[index];
      const contact = contacts[index];
      order.contactId = contact.id;
      if (!contact.exists) {
        const name = String(order.address?.recipient || profile.get('displayName') || 'Pembeli marketplace').slice(0,100);
        tx.create(contact.ref,{ business_id:order.businessId,kind:'buyer',name,phone:phones[index],archived:false,createdAt:now,updatedAt:now });
      }
      const link = phoneLinks[index];
      if (link && !link.exists && (!contact.exists || contact.get('phone') === phones[index] || !contact.get('phone'))) {
        tx.create(link.ref,{ contactId:contact.id });
        if (contact.exists && !contact.get('phone')) tx.update(contact.ref,{ phone:phones[index],updatedAt:now });
      }
      if (!aliases[index].exists) tx.create(aliases[index].ref,{ contactId:contact.id });
    }
    for (const product of products) {
      const units = unitsById.get(product.id)!;
      tx.update(product.ref, {
        stock_available: product.get('stock_available') - units,
        stock_reserved: product.get('stock_reserved') + units,
      });
    }
    for (const order of orders) {
      const ref = db.doc(`orders/${order.id}`);
      tx.create(ref, order);
      const shop = shops.find(candidate => candidate.id === order.businessId)!;
      if (order.paymentMethod === 'qris') tx.create(ref.collection('private').doc('payment'), { qrisImage: shop.get('qris_image_url') });
      const costs = order.items.map(item=>costsById.get(item.productId));
      tx.create(ref.collection('private').doc('finance'),{
        cogs: costs.every(cost=>validMoney(cost)) ? order.items.reduce((sum,item,index)=>sum+Math.round(costs[index] * item.quantity),0) : null,
      });
      tx.create(ref.collection('history').doc(), { actorId: uid, action: 'dibuat', createdAt: now, paymentStatus: order.paymentStatus, fulfillmentStatus: order.fulfillmentStatus });
      for (const item of order.items) tx.create(db.collection('stock_movements').doc(),{
        business_id:order.businessId,actor_uid:uid,target:`produk/${item.productId}`,productId:item.productId,
        action:'order_reserved',delta:-item.quantity,reservedDelta:item.quantity,source_id:order.id,createdAt:now,
      });
    }
    for (const item of cart.docs) tx.delete(item.ref);
    const orderIds = orders.map(order => order.id);
    tx.create(requestRef, { fingerprint, orderIds, createdAt: now });
    return { orderIds };
  });
  const first = await reserve(true);
  if (first.orderIds) return { orderIds: first.orderIds };
  await expireOrderIds(first.overdue);
  const second = await reserve(false);
  if (!second.orderIds) throw new MarketplaceError('Ulangi konfirmasi pesanan.', 409);
  return { orderIds: second.orderIds };
}
