import { NextRequest, NextResponse } from 'next/server';
import { identity, setSession } from '@/lib/edge/session';
import { managedSecret } from '@/lib/edge/secrets';
import { ensureProfile, lookupUser, viewer } from '@/lib/edge/viewer';

export const runtime = 'edge';
const cookieName = 'palugada-google-state';
const path = '/api/account/google';
const cookieOptions = {httpOnly:true,secure:process.env.NODE_ENV!=='development',sameSite:'lax' as const,path};
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');

export async function GET(request: NextRequest) {
  const origin = process.env.APP_ORIGIN || request.nextUrl.origin;
  const params = request.nextUrl.searchParams;
  const returnTo = params.get('mode')==='register' ? '/register' : '/login';
  const redirect = (destination: string) => {
    const response = NextResponse.redirect(new URL(destination,origin));
    response.headers.set('Cache-Control','private, no-store');
    response.cookies.set(cookieName,'',{...cookieOptions,maxAge:0});
    return response;
  };
  try {
    const [clientId,clientSecret] = await Promise.all([
      managedSecret('FIREBASE_GOOGLE_CLIENT_ID'),managedSecret('FIREBASE_GOOGLE_CLIENT_SECRET'),
    ]);
    if (!clientId || !clientSecret) return redirect(returnTo+'?google=unavailable');
    const redirectUri = new URL(path,origin).toString();
    const code = params.get('code');
    if (code || params.has('error') || params.has('state')) {
      const [state,verifier] = (request.cookies.get(cookieName)?.value ?? '').split('.');
      if (!code || !state || !verifier || params.get('state')!==state) return redirect('/login?google=failed');
      const response = await fetch('https://oauth2.googleapis.com/token',{
        method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12_000),
        body:new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,
          grant_type:'authorization_code',code_verifier:verifier}),
      });
      if (!response.ok) return redirect('/login?google=failed');
      const {id_token:idToken} = await response.json();
      if (typeof idToken!=='string') return redirect('/login?google=failed');
      const session = await identity('signInWithIdp',{
        postBody:new URLSearchParams({id_token:idToken,providerId:'google.com'}).toString(),
        requestUri:origin,returnSecureToken:true,returnIdpCredential:false,
      });
      await ensureProfile(session);
      const { user } = await viewer(await lookupUser(session.idToken),session.idToken);
      return setSession(redirect(user.role==='superadmin'?'/admin':'/'),session);
    }
    const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
    const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authorization.search = new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,scope:'openid email profile',
      response_type:'code',prompt:'select_account',state,code_challenge:base64url(new Uint8Array(challenge)),code_challenge_method:'S256'}).toString();
    const response = NextResponse.redirect(authorization);
    response.headers.set('Cache-Control','private, no-store');
    response.cookies.set(cookieName,state+'.'+verifier,{...cookieOptions,maxAge:600});
    return response;
  } catch { return redirect(returnTo+'?google=failed'); }
}
