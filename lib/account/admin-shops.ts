'use client';

import { accountFetch } from '@/lib/account/client';
import type { ReadinessGap, TrendDay } from '@/lib/marketplace/admin-metrics';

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
  trend: TrendDay[];
}

async function call<T>(url: string): Promise<T> {
  const res = await accountFetch(url, { cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Gagal (${res.status})`);
  return json as T;
}

export const getPlatformMetrics = (days: MetricRange) => call<PlatformMetrics>(`/api/admin/monitoring?days=${days}`);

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
