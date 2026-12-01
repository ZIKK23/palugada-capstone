import {beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
if(!process.env.FIRESTORE_EMULATOR_HOST||!process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Jalankan dengan emulator lokal.');
const project='demo-palugada';
const app=initializeApp({projectId:project},'test-workspace');const db=getFirestore(app);
vi.mock('@/lib/server/admin',()=>({adminDb:()=>db}));
vi.mock('@/lib/server/session',()=>({requireSession:async(request:Request)=>{
  const uid=request.headers.get('x-test-seller');
  return uid?{uid,role:'seller'}:Response.json({error:'Unauthorized'},{status:401});
}}));
const {sellerWorkspace}=await import('@/lib/server/seller-workspace');
const request=(kind:string,method='GET',body?:Record<string,unknown>,uid='seller-a')=>sellerWorkspace(new Request('http://localhost/api/seller/'+kind,{method,headers:{'x-test-seller':uid},...(body?{body:JSON.stringify(body)}:{})}),kind);
beforeEach(async()=>{
 await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${project}/databases/(default)/documents`,{method:'DELETE'});
 await db.doc('users/seller-a').set({role:'seller',business_id:'shop-a'});
 await db.doc('users/seller-b').set({role:'seller',business_id:'shop-b'});
 await db.doc('bisnis/shop-a').set({owner_uid:'seller-a',business_name:'Usaha A'});
 await db.doc('bisnis/shop-b').set({owner_uid:'seller-b',business_name:'Usaha B'});
 await db.doc('kategori/cat-product').set({category_type:'PRODUCT',is_active:true,category_name:'Barang'});
 await db.doc('kategori/cat-service').set({category_type:'SERVICE',is_active:true,category_name:'Jasa'});
 await db.doc('produk/other').set({business_id:'shop-b',product_name:'Milik B'});
});
afterAll(()=>deleteApp(app));
describe('seller workspace isolation and validation',()=>{
 it('rejects missing session',async()=>{expect((await request('produk','GET',undefined,'')).status).toBe(401);});
 it('lists only own products',async()=>{await db.doc('produk/own').set({business_id:'shop-a',product_name:'Milik A'});const data=await (await request('produk')).json();expect(data.items.map((d:{id:string})=>d.id)).toEqual(['own']);});
 it('rejects ownership mismatch',async()=>{await db.doc('bisnis/shop-a').update({owner_uid:'seller-b'});expect((await request('settings')).status).toBe(403);});
 it('creates product with server ownership, initial stock and audit',async()=>{
  const response=await request('produk','POST',{product_name:'Kopi Desa',category_id:'cat-product',product_price:5000,stock_available:8});expect(response.status).toBe(201);
  const {id}=await response.json();expect((await db.doc('produk/'+id).get()).data()).toMatchObject({business_id:'shop-a',stock_available:8,stock_reserved:0});expect((await db.collection('audit_logs').get()).size).toBe(1);
 });
 it('rejects editing another shop product without audit',async()=>{expect((await request('produk','PATCH',{id:'other',product_name:'Diambil'})).status).toBe(403);expect((await db.collection('audit_logs').get()).empty).toBe(true);});
 it('stores cost privately and migrates legacy cost when the owner edits',async()=>{
  const result=await request('produk','POST',{product_name:'Kopi Desa',category_id:'cat-product',product_price:5000,cost_price:2500});
  expect(result.status).toBe(201);
  const {id}=await result.json();
  expect((await db.doc('produk/'+id).get()).get('cost_price')).toBeUndefined();
  expect((await db.doc('produk/'+id+'/internal/finance').get()).get('cost_price')).toBe(2500);
  await db.doc('produk/legacy').set({business_id:'shop-a',product_name:'Kopi Lama',category_id:'cat-product',product_price:5000,cost_price:1700});
  expect((await request('produk','PATCH',{id:'legacy',is_active:false})).status).toBe(200);
  expect((await db.doc('produk/legacy').get()).get('cost_price')).toBeUndefined();
  expect((await db.doc('produk/legacy/internal/finance').get()).get('cost_price')).toBe(1700);
  const list=await (await request('produk')).json();
  expect(list.items).toContainEqual(expect.objectContaining({id,cost_price:2500}));
 });
 it('rejects stock editing and reserved stock injection',async()=>{expect((await request('produk','PATCH',{id:'other',stock_available:99})).status).toBe(400);expect((await request('produk','POST',{stock_reserved:99})).status).toBe(400);});
 it('rejects shop injection and negative price',async()=>{expect((await request('produk','POST',{business_id:'shop-b'})).status).toBe(400);expect((await request('produk','POST',{product_price:-1})).status).toBe(400);});
 it('rejects mismatched category without writes',async()=>{expect((await request('produk','POST',{product_name:'Produk',product_price:1,category_id:'cat-service'})).status).toBe(400);expect((await db.collection('audit_logs').get()).empty).toBe(true);});
 it('rejects fractional stock',async()=>{expect((await request('produk','POST',{stock_available:1.5})).status).toBe(400);});
 it('creates service without checkout and rejects inverted range',async()=>{
  expect((await request('jasa','POST',{service_name:'Servis Mesin',category_id:'cat-service',price_type:'RANGE',minimum_price:10,maximum_price:1})).status).toBe(400);
  expect((await request('jasa','POST',{service_name:'Servis Mesin',category_id:'cat-service'})).status).toBe(201);
 });
 it('requires payment and fulfillment choices, and QRIS image',async()=>{
  expect((await request('settings','PATCH',{payment_cash:false,payment_qris:false})).status).toBe(400);
  expect((await request('settings','PATCH',{payment_cash:true,payment_qris:true,fulfillment_pickup:true})).status).toBe(400);
  expect((await request('settings','PATCH',{payment_cash:true,payment_qris:false,fulfillment_pickup:false,fulfillment_delivery:false})).status).toBe(400);
 });
 it('stores only a listed area',async()=>{
  const settings={payment_cash:true,payment_qris:false,fulfillment_pickup:true,fulfillment_delivery:false};
  for(const area_name of ['','Cibodas',null])expect((await request('settings','PATCH',{...settings,area_name})).status).toBe(400);
  expect((await request('settings','PATCH',{...settings,area_name:'CIBODAS'})).status).toBe(200);
  expect((await db.doc('bisnis/shop-a').get()).get('area_name')).toBe('CIBODAS');
 });
 it('updates settings and records audit atomically',async()=>{
  expect((await request('settings','PATCH',{business_name:'Usaha Baru',payment_cash:true,payment_qris:false,fulfillment_pickup:true,fulfillment_delivery:false})).status).toBe(200);
  expect((await db.doc('bisnis/shop-a').get()).get('business_name')).toBe('Usaha Baru');expect((await db.collection('audit_logs').get()).size).toBe(1);
 });
});
describe('superadmin lock',()=>{
 const lock={reason:'Foto tidak sesuai',at:1};
 beforeEach(async()=>{
  await db.doc('produk/locked').set({business_id:'shop-a',product_name:'Kopi',category_id:'cat-product',product_price:5000,is_active:false,admin_lock:lock});
  await db.doc('jasa/locked').set({business_id:'shop-a',service_name:'Servis',category_id:'cat-service',is_active:false,admin_lock:lock});
 });
 it('shows the reason and time of the lock',async()=>{
  const data=await (await request('produk')).json();
  const item=data.items.find((d:{id:string})=>d.id==='locked');
  expect(item.admin_lock).toEqual({reason:'Foto tidak sesuai',at:1});
 });
 it('blocks reactivation while locked but allows other edits',async()=>{
  for(const kind of ['produk','jasa']){
   const res=await request(kind,'PATCH',{id:'locked',is_active:true});
   expect(res.status).toBe(409);
   expect((await res.json()).error).toContain('Foto tidak sesuai');
   expect((await db.doc(kind+'/locked').get()).get('is_active')).toBe(false);
  }
  expect((await request('produk','PATCH',{id:'locked',product_name:'Kopi Baru',is_active:false})).status).toBe(200);
  expect((await request('produk','PATCH',{id:'locked',admin_lock:null})).status).toBe(400);
  expect((await db.doc('produk/locked').get()).get('admin_lock')).toEqual(lock);
 });
 it('allows reactivation after unlock',async()=>{
  await db.doc('produk/locked').update({admin_lock:null});
  expect((await request('produk','PATCH',{id:'locked',is_active:true})).status).toBe(200);
  expect((await db.doc('produk/locked').get()).get('is_active')).toBe(true);
 });
});
