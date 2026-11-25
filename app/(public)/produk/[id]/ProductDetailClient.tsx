'use client';
import BuyerDetail from '@/components/marketplace/BuyerDetail';
import type { BuyerItem } from '@/components/marketplace/BuyerCatalog';
import type { Business, ProdukItem } from '@/lib/firestore/types';

export default function ProductDetailClient({ product, business, related }: { product: ProdukItem; business: Business | null; related: BuyerItem[] }) {
  return <BuyerDetail product={product} business={business} related={related}/>;
}
