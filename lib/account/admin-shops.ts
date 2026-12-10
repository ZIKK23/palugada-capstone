'use client';

import type { DecisionDashboard, DecisionFilters } from '@/lib/marketplace/admin-decision';
import { accountFetch } from '@/lib/account/client';
import type { AdminOperations, ReadinessGap, TrendDay } from '@/lib/marketplace/admin-metrics';
// Hanya tipe: dihapus saat kompilasi, kode server tidak ikut ke browser.
import type { ShopDetail } from '@/lib/server/admin-monitoring';

export type { ShopDetail };

// Klien superadmin untuk angka transaksi dan toko. Semua lewat server.

export type MetricRange = 7 | 30 | 90;

export interface PlatformMetrics {
  days: MetricRange;
  start: number;
  end: number;
  orders: number;
  gmv: number;
  cancelled: number;
  activeSellers: number;
  completed: number;
  paidOrders: number;
  pendingProof: number;
  pendingRefund: number;
  trend: TrendDay[];
}

async function call<T>(url: string): Promise<T> {
  const res = await accountFetch(url, { cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Gagal (${res.status})`);
  return json as T;
}

export const getPlatformMetrics = (days: MetricRange) => call<PlatformMetrics>(`/api/admin/monitoring?days=${days}`);

export const getAdminOperations = () => call<AdminOperations>('/api/admin/monitoring?view=operations');

export function getDecisionDashboard(filters: DecisionFilters) {
  const params = new URLSearchParams({ view: 'decision', ...filters });
  return call<DecisionDashboard>('/api/admin/monitoring?' + params.toString());
}

export interface ShopAggregate {
  orders30: number;
  gmv30: number;
  activeProducts: number;
  activeServices: number;
  readiness: { ready: boolean; missing: ReadinessGap[] };
}

export interface ShopAggregates {
  start: number;
  end: number;
  shops: Record<string, ShopAggregate>;
}

export const getAdminShops = () => call<ShopAggregates>('/api/admin/umkm');


export const getShopDetail = (id: string) =>
  call<ShopDetail>(`/api/admin/umkm/${encodeURIComponent(id)}`);

export type CatalogKind = 'produk' | 'jasa';

async function post(url: string, body: Record<string, unknown>) {
  const res = await accountFetch(url, {
    method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Gagal (${res.status})`);
}

/** Nonaktifkan produk/jasa. Toko berpemilik: item dikunci sampai superadmin membuka kunci. */
export const deactivateShopItem = (shopId: string, kind: CatalogKind, itemId: string, reason: string) =>
  post(`/api/admin/umkm/${encodeURIComponent(shopId)}/deactivate`, { kind, itemId, reason });

/** Buka kunci saja; item tetap nonaktif sampai seller mengaktifkannya. */
export const unlockShopItem = (shopId: string, kind: CatalogKind, itemId: string) =>
  post(`/api/admin/umkm/${encodeURIComponent(shopId)}/unlock`, { kind, itemId });
