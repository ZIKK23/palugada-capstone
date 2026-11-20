'use client';
import BuyerDetail from '@/components/marketplace/BuyerDetail';
import type { Business, ServiceItem } from '@/lib/firestore/types';

export default function ServiceDetailClient({ service, business }: { service: ServiceItem; business: Business | null }) {
  return <BuyerDetail service={service} business={business}/>;
}
