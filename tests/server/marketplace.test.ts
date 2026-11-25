import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import type { Session } from '@/lib/server/session';
import type { CheckoutSelection } from '@/lib/marketplace/contracts';
import { exchangeFirestore, type FirestoreRequest } from '@/lib/firestore/wire';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error('Gunakan emulator Firestore lokal.');
const app = initializeApp({projectId:'demo-palugada'},'marketplace-test');
const db = getFirestore(app);
vi.mock('@/lib/server/admin',() => ({adminDb:()=>db,adminAuth:()=>getAuth(app),prepareAdmin:async()=>{}}));
const { cartOverview, checkout, previewCheckout, setCartItem, saveAddress } = await import('@/lib/server/marketplace');
const { updateOrder, orderDetail, listOrders, expireOverdueOrders } = await import('@/lib/server/orders');
const { savePromotion } = await import('@/lib/server/seller-promotions');
const { listContacts, saveContact } = await import('@/lib/server/seller-contacts');
const { inventoryOverview, mutateInventory } = await import('@/lib/server/inventory');
const { addExpense, sellerFinances } = await import('@/lib/server/finances');
const { moderateReview, platformMetrics, saveDriverListing, removeDriverListing } = await import('@/lib/server/platform-marketplace');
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
    await updateOrder(seller,id,{action:'terima_qris'},true);
    await updateOrder(seller,id,{action:'proses'},true);
    await updateOrder(seller,id,{action:'batal',reason:'Pembatalan oleh toko'},true);
    expect((await db.doc('produk/p-a').get()).data()).toMatchObject({stock_available:1,stock_reserved:0});
    await updateOrder(seller,id,{action:'refund',reason:'Pengembalian manual terverifikasi'},true);
    await expect(updateOrder(seller,id,{action:'refund',reason:'Pengembalian manual terverifikasi'},true)).rejects.toMatchObject({status:409});
    expect((await db.collection('ledger_entries').get()).size).toBe(2);
    expect((await db.doc('orders/'+id).get()).get('paymentStatus')).toBe('dikembalikan');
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
    const purchase = await mutateInventory(seller,{key:'inventory-purchase',action:'purchase',materialId:material.id,vendorId:vendor.id,quantity:1.5,unitCost:10000});
    await mutateInventory(seller,{key:'inventory-receive-one',action:'receive',id:purchase.id});
    await mutateInventory(seller,{key:'inventory-receive-two',action:'receive',id:purchase.id});
    expect((await db.doc('materials/'+material.id).get()).get('stock')).toBe(1.5);
    expect((await db.collection('stock_movements').get()).size).toBe(1);
    expect((await db.collection('ledger_entries').get()).size).toBe(1);
    const ledger = await sellerFinances(seller,new URLSearchParams());
    expect(ledger.totals.purchases).toBe(15000);
    expect(ledger.cashFlow).toBe(-15000);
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
    expect((await sellerFinances(seller,new URLSearchParams())).totals.revenue).toBe(0);
    await updateOrder(seller,id,{action:'selesai'},true);
    const expense = {key:'expense-request-123456',amount:500,account:'operasional',description:'Biaya kemasan'};
    await addExpense(seller,expense);
    await addExpense(seller,expense);
    const ledger = await sellerFinances(seller,new URLSearchParams());
    expect(ledger.totals).toMatchObject({income:5000,revenue:5000,cogs:2200,operating:500});
    expect(ledger.estimate).toBe(2300);
    expect(ledger.cashFlow).toBe(4500);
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
    expect((await platformMetrics(7)).activeSellers).toBe(2);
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
