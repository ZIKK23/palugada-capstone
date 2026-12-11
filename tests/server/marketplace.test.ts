import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import type { Session } from '@/lib/server/session';
import type { CheckoutSelection } from '@/lib/marketplace/contracts';
import { exchangeFirestore, type FirestoreRequest } from '@/lib/firestore/wire';
import { jakartaDate } from '@/lib/marketplace/dates';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error('Gunakan emulator Firestore lokal.');
const app = initializeApp({projectId:'demo-palugada'},'marketplace-test');
const db = getFirestore(app);
vi.mock('@/lib/server/admin',() => ({adminDb:()=>db,adminAuth:()=>getAuth(app),prepareAdmin:async()=>{}}));
const { cartOverview, checkout, previewCheckout, setCartItem, saveAddress } = await import('@/lib/server/marketplace');
const { buyerOrderUpdates, updateOrder, orderDetail, listOrders, expireOverdueOrders } = await import('@/lib/server/orders');
const { savePromotion } = await import('@/lib/server/seller-promotions');
const { listContacts, saveContact } = await import('@/lib/server/seller-contacts');
const { inventoryOverview, mutateInventory } = await import('@/lib/server/inventory');
const { addExpense, reverseExpense, sellerFinances, sellerSummary } = await import('@/lib/server/finances');
const { moderateReview, ojekMetrics, saveDriverListing, removeDriverListing } = await import('@/lib/server/platform-marketplace');
const image = 'data:image/png;base64,YQ==';
const session = (uid: string, role: Session['role'] = 'pelanggan'): Session => ({uid,role,email:null});
const group = (businessId = 'shop-a', payment: CheckoutSelection['payment'] = 'tunai', fulfillment: CheckoutSelection['fulfillment'] = 'ambil', addressId?: string): CheckoutSelection =>
  ({businessId,payment,fulfillment,addressId});
const cartItem = (productId = 'p-a') => ({productId,quantity:1,price:5000});
const attempt = (key: string, selections = [group()], items = [cartItem()], expectedTotal = 5000) =>
  ({key:`checkout-request-${key}`,selections,items,expectedTotal});

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/demo-palugada/databases/(default)/documents`,{method:'DELETE'});
  if (!cleared.ok) throw new Error('Data tes gagal dibersihkan.');
  const batch = db.batch();
  for (const suffix of ['a','b']) {
    batch.set(db.doc(`bisnis/shop-${suffix}`),{
      business_name:`Toko ${suffix}`,owner_uid:`seller-${suffix}`,is_active:true, business_address:'Banjarsari, Garut',
      payment_cash:true,payment_qris:true,qris_image_url:image,fulfillment_pickup:true,fulfillment_delivery:true,delivery_fee:2000,
    });
    batch.set(db.doc(`users/seller-${suffix}`),{role:'seller',business_id:`shop-${suffix}`});
    batch.set(db.doc(`produk/p-${suffix}`),{
      product_name:`Kopi ${suffix}`,business_id:`shop-${suffix}`,is_active:true,product_price:5000,stock_available:1,stock_reserved:0,
    });
  }
  batch.set(db.doc('users/admin'),{role:'superadmin'});
  await batch.commit();
});
afterAll(() => deleteApp(app));

describe('Firestore Edge transport', () => {
  it('reads active items and applies Security Rules and timestamp transforms with a user token', async () => {
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    if (!authHost || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(authHost)) throw new Error('Gunakan emulator Auth lokal.');
    const project = 'demo-palugada';
    const signup = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator`,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:`wire-${crypto.randomUUID()}@example.invalid`,password:crypto.randomUUID(),returnSecureToken:true}),
    });
    expect(signup.ok).toBe(true);
    const { idToken, localId, email } = await signup.json();
    const originalFetch = globalThis.fetch;
    const emulatorFetch = vi.spyOn(globalThis,'fetch').mockImplementation((url,options)=>{
      if (typeof url !== 'string' || !url.startsWith('https://firestore.googleapis.com/v1/')) {
        throw new Error('Permintaan tes harus menuju emulator Firestore.');
      }
      return originalFetch(url.replace('https://firestore.googleapis.com',`http://${host}`),options);
    });

    try {
      const catalog = await exchangeFirestore(project,{
        operation:'query',collection:'produk',clauses:[{kind:'where',field:'is_active',value:{booleanValue:true}}],
      });
      expect(catalog.documents).toHaveLength(2);
      await expect(exchangeFirestore(project,{operation:'get',collection:'users',id:'admin'},idToken))
        .rejects.toMatchObject({status:403});
      const newUser: FirestoreRequest = {
        operation:'write',collection:'users',id:localId,mode:'create',
        fields:{email:{stringValue:email},role:{stringValue:'pelanggan'}},
        transforms:[
          {fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'},
          {fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'},
        ],
      };
      await expect(exchangeFirestore(project,newUser,idToken)).resolves.toMatchObject({ok:true});
      await exchangeFirestore(project,{
        operation:'write',collection:'users',id:localId,mode:'merge',
        fields:{displayName:{stringValue:'Pembeli Tes'}},transforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}],
      },idToken);
      const profile = await exchangeFirestore(project,{operation:'get',collection:'users',id:localId},idToken);
      expect(profile.document?.fields).toMatchObject({
        displayName:{stringValue:'Pembeli Tes'},role:{stringValue:'pelanggan'},updatedAt:{timestampValue:expect.any(String)},
      });
      await expect(exchangeFirestore(project,{
        operation:'write',collection:'users',id:localId,mode:'merge',
        fields:{role:{stringValue:'superadmin'}},transforms:[],
      },idToken)).rejects.toMatchObject({status:403});
    } finally { emulatorFetch.mockRestore(); }
  });

  it('reads only events from a timestamp onward and rejects unknown operators', async () => {
    const at = (second: number) => new Date(Date.UTC(2026,10,25,10,0,second));
    for (const second of [1,2,3]) await db.doc(`analytics_events/e${second}`).set({createdAt:at(second)});
    const from = (op: string) => ({
      operation:'query',collection:'analytics_events',clauses:[
        {kind:'where',field:'createdAt',op,value:{timestampValue:at(2).toISOString()}},
        {kind:'order',field:'createdAt',direction:'desc'},{kind:'limit',count:1000},
      ],
    }) as FirestoreRequest;
    const originalFetch = globalThis.fetch;
    const emulatorFetch = vi.spyOn(globalThis,'fetch').mockImplementation((url,options)=>
      originalFetch(String(url).replace('https://firestore.googleapis.com',`http://${host}`),options));
    try {
      // Token "owner" hanya berlaku di emulator.
      const result = await exchangeFirestore('demo-palugada',from('>='),'owner');
      expect(result.documents?.map(item=>item.name.split('/').at(-1))).toEqual(['e3','e2']);
      await expect(exchangeFirestore('demo-palugada',from('!='),'owner')).rejects.toMatchObject({status:400});
      await expect(exchangeFirestore('demo-palugada',from('>='))).rejects.toMatchObject({status:401});
    } finally { emulatorFetch.mockRestore(); }
  });
});

