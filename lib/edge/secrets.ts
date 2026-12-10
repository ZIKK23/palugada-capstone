import 'server-only';

type Secret = 'FIREBASE_API_KEY' | 'FIREBASE_GOOGLE_CLIENT_ID' | 'FIREBASE_GOOGLE_CLIENT_SECRET' | 'FIREBASE_SERVICE_ACCOUNT_JSON' | 'CRON_SECRET';
const cache = new Map<Secret, {value: string; until: number}>();

export async function managedSecret(name: Secret) {
  if (process.env.VERCEL === '1') {
    return name === 'FIREBASE_SERVICE_ACCOUNT_JSON' ? undefined : process.env[name] || undefined;
  }
  const token = process.env.DOPPLER_TOKEN;
  if (!token) {
    if (process.env.NODE_ENV === 'development') return process.env[name] || undefined;
    return undefined;
  }
  const cached = cache.get(name);
  if (cached && cached.until > Date.now()) return cached.value;
  const url = new URL('https://api.doppler.com/v3/configs/config/secrets/download');
  url.searchParams.set('format','json');
  url.searchParams.set('secrets',name);
  const response = await fetch(url, {headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error('Pengelola rahasia tidak dapat diakses.');
  const values = await response.json() as Record<string,unknown>;
  const value = values[name];
  if (typeof value !== 'string' || !value) return undefined;
  cache.set(name,{value,until:Date.now()+60_000});
  return value;
}
