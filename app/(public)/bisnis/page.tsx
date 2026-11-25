import Link from 'next/link';
import { MapPin, MessageCircle, Store } from 'lucide-react';
import ShopLogo from '@/components/marketplace/ShopLogo';
import styles from '@/components/marketplace/storefront.module.css';
import { getBusinesses, getProducts, getServices } from '@/lib/firestore/data-loader';
import { whatsappLink } from '@/lib/marketplace/storefront';

export const dynamic = 'force-dynamic';

const countBy = (items: { business_id: string }[]) => items.reduce((counts,item) =>
  counts.set(item.business_id,(counts.get(item.business_id) ?? 0) + 1),new Map<string, number>());

export default async function BisnisPage() {
  const [businesses, products, services] = await Promise.all([getBusinesses(),getProducts(),getServices()]);
  const productCounts = countBy(products);
  const serviceCounts = countBy(services);

  return <main className={styles.page}>
    <header className={styles.pageHead}>
      <h1>Toko warga Banjarsari</h1>
      <p>{businesses.length} usaha warga Kelurahan Banjarsari. Buka tokonya untuk melihat produk dan jasa.</p>
    </header>
    {!businesses.length ? <div className={styles.empty}><Store size={40} aria-hidden/><p>Belum ada profil UMKM.</p></div>
      : <div className={styles.shopGrid}>{businesses.map(shop => {
        const productCount = productCounts.get(shop.business_id) ?? 0;
        const serviceCount = serviceCounts.get(shop.business_id) ?? 0;
        const chat = whatsappLink(shop.business_phone,`Halo ${shop.business_name}, saya menemukan toko Anda di PALUGADA.`);
        return <article className={styles.shopTile} key={shop.business_id}>
          <header>
            <ShopLogo name={shop.business_name} image={shop.business_logo_url} size={64}/>
            <div>
              <h2><Link href={`/bisnis/${encodeURIComponent(shop.business_id)}`}>{shop.business_name}</Link></h2>
              <p className={styles.area}><MapPin size={14} aria-hidden/><span>{shop.area_name || 'Banjarsari'}</span></p>
              {shop.owner_name && <p>Pemilik {shop.owner_name}</p>}
            </div>
          </header>
          {shop.business_description && <p>{shop.business_description}</p>}
          <footer>
            <span>{[productCount && `${productCount} produk`,serviceCount && `${serviceCount} jasa`].filter(Boolean).join(', ') || 'Belum ada produk'}</span>
            {chat && <a className={styles.outline} href={chat} target="_blank" rel="noopener noreferrer" aria-label={`Hubungi ${shop.business_name} lewat WhatsApp`}><MessageCircle size={18} aria-hidden/>Chat</a>}
          </footer>
        </article>;
      })}</div>}
  </main>;
}
