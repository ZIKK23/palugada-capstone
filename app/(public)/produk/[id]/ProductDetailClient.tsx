'use client';
import BuyerDetail from '@/components/marketplace/BuyerDetail';
import type { Business, ProdukItem } from '@/lib/firestore/types';

export default function ProductDetailClient({ product, business }: { product: ProdukItem; business: Business | null }) {
  return <BuyerDetail product={product} business={business}/>;
}
