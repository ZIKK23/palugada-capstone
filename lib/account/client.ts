'use client';

import type { UserRole } from '@/lib/firestore/types';

export interface AccountUser {
  uid: string;
  email: string | null;
  emailVerified?: boolean;
  role: UserRole;
  displayName: string | null;
  photoURL: string | null;
}

export const ACCOUNT_EVENT = 'palugada:account';

export function notifyAccount() {
  window.dispatchEvent(new Event(ACCOUNT_EVENT));
}

async function session(body?: object) {
  const response = await fetch('/api/account/session',{
    cache:'no-store',
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {}),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error('Permintaan akun belum dapat diproses.'),{code:result.code});
  return (result.user ?? null) as AccountUser | null;
}

export const accountSession = () => session();
export const passwordReset = () => session({action:'reset'});
export const sendEmailVerification = () => session({action:'verify'});

export async function emailAccount(action: 'login'|'register',email: string,password: string) {
  const user = await session({action,email,password});
  notifyAccount();
  return user;
}

export async function signOutAccount() {
  await session({action:'logout'});
  notifyAccount();
}

export async function accountFetch(url: string,init?: RequestInit) {
  const response = await fetch(url,init);
  if (response.status!==401) return response;
  try { await session({action:'refresh'}); }
  catch { return response; }
  return fetch(url,init);
}
