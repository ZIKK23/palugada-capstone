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
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
  'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  'NEXT_PUBLIC_FIREBASE_APP_ID',
  'NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID',
  'NEXT_PUBLIC_SITE_URL',
] as const;

// File dipakai bila ada (laptop). Di hosting, file tidak ada sehingga
// nilai diambil dari environment variables yang diatur di dashboard hosting.
const envFile = `.env.${FIREBASE_ENV}`;
const fileVars = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};

const firebaseEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, fileVars[key] ?? process.env[key] ?? '']),
);

console.log(
  `\n[firebase] Lingkungan: ${FIREBASE_ENV.toUpperCase()} → project "${firebaseEnv.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '(kosong)'}"` +
    (existsSync(envFile) ? ` (dari ${envFile})` : ' (dari environment hosting)'),
);
if (FIREBASE_ENV === 'prod' && process.env.NODE_ENV !== 'production') {
  console.warn('[firebase] PERINGATAN: dev server memakai DATABASE PROD. Semua perubahan mengenai data asli.\n');
}

const nextConfig: NextConfig = {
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
