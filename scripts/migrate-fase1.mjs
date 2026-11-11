/**
 * Migrasi Fase 1 — role & kepemilikan toko.
 *
 *   node scripts/migrate-fase1.mjs                  # nonprod, hanya tampilkan rencana
 *   node scripts/migrate-fase1.mjs --apply          # nonprod, jalankan
 *   node scripts/migrate-fase1.mjs --env prod ...   # prod (hanya saat rilis, Fase 9)
 *
 * Yang dilakukan (aman diulang, tidak membuat efek ganda):
 *   1. users/{uid}.role: 'admin' → 'superadmin'; kosong/tak dikenal → 'pelanggan'.
 *   2. users/{uid}.business_id: diisi null bila belum ada.
 *   3. Custom claims `role` (+ `business_id` untuk seller) disamakan dengan dokumen users.
 *   4. bisnis/{id}.owner_uid: diisi null bila belum ada (ditautkan superadmin di Fase 2).
 *
 * Kredensial: FIREBASE_SERVICE_ACCOUNT_PATH di .env.<env>.
 */
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const ENV = args.includes('--env') ? args[args.indexOf('--env') + 1] : 'nonprod';
if (!['nonprod', 'prod'].includes(ENV)) throw new Error(`--env harus nonprod atau prod, bukan "${ENV}"`);

const envFile = `.env.${ENV}`;
if (!existsSync(envFile)) throw new Error(`${envFile} tidak ditemukan.`);
const env = parseEnv(readFileSync(envFile, 'utf8'));
const account = JSON.parse(readFileSync(env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
if (account.project_id !== env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
  throw new Error(`Service account (${account.project_id}) beda dengan ${envFile} (${env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}).`);
}

const app = initializeApp({ credential: cert(account), projectId: account.project_id });
const db = getFirestore(app);
const auth = getAuth(app);

const ROLES = ['pelanggan', 'seller', 'superadmin'];
const mapRole = (r) => (r === 'admin' ? 'superadmin' : ROLES.includes(r) ? r : 'pelanggan');

console.log(`\n[migrasi fase 1] project "${account.project_id}" — ${APPLY ? 'MENJALANKAN' : 'RENCANA SAJA (tambah --apply untuk menjalankan)'}\n`);
if (ENV === 'prod') console.warn('!!! PROD: pastikan sudah backup sebelum --apply.\n');

let changes = 0;
const plan = (msg, fn) => { changes++; console.log('  •', msg); return APPLY ? fn() : null; };

// 1–2. users
console.log('users:');
const users = await db.collection('users').get();
const roleByUid = new Map();
for (const d of users.docs) {
  const data = d.data();
  const role = mapRole(data.role);
  roleByUid.set(d.id, { role, business_id: data.business_id ?? null });
  const patch = {};
  if (data.role !== role) patch.role = role;
  if (!('business_id' in data)) patch.business_id = null;
  if (Object.keys(patch).length) {
    await plan(`${d.id} (${data.email ?? '-'}): ${JSON.stringify(patch)}${data.role !== role ? ` (dari "${data.role ?? ''}")` : ''}`,
      () => d.ref.update(patch));
  }
}

// 3. custom claims
console.log('\nclaims (akun login):');
let pageToken;
const noDoc = [];
do {
  const page = await auth.listUsers(1000, pageToken);
  for (const u of page.users) {
    const info = roleByUid.get(u.uid);
    if (!info) { noDoc.push(u.email ?? u.uid); continue; }
    const want = { ...(u.customClaims ?? {}), role: info.role };
    if (info.role === 'seller' && info.business_id) want.business_id = info.business_id;
    else delete want.business_id;
    if (JSON.stringify(u.customClaims ?? {}) !== JSON.stringify(want)) {
      await plan(`${u.email ?? u.uid}: ${JSON.stringify(u.customClaims ?? {})} → ${JSON.stringify(want)}`,
        () => auth.setCustomUserClaims(u.uid, want));
    }
  }
  pageToken = page.pageToken;
} while (pageToken);
if (noDoc.length) console.log(`  (dilewati, belum punya dokumen users: ${noDoc.join(', ')})`);

// 4. bisnis.owner_uid
console.log('\nbisnis:');
const bisnis = await db.collection('bisnis').get();
for (const d of bisnis.docs) {
  if (!('owner_uid' in d.data())) {
    await plan(`${d.id} (${d.get('business_name') ?? '-'}): owner_uid = null`, () => d.ref.update({ owner_uid: null }));
  }
}

console.log(`\n${changes} perubahan ${APPLY ? 'dijalankan' : 'direncanakan'}.${changes === 0 ? ' Data sudah sesuai.' : ''}\n`);
