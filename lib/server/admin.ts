import 'server-only';

import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { managedSecret } from '@/lib/edge/secrets';
import { emulatorHost } from '@/lib/firebase-emulator';

// ============================================================
// Firebase Admin SDK (khusus server: Route Handler, Server Action, skrip).
//
// Kredensial dibaca dari file env yang SAMA dengan yang dipilih FIREBASE_ENV
// di next.config.ts (.env.nonprod / .env.prod), lalu dari environment hosting:
//   FIREBASE_SERVICE_ACCOUNT_PATH  path ke file JSON service account
//   FIREBASE_SERVICE_ACCOUNT_JSON  isi JSON service account (opsional di hosting)
//
// Di produksi tanpa kunci (App Hosting), server memakai identitasnya sendiri
// (Application Default Credentials). Akun layanan App Hosting butuh role
// Cloud Datastore User dan Firebase Authentication Admin.
//
// Pengaman: project service account / project server harus sama dengan
// NEXT_PUBLIC_FIREBASE_PROJECT_ID, supaya server tidak diam-diam menulis ke
// project lain (misalnya prod) saat browser memakai nonprod.
// ============================================================

function readServerEnv(key: string): string | undefined {
  if (process.env[key]) return process.env[key];
  const envFile = `.env.${process.env.FIREBASE_ENV ?? 'nonprod'}`;
  if (existsSync(/* turbopackIgnore: true */ envFile)) {
    const value = parseEnv(readFileSync(/* turbopackIgnore: true */ envFile, 'utf8'))[key];
    if (value) return value;
  }
  return undefined;
}

type AdminAccount = ServiceAccount & { project_id?: string };

function loadServiceAccount(): AdminAccount {
  const json = readServerEnv('FIREBASE_SERVICE_ACCOUNT_JSON');
  const path = readServerEnv('FIREBASE_SERVICE_ACCOUNT_PATH');

  if (json) return JSON.parse(json);
  if (path) {
    if (!existsSync(/* turbopackIgnore: true */ path)) {
      throw new Error(`[firebase-admin] File service account tidak ditemukan: ${path}`);
    }
    return JSON.parse(readFileSync(/* turbopackIgnore: true */ path, 'utf8'));
  }
  throw new Error(
    '[firebase-admin] Kredensial belum diatur. Isi FIREBASE_SERVICE_ACCOUNT_PATH di ' +
      `.env.${process.env.FIREBASE_ENV ?? 'nonprod'} (lihat .env.example).`,
  );
}

function createAdminApp(account?: AdminAccount): App {
  if (getApps().length > 0) return getApp();
  if (emulatorHost('FIRESTORE_EMULATOR_HOST') && emulatorHost('FIREBASE_AUTH_EMULATOR_HOST')) {
    return initializeApp({projectId:'demo-palugada'});
  }

  if (!account && process.env.NODE_ENV === 'production') throw new Error('Firebase Admin belum diinisialisasi.');
  account ??= loadServiceAccount();
  const accountProject = account.projectId ?? account.project_id;
  const clientProject = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (!accountProject || accountProject !== clientProject) {
    throw new Error(
      `[firebase-admin] Project service account "${accountProject ?? '(kosong)'}" ` +
        `tidak sama dengan NEXT_PUBLIC_FIREBASE_PROJECT_ID "${clientProject ?? '(kosong)'}".`,
    );
  }

  return initializeApp({ credential: cert(account), projectId: accountProject });
}

// Project tempat server berjalan (App Hosting / Cloud Run), dari env lalu metadata server.
async function runtimeProjectId(): Promise<string | undefined> {
  const fromEnv = process.env.GOOGLE_CLOUD_PROJECT ?? process.env.GCLOUD_PROJECT;
  if (fromEnv) return fromEnv;
  try {
    const config = process.env.FIREBASE_CONFIG ? JSON.parse(process.env.FIREBASE_CONFIG) : null;
    if (typeof config?.projectId === 'string' && config.projectId) return config.projectId;
  } catch { /* abaikan, coba metadata */ }
  try {
    const response = await fetch('http://metadata.google.internal/computeMetadata/v1/project/project-id', {
      headers: { 'Metadata-Flavor': 'Google' }, cache: 'no-store', signal: AbortSignal.timeout(3000),
    });
    if (response.ok) return (await response.text()).trim() || undefined;
  } catch { /* bukan di Google Cloud */ }
  return undefined;
}

// Tanpa kunci: identitas server (Application Default Credentials). Pengaman project tetap.
function createKeylessApp(serverProject: string | undefined): App {
  if (getApps().length > 0) return getApp();
  const clientProject = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!serverProject || serverProject !== clientProject) {
    throw new Error(
      `[firebase-admin] Project server "${serverProject ?? '(tidak diketahui)'}" ` +
        `tidak sama dengan NEXT_PUBLIC_FIREBASE_PROJECT_ID "${clientProject ?? '(kosong)'}".`,
    );
  }
  return initializeApp({ projectId: serverProject });
}

let preparing: Promise<void> | null = null;

async function initAdmin(): Promise<void> {
  if (emulatorHost('FIRESTORE_EMULATOR_HOST') && emulatorHost('FIREBASE_AUTH_EMULATOR_HOST')) {
    createAdminApp();
    return;
  }
  const secret = await managedSecret('FIREBASE_SERVICE_ACCOUNT_JSON');
  if (secret) {
    createAdminApp(JSON.parse(secret));
    return;
  }
  // Produksi tanpa kunci: pakai identitas server. Di laptop (dev) tetap file kunci.
  if (process.env.NODE_ENV === 'production') {
    createKeylessApp(await runtimeProjectId());
    return;
  }
  createAdminApp();
}

export async function prepareAdmin(): Promise<void> {
  if (getApps().length) return;
  preparing ??= initAdmin().finally(() => { preparing = null; });
  await preparing;
}

// Inisialisasi malas: kredensial baru dibaca saat pertama kali dipakai,
// jadi `next build` tetap jalan walau kredensial belum diatur.
export function adminAuth(): Auth {
  return getAuth(createAdminApp());
}

export function adminDb(): Firestore {
  return getFirestore(createAdminApp());
}
