'use client';

import { accountFetch } from '@/lib/account/client';

// Fase 8a: klien untuk undangan pemilik toko. Semua lewat server.

export type InviteStatus = 'menunggu' | 'diterima' | 'ditolak' | 'dibatalkan' | 'kedaluwarsa';

export interface OwnerInvite {
  business_id: string;
  business_name: string;
  uid: string;
  email: string;
  status: InviteStatus;
  expires_at: string | null;
  created_at: string | null;
}

export interface OwnerPreview {
  uid: string;
  email: string;
  display_name: string | null;
  created_at: string | null;
  providers: string[];
  role: string | null;
  eligible: boolean;
  problems: string[];
}

async function call<T>(url: string, body?: object): Promise<T> {
  const res = await accountFetch(url, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }
    : { cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Gagal (${res.status})`);
  return json as T;
}

const ADMIN = '/api/admin/owner-invites';
const MINE = '/api/account/owner-invites';

export const getOwnerOverview = () =>
  call<{ invites: OwnerInvite[]; owners: Record<string, string | null> }>(ADMIN);
export const previewOwner = async (email: string) =>
  (await call<{ account: OwnerPreview }>(ADMIN, { action: 'preview', email })).account;
export const createOwnerInvite = (businessId: string, email: string, confirmName: string, uid: string) =>
  call<{ invite: { expires_at: string } }>(ADMIN, { action: 'create', business_id: businessId, email, confirm_name: confirmName, uid });
export const cancelOwnerInvite = (businessId: string) => call(ADMIN, { action: 'cancel', business_id: businessId });

export const getMyOwnerInvites = () => call<{ invites: OwnerInvite[]; claims_synced: boolean }>(MINE);
export const respondOwnerInvite = (businessId: string, action: 'accept' | 'reject') =>
  call<{ outcome: 'accepted' | 'rejected' }>(MINE, { business_id: businessId, action });
