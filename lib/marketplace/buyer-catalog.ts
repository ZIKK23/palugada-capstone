import { getBusinesses, getCategories, getProducts, getServices } from '@/lib/firestore/data-loader';
import { getServicePriceDisplay } from '@/lib/firestore/types';
import type { BuyerItem } from '@/components/marketplace/BuyerCatalog';
import { money } from './contracts';

export async function loadBuyerCatalog() {
  const [products,services,businesses,categories] = await Promise.all([getProducts(),getServices(),getBusinesses(),getCategories()]);
  const shops = new Map(businesses.map(business=>[business.business_id,business]));
  const categoryNames = new Map(categories.map(category=>[category.category_id,category.category_name]));
  const common = (businessId: string, categoryId: string) => ({
    businessId, categoryId,
    businessName: shops.get(businessId)?.business_name ?? 'UMKM Banjarsari',
    area: shops.get(businessId)?.area_name ?? '',
    category: categoryNames.get(categoryId) ?? '',
  });
  const items: BuyerItem[] = [
    ...products.map((product): BuyerItem=>({
      ...common(product.business_id,product.category_id),id:product.product_id,kind:'product',
      name:product.product_name,description:product.product_description ?? '',priceLabel:product.product_price_available === false ? 'Tanyakan harga' : money(product.product_price),
      numericPrice:product.product_price_available === false ? null : product.product_price,image:product.thumbnail_url,likes:product.like_count ?? 0,stock:product.stock_available,
    })),
    ...services.map((service): BuyerItem=>({
      ...common(service.business_id,service.category_id),id:service.service_id,kind:'service',
      name:service.service_name,description:service.service_description ?? '',priceLabel:getServicePriceDisplay(service),
      numericPrice:service.minimum_price,image:service.thumbnail_url,likes:service.like_count ?? 0,
    })),
  ];
  return { items, businesses };
}
