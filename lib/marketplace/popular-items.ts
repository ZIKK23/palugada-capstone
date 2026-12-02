import type { Business, ProdukItem, ServiceItem } from '@/lib/firestore/types';

export interface PopularItem {
  name: string;
  businessName: string;
  count: number;
  thumb: string | null;
  type: 'produk' | 'jasa';
}

/**
 * Produk dan jasa paling sering diklik, maksimal `perType` per jenis, terurut dari klik terbanyak.
 * Hanya item aktif milik toko aktif; dasbor memilih "Semua/Produk/Jasa" dari daftar ini.
 */
export function popularItems(products: ProdukItem[], services: ServiceItem[], businesses: Business[], perType = 6): PopularItem[] {
  const shops = new Map(businesses.filter(b => b.is_active && !b.deletedAt).map(b => [b.business_id, b.business_name]));
  const top = <T,>(items: T[], pick: (item: T) => PopularItem | null) =>
    items.map(pick).filter((item): item is PopularItem => item !== null)
      .sort((a, b) => b.count - a.count).slice(0, perType);
  return [
    ...top(products, p => (!p.is_active || p.deletedAt || !shops.has(p.business_id)) ? null : {
      name: p.product_name, businessName: shops.get(p.business_id)!, count: p.clickCount ?? 0, thumb: p.thumbnail_url, type: 'produk',
    }),
    ...top(services, s => (!s.is_active || s.deletedAt || !shops.has(s.business_id)) ? null : {
      name: s.service_name, businessName: shops.get(s.business_id)!, count: s.clickCount ?? 0, thumb: s.thumbnail_url, type: 'jasa',
    }),
  ].sort((a, b) => b.count - a.count);
}
