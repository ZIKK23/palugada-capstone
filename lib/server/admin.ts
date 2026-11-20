import 'server-only';

import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

// ============================================================
// Firebase Admin SDK (khusus server: Route Handler, Server Action, skrip).
//
// Kredensial dibaca dari file env yang SAMA dengan yang dipilih FIREBASE_ENV
// di next.config.ts (.env.nonprod / .env.prod), lalu dari environment hosting:
//   FIREBASE_SERVICE_ACCOUNT_PATH  path ke file JSON service account
//   FIREBASE_SERVICE_ACCOUNT_JSON  isi JSON service account (untuk hosting)
//
// Pengaman: project service account harus sama dengan
// NEXT_PUBLIC_FIREBASE_PROJECT_ID, supaya server tidak diam-diam menulis ke
// project lain (misalnya prod) saat browser memakai nonprod.
// ============================================================

function readServerEnv(key: string): string | undefined {
  const envFile = `.env.${process.env.FIREBASE_ENV ?? 'nonprod'}`;
  if (existsSync(/* turbopackIgnore: true */ envFile)) {
    const value = parseEnv(readFileSync(/* turbopackIgnore: true */ envFile, 'utf8'))[key];
    if (value) return value;
  }
  return process.env[key] || undefined;
}

function loadServiceAccount(): ServiceAccount & { project_id?: string } {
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

function createAdminApp(): App {
  if (getApps().length > 0) return getApp();

  const account = loadServiceAccount();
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

// Inisialisasi malas: kredensial baru dibaca saat pertama kali dipakai,
// jadi `next build` tetap jalan walau kredensial belum diatur.
export function adminAuth(): Auth {
  return getAuth(createAdminApp());
}

export function adminDb(): Firestore {
  return getFirestore(createAdminApp());
}
