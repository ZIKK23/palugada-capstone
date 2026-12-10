import type { NextConfig } from "next";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

// ============================================================
// PILIH DATABASE FIREBASE DI SINI
//   'nonprod' → .env.nonprod (palugada-nonprod, aman untuk tes)
//   'prod'    → .env.prod    (ecommerce-banjarsari, DATA ASLI)
// Setelah diganti, restart `npm run dev`.
// ============================================================
const FIREBASE_ENV = 'nonprod' as 'nonprod' | 'prod'; //prod

const ENV_KEYS = [
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_SITE_URL',
] as const;

// File dipakai bila ada (laptop). Di hosting, file tidak ada sehingga
// nilai diambil dari environment variables yang diatur di dashboard hosting.
const envFile = `.env.${FIREBASE_ENV}`;
const fileVars = process.env.VERCEL !== '1' && existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
const privateName = /(?:^|_)(?:KEY|APIKEY|SECRET|TOKEN|PASSWORD|PASSPHRASE|CREDENTIALS?|SERVICE_ACCOUNT|DATABASE_(?:URL|URI)|CONNECTION_STRING)(?:_|$)/i;
const invalidPublicNames = Object.entries({ ...fileVars, ...process.env })
  .filter(([name, value]) => value && /^(NEXT_PUBLIC_|VITE_)/.test(name) && privateName.test(name))
  .map(([name]) => name);
if (invalidPublicNames.length) {
  throw new Error(`Pindahkan variabel ini ke konfigurasi server: ${invalidPublicNames.join(', ')}`);
}

const firebaseEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, fileVars[key] ?? process.env[key] ?? '']),
);
if (process.env.VERCEL === '1') {
  const expected = process.env.VERCEL_ENV === 'production' ? 'ecommerce-banjarsari' : 'palugada-nonprod';
  if (firebaseEnv.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== expected || process.env.GCP_PROJECT_ID !== expected) {
    throw new Error('[firebase] Project Vercel tidak sesuai dengan lingkungan deployment.');
  }
}
const localDemo = process.env.NODE_ENV === 'development' && process.env.PALUGADA_LOCAL_EMULATOR === '1';
if (localDemo) {
  firebaseEnv.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'demo-palugada';
}

console.log(
  `\n[firebase] Lingkungan: ${FIREBASE_ENV.toUpperCase()} → project "${firebaseEnv.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '(kosong)'}"` +
    (localDemo ? ' (Firebase Emulator)' : existsSync(envFile) ? ` (dari ${envFile})` : ' (dari environment hosting)'),
);
if (FIREBASE_ENV === 'prod' && process.env.NODE_ENV !== 'production') {
  console.warn('[firebase] PERINGATAN: dev server memakai DATABASE PROD. Semua perubahan mengenai data asli.\n');
}

const nextConfig: NextConfig = {
  ...(localDemo ? {distDir:'.next-demo'} : {}),
  // The development compiler cache can persist runtime environment values.
  experimental: {
    turbopackFileSystemCacheForDev: false,
    turbopackFileSystemCacheForBuild: false,
  },
  // Environment dan service account lokal hanya dibaca saat runtime.
  outputFileTracingExcludes: {
    '/*': ['.env*', '.credentials/**', 'Laporan/**', '**/*service-account*.json', '**/*-firebase-adminsdk-*.json'],
  },
  // FIREBASE_ENV ikut diteruskan supaya lib/server/admin.ts membaca file env yang sama.
  env: { ...firebaseEnv, FIREBASE_ENV },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
      },
    ],
  },
};

export default nextConfig;
