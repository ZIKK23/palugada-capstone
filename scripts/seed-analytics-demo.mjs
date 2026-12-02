/**
 * Event analitik demo untuk dasbor /admin (donut "UMKM paling diminati", aktivitas, tren).
 *
 *   node scripts/seed-analytics-demo.mjs            # nonprod: tambah event demo
 *   node scripts/seed-analytics-demo.mjs --delete   # nonprod: hapus semua event demo
 *
 * Hanya nonprod. Setiap event ditandai `demo: true` dan memakai toko aktif yang sudah ada.
 * createdAt dibuat beberapa menit terakhir supaya dasbor yang sedang terbuka ikut
 * menerimanya lewat kursor; expireAt 90 hari seperti event asli.
 * Kredensial: FIREBASE_SERVICE_ACCOUNT_PATH di .env.nonprod.
 */
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const env = parseEnv(readFileSync('.env.nonprod', 'utf8'));
const account = JSON.parse(readFileSync(env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
if (account.project_id !== 'palugada-nonprod') throw new Error(`Hanya untuk palugada-nonprod, bukan "${account.project_id}".`);
const db = getFirestore(initializeApp({ credential: cert(account), projectId: account.project_id }));
const col = db.collection('analytics_events');

if (process.argv.includes('--delete')) {
  const snap = await col.where('demo', '==', true).get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    snap.docs.slice(i, i + 400).forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  console.log(`${snap.size} event demo dihapus.`);
  process.exit(0);
}

const shops = (await db.collection('bisnis').where('is_active', '==', true).get()).docs
  .map((doc) => ({ id: doc.id, name: String(doc.get('business_name') ?? doc.id) }))
  .slice(0, 5);
if (shops.length === 0) throw new Error('Belum ada toko aktif.');

// Bobot menurun supaya potongan donut berbeda ukuran.
const weights = [14, 10, 7, 5, 3];
const types = ['BUSINESS_VIEW', 'WHATSAPP_CLICK', 'MARKETPLACE_CLICK', 'SHARE_CLICK'];
const legacy = { BUSINESS_VIEW: 'view_business', WHATSAPP_CLICK: 'click_wa', MARKETPLACE_CLICK: 'click_marketplace', SHARE_CLICK: 'click_share' };
const now = Date.now();
const batch = db.batch();
let count = 0;
shops.forEach((shop, s) => {
  for (let i = 0; i < weights[s]; i++) {
    const type = types[(i + s) % types.length];
    const at = Timestamp.fromMillis(now - (count + 1) * 7_000);
    batch.set(col.doc(), {
      demo: true,
      Channel_Click_Type: legacy[type],
      Top_Business_Profile: shop.name,
      Top_Clicked_Item: '',
      session_id: `demo_${s}_${i % 4}`,
      event_type: type,
      business_id: shop.id,
      product_id: null,
      service_id: null,
      destination_url: type === 'BUSINESS_VIEW' ? shop.name : null,
      createdAt: at,
      timestamp: at,
      expireAt: Timestamp.fromMillis(now + 90 * 86_400_000),
    });
    count++;
  }
});
await batch.commit();
console.log(`${count} event demo ditambahkan untuk ${shops.length} toko: ${shops.map((s, i) => `${s.name} (${weights[i]})`).join(', ')}.`);
