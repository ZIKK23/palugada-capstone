import { NextRequest, NextResponse } from 'next/server';
import { accessToken, sameOrigin, setSession } from '@/lib/edge/session';
import { changesCatalog } from '@/lib/firestore/catalog-cache';
import { refreshCatalog } from '@/lib/firestore/catalog-version';
import { exchangeFirestore, FirestoreError, type FirestoreRequest } from '@/lib/firestore/wire';

export const runtime = 'edge';
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({error:'Akses ditolak.'},{status:403});
  try {
    const body = await request.text();
    if (body.length>1_050_000) return NextResponse.json({error:'Formulir terlalu besar.'},{status:413});
    const input = JSON.parse(body) as FirestoreRequest | null;
    if (!input || typeof input!=='object' || Array.isArray(input)) throw new FirestoreError(400);
    let session = await accessToken(request);
    const send = () => exchangeFirestore(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',input,session.token);
    let result;
    try { result = await send(); }
    catch (error) {
      if (!(error instanceof FirestoreError) || error.status!==401 || !session.token) throw error;
      session = await accessToken(request,true);
      result = await send();
    }
    if (changesCatalog(input)) refreshCatalog();
    const response = NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
    return session.renewed ? setSession(response,session.renewed) : response;
  } catch (error) {
    const status = error instanceof FirestoreError ? error.status : error instanceof SyntaxError ? 400 : 503;
    return NextResponse.json({error:status===403?'Akses data ditolak.':'Data belum dapat dimuat.'},{status,headers:{'Cache-Control':'private, no-store'}});
  }
}
