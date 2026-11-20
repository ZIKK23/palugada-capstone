import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const target = process.argv[2];
const local = target === '--emulator';
if (process.argv.length !== 3 || (!local && target !== '--nonprod')) {
  throw new Error('Gunakan --emulator atau --nonprod.');
}

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const loopback = /^127\.0\.0\.1:[1-9][0-9]{0,4}$/;
const projectId = local ? 'demo-palugada' : 'palugada-nonprod';
const accountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
const shopId = 'palugada-demo-shop';
const buyerUid = 'buyer-palugada-demo';
const sellerUid = 'seller-palugada-demo';
const adminUid = 'admin-palugada-demo';
const password = process.env.PALUGADA_DEMO_PASSWORD;

function cloudCredential() {
  if (firestoreHost || authHost) throw new Error('Lepaskan variabel emulator sebelum memakai --nonprod.');
  const envFile = new URL('../.env.nonprod',import.meta.url);
  const config = existsSync(envFile) ? parseEnv(readFileSync(envFile,'utf8')) : {};
  const file = accountPath || config.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (!file) throw new Error('Isi FIREBASE_SERVICE_ACCOUNT_PATH untuk palugada-nonprod.');
  const absolute = resolve(file);
  const workspace = fileURLToPath(new URL('../../../',import.meta.url));
  // A configured key can live outside the repository but stays inside the project workspace.
  const location = relative(workspace,absolute);
  if (location.startsWith('..') || isAbsolute(location) || !existsSync(absolute)) {
    throw new Error('File service account nonprod tidak ditemukan di workspace.');
  }
  const actual = relative(workspace,realpathSync(absolute));
  if (actual.startsWith('..') || isAbsolute(actual)) throw new Error('Lokasi fisik service account di luar workspace.');
  const account = JSON.parse(readFileSync(absolute,'utf8'));
  if (account.project_id !== projectId) throw new Error('Project service account harus palugada-nonprod.');
  return cert(account);
}

if (local && (!loopback.test(firestoreHost ?? '') || !loopback.test(authHost ?? '') || !password || password.length<8)) {
  throw new Error('Atur kedua host emulator loopback dan PALUGADA_DEMO_PASSWORD.');
}

const app = initializeApp({projectId,...(local ? {} : {credential:cloudCredential()})});
try {
  const db = getFirestore(app);
  const records = new Map();
  const active = {is_active:true,deletedAt:null};
  const qr = readFileSync(new URL('./demo/qris-demo.png',import.meta.url),'base64');
  const driver = JSON.parse(readFileSync(new URL('../lib/marketplace/demo-ojek.json',import.meta.url),'utf8'));
  const {id:driverId,...listing} = driver;

  if (local) {
    const auth = getAuth(app);
    const users = [
      {uid:buyerUid, email:'buyer.demo@palugada.test', displayName:'Pembeli Demo', role:'pelanggan'},
      {uid:sellerUid, email:'seller.demo@palugada.test', displayName:'Penjual Demo', role:'seller', business_id:shopId},
      {uid:adminUid, email:'admin.demo@palugada.test', displayName:'Admin Demo', role:'superadmin'},
    ];
    for (const {uid,email,displayName,role,business_id} of users) {
      const existing = await auth.getUser(uid).catch(error=>{
        if (error.code==='auth/user-not-found') return null;
        throw error;
      });
      if (existing && existing.email!==email) throw new Error('UID akun demo sudah dipakai oleh akun lain.');
      if (!existing) await auth.createUser({uid,email,password,displayName,emailVerified:true});
      await auth.setCustomUserClaims(uid,{role,...(business_id ? {business_id} : {})});
      records.set(`users/${uid}`,{email,role,displayName,...(business_id ? {business_id} : {})});
    }
    records.set(`users/${buyerUid}/addresses/demo-home`,{
      label:'Rumah Demo',recipient:'Pembeli Demo',phone:'081000000000',address:'Alamat simulasi, Banjarsari, Garut',
    });
  }

  records.set(`bisnis/${shopId}`,{
    ...active,demo:true,business_name:'Dapur Banjarsari (Demo)',owner_uid:local?sellerUid:null,
    area_name:'Banjarsari',business_description:'Toko contoh untuk mencoba alur belanja PALUGADA.',
    business_address:'Lokasi simulasi, Banjarsari, Garut',
    payment_cash:true,payment_qris:true,qris_image_url:`data:image/png;base64,${qr}`,
    fulfillment_pickup:true,fulfillment_delivery:true,delivery_fee:5000,
  });
  records.set('kategori/palugada-demo-makanan',{...active,category_name:'Makanan & Minuman Demo',category_type:'PRODUCT'});
  records.set('kategori/palugada-demo-jasa',{...active,category_name:'Jasa Demo',category_type:'SERVICE'});
  records.set('produk/palugada-demo-kopi',{
    ...active,demo:true,business_id:shopId,category_id:'palugada-demo-makanan',
    product_name:'Kopi Aren Banjarsari (Demo)',product_price:18000,
    product_description:'Produk uji untuk keranjang, pembayaran, dan pengantaran.',
    stock_available:24,stock_reserved:0,min_stock:5,
  });
  records.set('produk/palugada-demo-kopi/internal/finance',{cost_price:8500});
  records.set('produk/palugada-demo-keripik',{
    ...active,demo:true,business_id:shopId,category_id:'palugada-demo-makanan',
    product_name:'Keripik Pisang Banjarsari (Demo)',product_price:12000,
    product_description:'Produk uji kedua untuk memeriksa jumlah dan total belanja.',
    stock_available:20,stock_reserved:0,min_stock:5,
  });
  records.set('produk/palugada-demo-keripik/internal/finance',{cost_price:6000});
  records.set('jasa/palugada-demo-foto',{
    ...active,demo:true,business_id:shopId,category_id:'palugada-demo-jasa',service_name:'Foto Produk UMKM (Demo)',
    service_description:'Contoh tampilan jasa pada katalog.',price_type:'STARTING_FROM',minimum_price:50000,
    availability_type:'BY_REQUEST',
  });
  records.set(`ojek/${driverId}`,listing);

  const paths = [...records.keys()];
  const inserted = await db.runTransaction(async tx=>{
    const snapshots = await tx.getAll(...paths.map(path=>db.doc(path)));
    const missing = snapshots.filter(doc=>!doc.exists);
    for (const doc of missing) tx.create(doc.ref,records.get(doc.ref.path));
    return missing.length;
  });
  console.log(`${projectId}: ${inserted} dokumen contoh ditambahkan, ${paths.length-inserted} dokumen dipertahankan.`);
  if (local) console.log('Akun emulator: buyer.demo@palugada.test, seller.demo@palugada.test, admin.demo@palugada.test');
} catch {
  console.error('Seed demo tidak selesai. Periksa akses proyek, koneksi, dan konfigurasi emulator.');
  process.exitCode = 1;
} finally {
  await deleteApp(app);
}
