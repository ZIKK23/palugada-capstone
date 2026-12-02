import BuyerCatalog from '@/components/marketplace/BuyerCatalog';
import { loadBuyerCatalog } from '@/lib/marketplace/buyer-catalog';

export const dynamic = 'force-dynamic';
interface PageProps {
  searchParams: Promise<{ type?: string; category?: string; q?: string; search?: string; keyword?: string; food?: string }>;
}

export default async function CatalogPage({ searchParams }: PageProps) {
  const [params, { items, categories }] = await Promise.all([searchParams,loadBuyerCatalog()]);
  const kind = params.type === 'product' || params.type === 'service' ? params.type : undefined;
  return <BuyerCatalog key={JSON.stringify(params)} items={items} categories={categories} kind={kind} food={params.food === '1'}
    initialQuery={params.search || params.q || params.keyword || ''} initialCategory={params.category || ''}/>;
}
