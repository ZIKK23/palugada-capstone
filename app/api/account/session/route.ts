import { NextRequest, NextResponse } from 'next/server';
import { accessToken, AccountError, clearSession, identity, sameOrigin, setSession, tokenClaims } from '@/lib/edge/session';
import { ensureProfile, lookupUser, viewer } from '@/lib/edge/viewer';

export const runtime = 'edge';
const json = (data: object,status = 200) => NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

function failure(error: unknown) {
  if (error instanceof AccountError) return json({code:error.code},error.status);
  return json({code:'auth/backend-unavailable'},503);
}

export async function GET(request: NextRequest) {
  if (!sameOrigin(request)) return json({code:'auth/forbidden'},403);
  try {
    let session = await accessToken(request);
    if (!session.token) return clearSession(json({user:null}));
    let account;
    try {
      account = await lookupUser(session.token);
    } catch (error) {
      if (!(error instanceof AccountError) || error.code!=='auth/user-token-expired') throw error;
      session = await accessToken(request,true);
      if (!session.token) return clearSession(json({user:null}));
      account = await lookupUser(session.token);
    }
    const { user,businessId } = await viewer(account,session.token);
    const claims = tokenClaims(session.token);
    const changed = (claims.role ?? 'pelanggan') !== user.role
      || (user.role==='seller' && (claims.business_id ?? null)!==businessId);
    if (changed && !session.renewed) {
      const renewed = await accessToken(request,true);
      if (renewed.renewed) session = renewed;
    }
    const response = json({user});
    return session.renewed ? setSession(response,session.renewed) : response;
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({code:'auth/forbidden'},403);
  try {
    const body = await request.text();
    if (body.length > 4096) return json({code:'auth/invalid-input'},413);
    let input;
    try { input = JSON.parse(body); }
    catch { return json({code:'auth/invalid-input'},400); }
    const { action,email,password } = input ?? {};
    if (action==='logout') return clearSession(json({ok:true}));
    if (action==='refresh') {
      const { renewed } = await accessToken(request,true);
      return renewed ? setSession(json({ok:true}),renewed) : clearSession(json({code:'auth/user-token-expired'},401));
    }
    if (action==='verify') {
      const { token,renewed } = await accessToken(request);
      if (!token) return json({code:'auth/user-token-expired'},401);
      await identity('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:token});
      return renewed ? setSession(json({ok:true}),renewed) : json({ok:true});
    }
    if (action==='reset') {
      const { token,renewed } = await accessToken(request);
      if (!token) return json({code:'auth/user-token-expired'},401);
      const user = await lookupUser(token);
      if (!user.email) return json({code:'auth/invalid-email'},400);
      await identity('sendOobCode',{requestType:'PASSWORD_RESET',email:user.email});
      return renewed ? setSession(json({ok:true}),renewed) : json({ok:true});
    }
    if (action!=='login' && action!=='register') return json({code:'auth/invalid-input'},400);
    if (typeof email!=='string' || email.length>254 || !/^\S+@\S+\.\S+$/.test(email)) return json({code:'auth/invalid-email'},400);
    if (typeof password!=='string' || !password || password.length>4096) return json({code:'auth/invalid-credential'},400);
    const session = await identity(action==='login'?'signInWithPassword':'signUp',{email,password,returnSecureToken:true});
    if (action==='register') await ensureProfile(session);
    const account = await lookupUser(session.idToken);
    const { user } = await viewer(account,session.idToken);
    return setSession(json({user}),session);
  } catch (error) { return failure(error); }
}