describe('marketplace order transactions', () => {
  it('quotes current choices without reserving stock and rejects a foreign delivery address',async () => {
    await setCartItem('buyer-a','p-a',1);
    const address = await saveAddress('buyer-a',{label:'Rumah',recipient:'Pembeli',phone:'081234567890',address:'Jl. Banjarsari No. 11'});
    const quote = await previewCheckout('buyer-a',{selections:[group('shop-a','qris','antar',address.id)]});
    expect(quote).toMatchObject({total:7000,shops:[{
      payment:'qris',fulfillment:'antar',address:{id:address.id},subtotal:5000,deliveryFee:2000,total:7000,
    }]});
    const foreign = await saveAddress('buyer-b',{label:'Rumah',recipient:'Pembeli',phone:'081234567890',address:'Jl. Banjarsari No. 12'});
    await expect(previewCheckout('buyer-a',{selections:[group('shop-a','qris','antar',foreign.id)]})).rejects.toMatchObject({status:409});
    const [orders,product,cart] = await Promise.all([
      db.collection('orders').get(),db.doc('produk/p-a').get(),db.doc('users/buyer-a/cart_items/p-a').get(),
    ]);
    expect(orders.empty).toBe(true);
    expect(product.data()).toMatchObject({stock_available:1,stock_reserved:0});
    expect(cart.get('quantity')).toBe(1);
  });

  it('reserves the last unit for only one concurrent checkout and deduplicates retries',async () => {
    await Promise.all([setCartItem('buyer-a','p-a',1),setCartItem('buyer-b','p-a',1)]);
    const results = await Promise.allSettled([checkout('buyer-a',attempt('buyer-a')),checkout('buyer-b',attempt('buyer-b'))]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const idx = results.findIndex(result => result.status === 'fulfilled');
    const uid = idx === 0 ? 'buyer-a' : 'buyer-b';
    const retry = await checkout(uid,attempt(uid));
    expect(retry.orderIds).toHaveLength(1);
    expect((await db.collection('orders').get()).size).toBe(1);
    expect((await db.doc('produk/p-a').get()).data()).toMatchObject({stock_available:0,stock_reserved:1});
  });

  it('validates item price changes and regional delivery address ownership',async () => {
    await setCartItem('buyer-a','p-a',1);
    await expect(checkout('buyer-a',attempt('price',[group()],[{...cartItem(),price:1}],5000))).rejects.toMatchObject({status:409});
    const address = await saveAddress('buyer-b',{label:'Rumah',recipient:'Pembeli',phone:'081234567890',address:'Jl. Banjarsari No. 11'});
    await expect(checkout('buyer-a',attempt('wrong-address',[group('shop-a','tunai','antar',address.id)],[cartItem()],7000))).rejects.toMatchObject({status:409});
    expect((await db.collection('orders').get()).empty).toBe(true);
  });

  it('rejects buying from the own shop at cart and checkout while other shops stay available',async () => {
    await expect(setCartItem('seller-a','p-a',1)).rejects.toMatchObject({status:409});
    await setCartItem('seller-a','p-b',1);
    // Isi keranjang lama yang tersimpan sebelum akun menjadi pemilik toko.
    await db.doc('users/seller-a/cart_items/p-a').set({quantity:1});
    const cart = await cartOverview('seller-a');
    expect(cart.groups.map(shop=>shop.businessId)).toEqual(['shop-b']);
    expect(cart.unavailable.map(item=>item.productId)).toEqual(['p-a']);
    await setCartItem('seller-a','p-b',0);
    await expect(checkout('seller-a',attempt('own-shop'))).rejects.toMatchObject({status:409,message:expect.stringContaining('toko sendiri')});
    expect((await db.collection('orders').get()).empty).toBe(true);
    await setCartItem('seller-a','p-a',0);
    expect((await cartOverview('seller-a')).unavailable).toEqual([]);
  });

  it('names the buyer for the seller only and names moved items',async () => {
    await db.doc('users/buyer-a').set({noTelepon:'081234567890',displayName:'Pembeli A'});
    await setCartItem('buyer-a','p-a',1);
    const {orderIds:[id]} = await checkout('buyer-a',attempt('buyer-name'));
    const seller = session('seller-a','seller');
    expect((await listOrders(seller,true))[0].buyerName).toBe('Pembeli A');
    expect((await orderDetail(seller,id,true)).order.buyerName).toBe('Pembeli A');
    expect((await orderDetail(session('buyer-a'),id,false)).order.buyerName).toBeUndefined();
    expect((await inventoryOverview(seller,'7')).movements).toMatchObject([{name:'Kopi a',action:'order_reserved',source_id:id}]);
  });

  it('splits shops into separate orders and rejects unrelated readers',async () => {
    await Promise.all([setCartItem('buyer-a','p-a',1),setCartItem('buyer-a','p-b',1)]);
    const result = await checkout('buyer-a',attempt('split',[group(),group('shop-b')],[cartItem(),cartItem('p-b')],10000));
    const docs = await db.getAll(...result.orderIds.map(id=>db.doc('orders/'+id)));
    const order = docs.find(doc => doc.get('businessId') === 'shop-a')!;
    expect(docs).toHaveLength(2);
    expect(order.get('total')).toBe(5000);
    await expect(orderDetail(session('buyer-b'),order.id,false)).rejects.toMatchObject({status:403});
    await expect(orderDetail(session('seller-b','seller'),order.id,true)).rejects.toMatchObject({status:403});
  });

  it('validates QRIS before preparation and releases stock with a separate refund entry',async () => {
    await setCartItem('buyer-a','p-a',1);
    const {orderIds:[id]} = await checkout('buyer-a',attempt('qris',[group('shop-a','qris')]));
    const seller = session('seller-a','seller');
    await expect(updateOrder(seller,id,{action:'proses'},true)).rejects.toMatchObject({status:409});
    await updateOrder(session('buyer-a'),id,{action:'bukti',proof:image},false);
    expect(await buyerOrderUpdates('buyer-a')).toEqual({revision:0});
    await updateOrder(seller,id,{action:'terima_qris'},true);
    await updateOrder(seller,id,{action:'proses'},true);
    await updateOrder(seller,id,{action:'batal',reason:'Pembatalan oleh toko'},true);
    expect((await db.doc('produk/p-a').get()).data()).toMatchObject({stock_available:1,stock_reserved:0});
    await updateOrder(seller,id,{action:'refund',reason:'Pengembalian manual terverifikasi'},true);
    await expect(updateOrder(seller,id,{action:'refund',reason:'Pengembalian manual terverifikasi'},true)).rejects.toMatchObject({status:409});
    expect((await db.collection('ledger_entries').get()).size).toBe(2);
    expect((await db.doc('orders/'+id).get()).get('paymentStatus')).toBe('dikembalikan');
    expect(await buyerOrderUpdates('buyer-a')).toEqual({revision:4});
    expect(await buyerOrderUpdates('buyer-b')).toEqual({revision:0});
  });

  it('requires cash confirmation and completes by consuming reserved stock',async () => {
    await setCartItem('buyer-a','p-a',1);
    const {orderIds:[id]} = await checkout('buyer-a',attempt('cash'));
    const seller = session('seller-a','seller');
    await updateOrder(seller,id,{action:'proses'},true);
    await updateOrder(seller,id,{action:'siap'},true);
    await expect(updateOrder(seller,id,{action:'selesai'},true)).rejects.toMatchObject({status:409});
    await updateOrder(seller,id,{action:'catat_tunai'},true);
    await updateOrder(seller,id,{action:'selesai'},true);
    expect((await db.doc('produk/p-a').get()).data()).toMatchObject({stock_available:0,stock_reserved:0});
  });

  it('releases overdue QRIS reservations exactly once and ignores cash',async () => {
    await Promise.all([setCartItem('buyer-a','p-a',1),setCartItem('buyer-b','p-b',1)]);
    const {orderIds:[id]} = await checkout('buyer-a',attempt('expired',[group('shop-a','qris')]));
    await checkout('buyer-b',attempt('cash-stays',[group('shop-b')],[cartItem('p-b')]));
    await db.doc('orders/'+id).update({paymentDeadlineAt:Date.now()-1});
    expect(await expireOverdueOrders()).toEqual({expired:1,skipped:0});
    expect(await expireOverdueOrders()).toEqual({expired:0,skipped:0});
    expect((await db.doc('produk/p-a').get()).data()).toMatchObject({stock_available:1,stock_reserved:0});
    expect((await db.doc('produk/p-b').get()).data()).toMatchObject({stock_available:0,stock_reserved:1});
  });

  it('rejects another shop promo and revalidates valid promo before accounting the total',async () => {
    const active = {name:'Promo paguyuban',type:'percent',amount:20,startsAt:Date.now()-1000,endsAt:Date.now()+10000,active:true};
    const offShop = await savePromotion(session('seller-b','seller'),{...active,productIds:['p-b']});
    const own = await savePromotion(session('seller-a','seller'),{...active,productIds:['p-a']});
    await setCartItem('buyer-a','p-a',1);
    await expect(checkout('buyer-a',attempt('cross-promo',[{...group(),promotionId:offShop.id}],[cartItem()],4000))).rejects.toMatchObject({status:409});
    const result = await checkout('buyer-a',attempt('same-promo',[{...group(),promotionId:own.id}],[cartItem()],4000));
    expect((await db.doc('orders/'+result.orderIds[0]).get()).data()).toMatchObject({subtotal:5000,discount:1000,total:4000});
  });

  it('links two orders using the same normalized shop contact and isolates history',async () => {
    await db.doc('produk/p-a').update({stock_available:2});
    await db.doc('users/buyer-a').set({noTelepon:'081234567890',displayName:'Pembeli A'});
    await db.doc('users/buyer-b').set({noTelepon:'+62 812 3456 7890',displayName:'Pembeli B'});
    await Promise.all([setCartItem('buyer-a','p-a',1),setCartItem('buyer-b','p-a',1)]);
    await checkout('buyer-a',attempt('contact-a'));
    await checkout('buyer-b',attempt('contact-b'));
    const contacts = await db.collection('contacts').get();
    expect(contacts.size).toBe(1);
    expect(contacts.docs[0].get('phone')).toBe('6281234567890');
    const id = contacts.docs[0].id;
    await expect(listContacts(session('seller-b','seller'),id)).rejects.toMatchObject({status:404});
    expect((await listContacts(session('seller-a','seller'),id)).orders).toHaveLength(2);
  });

  it('receives a purchase only once across retries and balances stock with its ledger',async () => {
    const seller = session('seller-a','seller');
    const vendor = await saveContact(seller,{kind:'vendor',name:'Vendor lokal',phone:'081234567890',archived:false});
    const material = await mutateInventory(seller,{key:'inventory-material',action:'material',name:'Bahan baku',unit:'kg'});
    const purchase = await mutateInventory(seller,{key:'inventory-purchase',action:'purchase',materialId:material.id,vendorId:vendor.id,quantity:1.5,unitCost:10000,purchasedAt:jakartaDate(Date.now()),reference:'Nota 12'});
    await mutateInventory(seller,{key:'inventory-receive-one',action:'receive',id:purchase.id});
    await mutateInventory(seller,{key:'inventory-receive-two',action:'receive',id:purchase.id});
    expect((await db.doc('materials/'+material.id).get()).get('stock')).toBe(1.5);
    expect((await db.collection('stock_movements').get()).size).toBe(1);
    expect((await db.collection('ledger_entries').get()).size).toBe(1);
    const ledger = await sellerFinances(seller,new URLSearchParams());
    expect(ledger.totals.purchases).toBe(15000);
    expect(ledger.cashFlow).toBe(-15000);
    expect(ledger.entries[0].description).toBe('Pembelian Bahan baku · Nota 12');
    expect((await inventoryOverview(seller,'7')).purchases).toMatchObject([{reference:'Nota 12',purchasedAt:expect.any(Number),status:'diterima'}]);
  });

  it('requires a valid purchase date that is not in the future and keeps the reference optional',async () => {
    const seller = session('seller-a','seller');
    const vendor = await saveContact(seller,{kind:'vendor',name:'Vendor lokal',phone:'081234567890',archived:false});
    const material = await mutateInventory(seller,{key:'inventory-material',action:'material',name:'Bahan baku',unit:'kg'});
    const buy = (key: string, extra: object) => mutateInventory(seller,{key:`purchase-date-${key}`,action:'purchase',materialId:material.id,vendorId:vendor.id,quantity:1,unitCost:1000,...extra});
    for (const [index,purchasedAt] of [undefined,'','2026-02-30','25-11-2026','0202-11-25',jakartaDate(Date.now() + 86_400_000)].entries()) {
      await expect(buy(`bad-${index}`,{purchasedAt})).rejects.toMatchObject({status:400});
    }
    await expect(buy('long-reference',{purchasedAt:'2026-01-05',reference:'x'.repeat(201)})).rejects.toMatchObject({status:400});
    const {id} = await buy('valid',{purchasedAt:'2026-01-05'});
    expect((await db.doc('purchases/'+id).get()).data()).toMatchObject({purchasedAt:Date.parse('2026-01-05T00:00:00+07:00'),reference:null});
    expect((await db.collection('purchases').get()).size).toBe(1);
  });

  it('bases the estimate on recorded sales inside the 14 day window',async () => {
    const seller = session('seller-a','seller');
    const day = 86_400_000;
    const {salesWindow} = await inventoryOverview(seller,'7');
    expect(salesWindow.end - salesWindow.start).toBe(14 * day);
    await db.doc('produk/p-a').update({inventoryStartedAt:salesWindow.start - day});
    const sale = {business_id:'shop-a',productId:'p-a',action:'order_completed',quantity:7};
    await db.collection('stock_movements').add({...sale,createdAt:salesWindow.start});
    await db.collection('stock_movements').add({...sale,createdAt:salesWindow.start - 1});
    await db.collection('stock_movements').add({...sale,createdAt:salesWindow.end});
    const [product] = (await inventoryOverview(seller,'14')).products;
    expect(product).toMatchObject({sold:7,average:.5,coveredDays:14,target:7,recommendation:6,active:true});
  });

  it('divides by the calendar days actually covered and labels unknown history',async () => {
    const seller = session('seller-a','seller');
    const day = 86_400_000;
    const {salesWindow:{end}} = await inventoryOverview(seller,'7');
    const product = async () => (await inventoryOverview(seller,'7')).products.find(item=>item.id==='p-a');
    const sale = {business_id:'shop-a',productId:'p-a',action:'order_completed'};
    await db.doc('produk/p-a').update({inventoryStartedAt:end - 2 * day + 1_800_000});
    await db.collection('stock_movements').add({...sale,quantity:28,createdAt:end - day});
    expect(await product()).toMatchObject({coveredDays:2,averageDays:2,average:14,target:98,historyKnown:true});
    // Produk lama yang baru disesuaikan hari ini: penjualan terlama menjadi awal histori.
    await db.doc('produk/p-a').update({inventoryStartedAt:end + 1});
    await db.collection('stock_movements').add({...sale,quantity:112,createdAt:end - 14 * day});
    expect(await product()).toMatchObject({coveredDays:14,average:10,target:70});
    await db.doc('produk/p-a').update({inventoryStartedAt:FieldValue.delete()});
    expect(await product()).toMatchObject({coveredDays:0,averageDays:14,average:10,historyKnown:false});
  });

  it('keeps shop counts when the ledger is too long and matches finances otherwise',async () => {
    const seller = session('seller-a','seller');
    await addExpense(seller,{key:'expense-request-123456',amount:500,account:'operasional',description:'Biaya kemasan'});
    const finances = await sellerFinances(seller,new URLSearchParams());
    const summary = await sellerSummary(seller,new URLSearchParams());
    expect(summary).toMatchObject({start:finances.start,end:finances.end,newOrders:finances.newOrders,activeProducts:finances.activeProducts,
      ledger:{totals:finances.totals,trend:finances.trend}});
    expect(summary).not.toHaveProperty('entries');
    const row = {business_id:'shop-a',direction:'masuk',amount:1,source_type:'order',createdAt:Date.now()};
    for (let start = 0; start < 1000; start += 500) {
      const batch = db.batch();
      for (let index = start; index < start + 500; index++) batch.set(db.doc(`ledger_entries/row_${index}`),row);
      await batch.commit();
    }
    await expect(sellerFinances(seller,new URLSearchParams())).rejects.toMatchObject({status:400});
    expect(await sellerSummary(seller,new URLSearchParams())).toMatchObject({ledger:null,activeProducts:finances.activeProducts});
  });

  it('lists every open order of the shop beyond the newest 50 and nothing from other shops',async () => {
    const seller = session('seller-a','seller');
    const batch = db.batch();
    const order = (id: string, extra: object) => batch.set(db.doc('orders/'+id),{id,businessId:'shop-a',buyerId:'buyer',fulfillmentStatus:'selesai',items:[],...extra});
    order('old-open',{fulfillmentStatus:'menunggu',createdAt:1});
    order('old-ready',{fulfillmentStatus:'siap',createdAt:2});
    order('foreign',{businessId:'shop-b',fulfillmentStatus:'menunggu',createdAt:3});
    for (let index = 0; index < 51; index++) order(`done-${index}`,{createdAt:100 + index});
    await batch.commit();
    const ids = async (status: string | null) => (await listOrders(seller,true,status)).map(item=>item.id);
    expect(await ids('menunggu')).toEqual(['old-open']);
    expect(await ids('aktif')).toEqual(['old-ready','old-open']);
    expect(await ids(null)).toHaveLength(50);
    expect(await ids('selesai')).toHaveLength(50);
    expect(await sellerSummary(seller,new URLSearchParams())).toMatchObject({newOrders:1,activeOrders:2});
  });

  it('reverses a manual expense once, keeps the original, and rejects other sources and shops',async () => {
    const seller = session('seller-a','seller');
    const {id} = await addExpense(seller,{key:'expense-request-123456',amount:500,account:'bahan_baku',description:'Biaya bahan baku'});
    const before = (await db.doc('ledger_entries/'+id).get()).data();
    await expect(reverseExpense(seller,{id,reason:'x'})).rejects.toMatchObject({status:400});
    await expect(reverseExpense(session('seller-b','seller'),{id,reason:'Salah jumlah'})).rejects.toMatchObject({status:404});
    const results = await Promise.allSettled([reverseExpense(seller,{id,reason:'Salah jumlah'}),reverseExpense(seller,{id,reason:'Salah jumlah'})]);
    expect(results.every(result=>result.status === 'fulfilled')).toBe(true);
    await expect(reverseExpense(seller,{id,reason:'Alasan berbeda'})).rejects.toMatchObject({status:409});
    await expect(reverseExpense(seller,{id:`${id}_reversal`,reason:'Balik lagi'})).rejects.toMatchObject({status:409});
    expect((await db.doc('ledger_entries/'+id).get()).data()).toEqual(before);
    expect((await db.collection('ledger_entries').get()).size).toBe(2);
    expect((await db.collection('audit_logs').where('action','==','expense.reverse').get()).size).toBe(1);

    await db.doc('ledger_entries/order_x_payment').set({business_id:'shop-a',source_type:'order',direction:'masuk',amount:1,createdAt:Date.now()});
    await expect(reverseExpense(seller,{id:'order_x_payment',reason:'Bukan manual'})).rejects.toMatchObject({status:409});
    await expect(reverseExpense(seller,{id:'../x',reason:'ID rusak'})).rejects.toMatchObject({status:400});

    const ledger = await sellerFinances(seller,new URLSearchParams({source:'manual'}));
    expect(ledger.totals).toMatchObject({expenses:0,operating:0});
    expect(ledger.entries.reduce((sum,entry)=>sum+entry.amount,0)).toBe(0);
    expect(ledger.entries.find(entry=>entry.id===id)).toMatchObject({reversed:true,reversalOf:null});
    expect(ledger.entries.find(entry=>entry.id!==id)).toMatchObject({reversed:false,reversalOf:id,amount:-500});
  });

  it('marks an expense as reversed even when its reversal is outside the period',async () => {
    const seller = session('seller-a','seller');
    const {id} = await addExpense(seller,{key:'expense-request-123456',amount:500,account:'operasional',description:'Biaya kemasan'});
    await reverseExpense(seller,{id,reason:'Salah jumlah'});
    const old = Date.now() - 60 * 86_400_000;
    await db.doc('ledger_entries/'+id).update({createdAt:old});
    const date = jakartaDate(old);
    const past = await sellerFinances(seller,new URLSearchParams({start:date,end:date}));
    expect(past.entries).toMatchObject([{id,reversed:true}]);
    expect(past.totals.expenses).toBe(500);
    expect((await sellerFinances(seller,new URLSearchParams())).totals.expenses).toBe(-500);
  });

  it('initializes legacy stock through a reasoned stock adjustment and prevents negative balances',async () => {
    const seller = session('seller-a','seller');
    await db.doc('produk/legacy').set({business_id:'shop-a',is_active:true,product_name:'Produk lama'});
    await expect(mutateInventory(seller,{key:'inventory-negative',action:'adjust',kind:'produk',id:'legacy',delta:-1,reason:'Hitung ulang'})).rejects.toMatchObject({status:409});
    await mutateInventory(seller,{key:'inventory-counted',action:'adjust',kind:'produk',id:'legacy',delta:3,reason:'Hitung ulang'});
    const data = await inventoryOverview(seller,'7');
    expect(data.products).toContainEqual(expect.objectContaining({id:'legacy',available:3,reserved:0,coveredDays:0}));
  });

  it('records recognized margin only after fulfillment and deduplicates a manual expense',async () => {
    const seller = session('seller-a','seller');
    await db.doc('produk/p-a/internal/finance').set({cost_price:2200});
    await setCartItem('buyer-a','p-a',1);
    const {orderIds:[id]} = await checkout('buyer-a',attempt('bookkeeping'));
    await updateOrder(seller,id,{action:'proses'},true);
    await updateOrder(seller,id,{action:'siap'},true);
    await updateOrder(seller,id,{action:'catat_tunai'},true);
    expect(await sellerFinances(seller,new URLSearchParams())).toMatchObject({newOrders:0,activeOrders:1,totals:{revenue:0}});
    await updateOrder(seller,id,{action:'selesai'},true);
    const expense = {key:'expense-request-123456',amount:500,account:'operasional',description:'Biaya kemasan'};
    await addExpense(seller,expense);
    await addExpense(seller,expense);
    const ledger = await sellerFinances(seller,new URLSearchParams());
    expect(ledger.totals).toMatchObject({income:5000,revenue:5000,cogs:2200,operating:500});
    expect(ledger.estimate).toBe(2300);
    expect(ledger.cashFlow).toBe(4500);
    expect(ledger.trend.reduce((sum,day)=>sum+day.revenue,0)).toBe(ledger.totals.revenue);
    expect(ledger).toMatchObject({newOrders:0,activeOrders:0});
    const manual = await sellerFinances(seller,new URLSearchParams({source:'manual'}));
    expect(manual.entries).toHaveLength(1);
    expect(manual.cashFlow).toBe(-500);
    expect(manual.estimate).toBe(2300);
    expect(ledger.entries.filter(entry=>entry.source==='order').every(entry=>entry.sourceId===id)).toBe(true);
  });

  it('archives moderated reviews with reason atomically and confines Ojek mutations to superadmins',async () => {
    const admin = session('admin','superadmin');
    const record = {name:'Ojek desa',description:'Antar lokal',hours:'08.00–17.00',phone:'081234567890',active:true};
    await expect(saveDriverListing(session('seller-a','seller'),record)).rejects.toMatchObject({status:403});
    const {id} = await saveDriverListing(admin,record);
    expect((await db.doc('ojek/'+id).get()).get('phone')).toBe('6281234567890');
    await removeDriverListing(admin,id);
    expect((await db.doc('ojek/'+id).get()).exists).toBe(false);
    await db.doc('ulasan/r-test').set({rating:1,comment:'paket tidak datang'});
    await expect(moderateReview(admin,{id:'r-test',reason:''})).rejects.toMatchObject({status:400});
    await moderateReview(admin,{id:'r-test',reason:'Data pribadi terungkap'});
    expect((await db.doc('ulasan/r-test').get()).exists).toBe(false);
    expect((await db.doc('review_archive/r-test').get()).get('reason')).toBe('Data pribadi terungkap');
    const kept = await saveDriverListing(admin,{...record,name:'Ojek pasar'});
    await db.collection('analytics_events').add({event_type:'OJEK_CHAT_CLICK',ojek_id:kept.id,session_id:'s1',createdAt:new Date()});
    await db.collection('analytics_events').add({event_type:'OJEK_CHAT_CLICK',ojek_id:kept.id,session_id:'s1',createdAt:new Date()});
    await db.collection('analytics_events').add({event_type:'WHATSAPP_CLICK',session_id:'s2',createdAt:new Date()});
    const metrics = await ojekMetrics(7);
    expect(metrics).toMatchObject({active:1,hidden:0,clicks:2,visitors:1,top:[{id:kept.id,name:'Ojek pasar',clicks:2}]});
    expect(metrics.trend).toHaveLength(7);
    await expect(ojekMetrics(5)).rejects.toMatchObject({status:400});
  });

  it('serves authenticated cart checkout through the route handler and denies a buyer access to seller routes',async () => {
    const {GET,POST} = await import('@/app/api/marketplace/[resource]/route');
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    if (!authHost || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(authHost)) throw new Error('Gunakan emulator Auth lokal.');
    const credentials = {email:'route-test@example.invalid',password:'Emulator-only-password',returnSecureToken:true};
    const result = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials),
    });
    const {idToken,localId} = await result.json();
    expect(result.ok).toBe(true);
    await db.doc('users/'+localId).set({role:'pelanggan'});
    const url = 'http://localhost/api/marketplace/';
    const headers = {'Authorization':`Bearer ${idToken}`,'Content-Type':'application/json'};
    const params = (resource: string) => ({params:Promise.resolve({resource})});
    expect((await GET(new Request(url+'seller-orders',{headers}),params('seller-orders'))).status).toBe(403);
    expect((await GET(new Request(url+'cart'),params('cart'))).status).toBe(401);
    const cart = await POST(new Request(url+'cart',{method:'POST',headers,body:JSON.stringify({productId:'p-a',quantity:1})}),params('cart'));
    expect(cart.status).toBe(200);
    const order = await POST(new Request(url+'checkout',{method:'POST',headers,body:JSON.stringify(attempt('auth-route'))}),params('checkout'));
    expect(order.status).toBe(201);
  });
});

