import '@/lib/firestore/catalog-version';
import { getBusinesses, getProducts, getServices } from '@/lib/firestore/data-loader';
import { popularItems } from '@/lib/marketplace/popular-items';

export const dynamic = 'force-dynamic';

// "Produk / Jasa Paling Populer" di dasbor admin. Memakai cache katalog server (data publik),
// jadi browser tidak membaca seluruh produk, jasa, dan toko setiap kali dasbor dibuka.
// Angka klik bisa tertinggal sampai batas cache katalog (15 menit).
export async function GET() {
  const [products, services, businesses] = await Promise.all([getProducts(), getServices(), getBusinesses()]);
  return Response.json({ items: popularItems(products, services, businesses) });
}
