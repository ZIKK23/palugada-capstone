'use client';
import BuyerDetail from '@/components/marketplace/BuyerDetail';
import type { BuyerItem } from '@/components/marketplace/BuyerCatalog';
import type { Business, ServiceItem } from '@/lib/firestore/types';

export default function ServiceDetailClient({ service, business, related }: { service: ServiceItem; business: Business | null; related: BuyerItem[] }) {
  return <BuyerDetail service={service} business={business} related={related}/>;
}