describe('pemeliharaan Spark', () => {
  it('melepaskan stok toko saat checkout dan mengabaikan pesanan lain atau yang belum jatuh tempo', async () => {
    await setCartItem('pembeli-baru','p-a',1);
    const old = await db.doc('produk/p-a').get();
    await old.ref.update({ stock_available: 0, stock_reserved: 1 });
    const pending = { paymentMethod: 'qris', paymentStatus: 'menunggu', fulfillmentStatus: 'menunggu' };
    await Promise.all([
      db.doc('orders/expired-in-shop').set({ ...pending, id:'expired-in-shop', buyerId:'pembeli-lama', businessId:'shop-a',
        items:[{productId:'p-a',quantity:1}], paymentDeadlineAt:Date.now()-10000 }),
      db.doc('orders/future-in-shop').set({ ...pending, id:'future-in-shop', buyerId:'pembeli-lama', businessId:'shop-a',
        items:[{productId:'p-a',quantity:1}], paymentDeadlineAt:Date.now()+300000 }),
      db.doc('orders/other-shop').set({ ...pending, id:'other-shop', buyerId:'pembeli-lama', businessId:'shop-b',
        items:[{productId:'p-b',quantity:1}], paymentDeadlineAt:Date.now()-10000 }),
    ]);
    const result = await checkout('pembeli-baru',attempt('new-after-expiry'));
    expect(result.orderIds).toHaveLength(1);
    expect((await db.doc('orders/expired-in-shop').get()).get('fulfillmentStatus')).toBe('kedaluwarsa');
    expect((await db.doc('orders/future-in-shop').get()).get('fulfillmentStatus')).toBe('menunggu');
    expect((await db.doc('orders/other-shop').get()).get('fulfillmentStatus')).toBe('menunggu');
    expect((await db.doc('produk/p-a').get()).get('stock_reserved')).toBe(1);
  });

  it('dua daftar pelanggan serentak hanya melepas cadangan sekali', async () => {
    const buyer = session('pembeli');
    await db.doc('produk/p-a').update({ stock_available:0, stock_reserved:1 });
    await db.doc('orders/expired-for-buyer').set({ id:'expired-for-buyer', buyerId:buyer.uid, businessId:'shop-a',
      items:[{productId:'p-a',quantity:1}], createdAt:Date.now()-20000, paymentDeadlineAt:Date.now()-10000,
      paymentMethod:'qris', paymentStatus:'ditolak', fulfillmentStatus:'menunggu' });
    await Promise.all([listOrders(buyer,false), listOrders(buyer,false)]);
    expect((await db.doc('produk/p-a').get()).data()).toMatchObject({ stock_available:1,stock_reserved:0 });
    expect((await db.collection('orders/expired-for-buyer/history').get()).size).toBe(1);
  });

  it('menghapus event lewat tenggat dan menyimpan batas harian', async () => {
    const { pruneAnalyticsEvents } = await import('@/lib/server/analytics-retention');
    const now = Timestamp.fromMillis(Date.UTC(2026,11,11,12));
    const expired = Timestamp.fromMillis(now.toMillis()-1);
    await Promise.all([
      db.doc('analytics_events/old1').set({ expireAt:expired }),
      db.doc('analytics_events/old2').set({ expireAt:expired }),
      db.doc('analytics_events/current').set({ expireAt:Timestamp.fromMillis(now.toMillis()+5000) }),
      db.doc('analytics_events/legacy').set({ event_type:'VIEW' }),
      db.doc('maintenance/analyticsRetention').set({ day:'2026-12-11', deleted:997 }),
    ]);
    const results = await Promise.all([pruneAnalyticsEvents(now),pruneAnalyticsEvents(now)]);
    expect(results.reduce((sum,value)=>sum+value.deleted,0)).toBe(1);
    expect((await db.doc('maintenance/analyticsRetention').get()).get('deleted')).toBe(998);
    expect((await db.doc('analytics_events/current').get()).exists).toBe(true);
    expect((await db.doc('analytics_events/legacy').get()).exists).toBe(true);
    const later = Timestamp.fromMillis(now.toMillis()+86_400_000);
    expect((await pruneAnalyticsEvents(later)).deleted).toBe(2);
  });
});