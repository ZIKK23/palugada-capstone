import 'server-only';

import { getVercelOidcToken } from '@vercel/oidc';
import { ExternalAccountClient, GoogleAuth } from 'google-auth-library';
import { Firestore } from '@google-cloud/firestore';
import type { Credential } from 'firebase-admin/app';

export function createVercelCredentials() {
  const projectId = process.env.GCP_PROJECT_ID;
  const expected = process.env.VERCEL_ENV === 'production' ? 'ecommerce-banjarsari' : 'palugada-nonprod';
  if (projectId !== expected || projectId !== process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
    throw new Error('[firebase-admin] Project Firebase tidak sesuai dengan lingkungan Vercel.');
  }

  const number = process.env.GCP_PROJECT_NUMBER ?? '';
  const pool = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID ?? '';
  const provider = process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID ?? '';
  const email = process.env.GCP_SERVICE_ACCOUNT_EMAIL ?? '';
  const id = /^[a-z0-9-]{4,32}$/;
  if (!/^\d+$/.test(number) || !id.test(pool) || !id.test(provider)
    || !email.endsWith('@' + projectId + '.iam.gserviceaccount.com') || !/^[a-z0-9@.-]+$/.test(email)) {
    throw new Error('[firebase-admin] Konfigurasi WIF Vercel belum lengkap.');
  }
  const scopes = ['https://www.googleapis.com/auth/cloud-platform'];
  const external = ExternalAccountClient.fromJSON({
    type: 'external_account',
    audience: '//iam.googleapis.com/projects/' + number + '/locations/global/workloadIdentityPools/' + pool + '/providers/' + provider,
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    token_url: 'https://sts.googleapis.com/v1/token',
    service_account_impersonation_url: 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/' + email + ':generateAccessToken',
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
    scopes,
  });
  if (!external) throw new Error('[firebase-admin] Klien WIF Vercel tidak dapat dibuat.');

  const credential: Credential = {
    async getAccessToken() {
      const { token } = await external.getAccessToken();
      const remaining = Math.floor(((external.credentials.expiry_date ?? 0) - Date.now()) / 1000);
      if (!token || remaining < 1) throw new Error('[firebase-admin] Token akses WIF tidak tersedia.');
      return { access_token: token, expires_in: remaining };
    },
  };
  // Firebase Admin menerima Credential kustom untuk Auth, tetapi Firestore-nya
  // hanya menerima sertifikat atau ADC. Klien Cloud memakai GoogleAuth yang sama.
  const firestore = new Firestore({ projectId, auth: new GoogleAuth({ authClient: external, projectId, scopes }) });
  return { projectId, credential, firestore };
}