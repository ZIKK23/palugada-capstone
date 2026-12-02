import { describe, expect, it } from 'vitest';
import { popularItems } from '@/lib/marketplace/popular-items';
import type { Business, ProdukItem, ServiceItem } from '@/lib/firestore/types';

const shop = (id: string, extra: Partial<Business> = {}) =>
  ({ business_id: id, business_name: `Toko ${id}`, is_active: true, deletedAt: null, ...extra }) as Business;
const product = (id: string, business_id: string, clickCount: number, extra: Partial<ProdukItem> = {}) =>
  ({ product_id: id, product_name: id, business_id, clickCount, thumbnail_url: null, is_active: true, deletedAt: null, ...extra }) as ProdukItem;
const service = (id: string, business_id: string, clickCount: number) =>
  ({ service_id: id, service_name: id, business_id, clickCount, thumbnail_url: null, is_active: true, deletedAt: null }) as ServiceItem;

describe('popularItems', () => {
  it('ranks active items of active shops, at most N per type, most clicked first', () => {
    const items = popularItems(
      [
        product('p1', 'a', 5), product('p2', 'a', 9), product('p3', 'a', 1),
        product('nonaktif', 'a', 99, { is_active: false }),
        product('toko-mati', 'off', 50),
        product('tanpa-toko', 'hilang', 40),
      ],
      [service('s1', 'a', 7), service('s2', 'off', 80)],
      [shop('a'), shop('off', { is_active: false })],
      2,
    );
    expect(items.map(item => item.name)).toEqual(['p2', 's1', 'p1']);
    expect(items[0]).toEqual({ name: 'p2', businessName: 'Toko a', count: 9, thumb: null, type: 'produk' });
  });
});
