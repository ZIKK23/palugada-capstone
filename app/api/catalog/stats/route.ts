import '@/lib/firestore/catalog-version';
import { getBusinesses, getCategories } from '@/lib/firestore/data-loader';

export const dynamic = 'force-dynamic';

// Angka untuk halaman login, supaya browser tidak membaca seluruh katalog.
export async function GET() {
  const [businesses, categories] = await Promise.all([getBusinesses(), getCategories()]);
  return Response.json({
    umkm: businesses.length,
    kategori: categories.filter((item) => (item.category_type || '').toUpperCase() === 'PRODUCT').length,
  });
}
