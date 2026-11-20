'use client';
import { accountFetch } from '@/lib/account/client';

export async function marketplaceRequest<T>(resource: string, method = 'GET', body?: object): Promise<T> {
  return authenticatedRequest(`/api/marketplace/${resource}`,method,body);
}

export async function adminMarketplaceRequest<T>(resource: string, method = 'GET', body?: object): Promise<T> {
  return authenticatedRequest(`/api/admin/marketplace/${resource}`,method,body);
}

async function authenticatedRequest<T>(url: string, method: string, body?: object): Promise<T> {
  const response = await accountFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(result.error || 'Permintaan tidak dapat diproses.'),{status:response.status});
  }
  return result as T;
}
