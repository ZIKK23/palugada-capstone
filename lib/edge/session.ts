import 'server-only';
import type { NextRequest, NextResponse } from 'next/server';
import { emulatorHost } from '@/lib/firebase-emulator';
import { managedSecret } from './secrets';

export const ACCESS_COOKIE = 'palugada-access';
const REFRESH_COOKIE = 'palugada-refresh';
const baseCookie = {httpOnly:true,sameSite:'lax' as const,secure:process.env.NODE_ENV!=='development',path:'/'};

export class AccountError extends Error {
  constructor(public code: string,public status = 400) { super(code); }
}

export interface FirebaseSession {
  idToken: string;
  refreshToken: string;
  expiresIn: string;
  localId?: string;
  email?: string;
  displayName?: string;
  photoUrl?: string;
}

const errorMap: Record<string,string> = {
  INVALID_LOGIN_CREDENTIALS:'auth/invalid-credential', EMAIL_NOT_FOUND:'auth/invalid-credential',
  INVALID_PASSWORD:'auth/invalid-credential', INVALID_EMAIL:'auth/invalid-email', EMAIL_EXISTS:'auth/email-already-in-use',
  WEAK_PASSWORD:'auth/weak-password', TOO_MANY_ATTEMPTS_TRY_LATER:'auth/too-many-requests',
  USER_DISABLED:'auth/user-disabled', INVALID_ID_TOKEN:'auth/user-token-expired', TOKEN_EXPIRED:'auth/user-token-expired',
};

export async function identity(operation: 'signInWithPassword'|'signUp'|'lookup'|'sendOobCode'|'signInWithIdp',body: object) {
  const local = emulatorHost('FIREBASE_AUTH_EMULATOR_HOST');
  const key = local ? 'emulator' : await managedSecret('FIREBASE_API_KEY');
  if (!key) throw new AccountError('auth/backend-unavailable',503);
  const origin = local ? `http://${local}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
  const url = new URL(`${origin}/v1/accounts:${operation}`);
  url.searchParams.set('key',key);
  const response = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12_000)});
  const data = await response.json();
  if (!response.ok) {
    const code = String(data.error?.message ?? '').split(/[ :]/)[0];
    throw new AccountError(errorMap[code] ?? 'auth/backend-error',response.status===429?429:response.status>=500?503:400);
  }
  return data;
}

async function renew(refreshToken: string): Promise<FirebaseSession | null> {
  const local = emulatorHost('FIREBASE_AUTH_EMULATOR_HOST');
  const key = local ? 'emulator' : await managedSecret('FIREBASE_API_KEY');
  if (!key) throw new AccountError('auth/backend-unavailable',503);
  const origin = local ? `http://${local}/securetoken.googleapis.com` : 'https://securetoken.googleapis.com';
  const url = new URL(`${origin}/v1/token`);
  url.searchParams.set('key',key);
  const response = await fetch(url,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refreshToken}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12_000)});
  if (response.status===400 || response.status===401) return null;
  if (!response.ok) throw new AccountError('auth/backend-unavailable',503);
  const data = await response.json();
  return {idToken:data.id_token,refreshToken:data.refresh_token,expiresIn:data.expires_in,localId:data.user_id};
}

// Used only for tokens returned by Firebase over TLS or verified by accounts:lookup.
export function tokenClaims(token: string) {
  try {
    const payload = token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
    const claims = JSON.parse(atob(payload));
    if (claims.aud === process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) return claims;
  } catch {}
  throw new AccountError('auth/backend-error',503);
}

export async function accessToken(request: NextRequest,force = false) {
  const current = request.cookies.get(ACCESS_COOKIE)?.value;
  if (current && !force) return {token:current,renewed:null};
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  const renewed = refresh ? await renew(refresh) : null;
  return {token:renewed?.idToken,renewed};
}

export function setSession(response: NextResponse,session: FirebaseSession) {
  if (typeof session.idToken !== 'string' || typeof session.refreshToken !== 'string'
    || tokenClaims(session.idToken).sub !== session.localId) throw new AccountError('auth/backend-error',503);
  response.cookies.set(ACCESS_COOKIE,session.idToken,{...baseCookie,maxAge:Math.max(1,Math.min(3500,Number(session.expiresIn) || 3500))});
  response.cookies.set(REFRESH_COOKIE,session.refreshToken,{...baseCookie,path:'/api',maxAge:60*60*24*7});
  return response;
}

export function clearSession(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE,'',{...baseCookie,maxAge:0});
  response.cookies.set(REFRESH_COOKIE,'',{...baseCookie,path:'/api',maxAge:0});
  return response;
}

export function sameOrigin(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = request.headers.get('origin');
  if (!origin) return ['GET','HEAD'].includes(request.method);
  if (process.env.APP_ORIGIN) return origin === new URL(process.env.APP_ORIGIN).origin;
  const url = new URL(request.url);
  const host = request.headers.get('host');
  // Next may normalize the local request URL independently of the incoming Host.
  return origin === url.origin || Boolean(host && origin === url.protocol+'//'+host);
}
