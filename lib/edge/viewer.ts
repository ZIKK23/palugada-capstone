import 'server-only';
import { exchangeFirestore, FirestoreError, type WireValue } from '@/lib/firestore/wire';
import type { UserRole } from '@/lib/firestore/types';
import { AccountError, identity, tokenClaims, type FirebaseSession } from './session';

interface FirebaseUser {
  localId: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  photoUrl?: string;
}

export async function lookupUser(token: string): Promise<FirebaseUser> {
  const result = await identity('lookup',{idToken:token});
  if (!result.users?.[0]?.localId) throw new AccountError('auth/user-token-expired',401);
  tokenClaims(token);
  return result.users[0];
}

const profile = (uid: string,token: string) => exchangeFirestore(
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',{operation:'get',collection:'users',id:uid},token,
);
const asString = (value?: WireValue) => value && 'stringValue' in value ? value.stringValue : null;

export async function viewer(user: FirebaseUser, token: string) {
  const result = await profile(user.localId,token);
  const fields = result.document?.fields;
  const value = asString(fields?.role);
  const role: UserRole = value === 'superadmin' || value === 'seller' ? value : 'pelanggan';
  const userView = {
    uid:user.localId,
    email:user.email ?? null,
    emailVerified:user.emailVerified === true,
    role,
    displayName:asString(fields?.displayName) ?? user.displayName ?? null,
    photoURL:asString(fields?.photoURL) ?? user.photoUrl ?? null,
  };
  return { user:userView, businessId:asString(fields?.business_id) };
}

export async function ensureProfile(session: FirebaseSession) {
  const user = await lookupUser(session.idToken);
  if (!user.email) return;
  const result = await profile(user.localId,session.idToken);
  if (result.document) return;
  try {
    await exchangeFirestore(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',{
      operation:'write',collection:'users',id:user.localId,mode:'create',
      fields:{email:{stringValue:user.email},role:{stringValue:'pelanggan'},
        ...(user.displayName ? {displayName:{stringValue:user.displayName}} : {}),
        ...(user.photoUrl ? {photoURL:{stringValue:user.photoUrl}} : {}),
      },
      transforms:[
        {fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'},
        {fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'},
      ],
    },session.idToken);
  } catch (error) {
    if (!(error instanceof FirestoreError) || ![403,409].includes(error.status)
      || !(await profile(user.localId,session.idToken)).document) throw error;
  }
}
