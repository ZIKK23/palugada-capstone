'use client';
import { auth } from '@/lib/firebase';

export async function marketplaceRequest<T>(resource: string, method = 'GET', body?: object): Promise<T> {
  return authenticatedRequest(`/api/marketplace/${resource}`,method,body);
}

export async function adminMarketplaceRequest<T>(resource: string, method = 'GET', body?: object): Promise<T> {
  return authenticatedRequest(`/api/admin/marketplace/${resource}`,method,body);
}

async function authenticatedRequest<T>(url: string, method: string, body?: object): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Silakan masuk kembali.');
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Permintaan tidak dapat diproses.');
  return result as T;
}
