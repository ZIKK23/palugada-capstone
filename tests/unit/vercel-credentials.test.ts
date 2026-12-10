import { afterEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  fromJSON: vi.fn(), oidc: vi.fn(), firestore: vi.fn(), googleAuth: vi.fn(),
}));
vi.mock('@vercel/oidc', () => ({ getVercelOidcToken: state.oidc }));
vi.mock('@google-cloud/firestore', () => ({ Firestore: class {
  constructor(settings: unknown) { state.firestore(settings); }
} }));
vi.mock('google-auth-library', () => ({
  ExternalAccountClient: { fromJSON: state.fromJSON },
  GoogleAuth: class { constructor(options: unknown) { state.googleAuth(options); } },
}));

const { createVercelCredentials } = await import('@/lib/server/vercel-credentials');
const expectProject = (project: string, env: string) => {
  vi.stubEnv('VERCEL_ENV',env);
  vi.stubEnv('GCP_PROJECT_ID',project);
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID',project);
  vi.stubEnv('GCP_PROJECT_NUMBER','12345');
  vi.stubEnv('GCP_WORKLOAD_IDENTITY_POOL_ID','test-pool');
  vi.stubEnv('GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID','test-provider');
  vi.stubEnv('GCP_SERVICE_ACCOUNT_EMAIL','vercel@' + project + '.iam.gserviceaccount.com');
};
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it('mengambil OIDC saat akses dan memakai federasi yang sama untuk Auth dan Firestore', async () => {
  expectProject('palugada-nonprod','preview');
  state.oidc.mockResolvedValueOnce('oidc-pertama').mockResolvedValueOnce('oidc-kedua');
  const external = { credentials: { expiry_date: Date.now() + 3600_000 }, getAccessToken: async () => {
    const config = state.fromJSON.mock.calls[0][0];
    return { token: 'sts-' + await config.subject_token_supplier.getSubjectToken() };
  } };
  state.fromJSON.mockReturnValue(external);
  const { credential } = createVercelCredentials();
  expect(state.oidc).not.toHaveBeenCalled();
  expect(state.googleAuth).toHaveBeenCalledWith(expect.objectContaining({ authClient: external, projectId: 'palugada-nonprod' }));
  expect(await credential.getAccessToken()).toMatchObject({ access_token: 'sts-oidc-pertama' });
  expect(await credential.getAccessToken()).toMatchObject({ access_token: 'sts-oidc-kedua' });
});

it('menolak Preview yang ditautkan ke project produksi', () => {
  expectProject('ecommerce-banjarsari','preview');
  expect(() => createVercelCredentials()).toThrow(/Project Firebase/);
  expect(state.fromJSON).not.toHaveBeenCalled();
});

it('menolak project server dan browser yang berbeda', () => {
  expectProject('palugada-nonprod','preview');
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID','ecommerce-banjarsari');
  expect(() => createVercelCredentials()).toThrow(/Project Firebase/);
});