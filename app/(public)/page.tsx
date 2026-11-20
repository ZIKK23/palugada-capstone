import Link from 'next/link';
import { ArrowRight, Bike, Leaf, ShoppingBasket, Utensils, Wrench } from 'lucide-react';
import { BuyerCard, type BuyerItem } from '@/components/marketplace/BuyerCatalog';
import styles from '@/components/marketplace/storefront.module.css';
import { loadBuyerCatalog } from '@/lib/marketplace/buyer-catalog';

export const dynamic = 'force-dynamic';
const verticals = [
  { href: '/katalog?type=product', title: 'Belanja', Icon: ShoppingBasket },
  { href: '/katalog?type=product&food=1', title: 'Makanan', Icon: Utensils },
  { href: '/katalog?type=service', title: 'Jasa', Icon: Wrench },
  { href: '/ojek', title: 'Ojek', Icon: Bike },
];

function CatalogSection({ title, href, items }: { title: string; href: string; items: BuyerItem[] }) {
  return <section>
    <header className={styles.sectionTitle}><h2>{title}</h2><Link href={href}>Lihat semua <ArrowRight size={16} aria-hidden/></Link></header>
    {items.length ? <div className={styles.productGrid}>{items.map(item => <BuyerCard key={item.id} item={item}/>)}</div>
      : <p className={styles.empty}>Katalog bagian ini belum tersedia.</p>}
  </section>;
}

export default async function Home() {
  const {items} = await loadBuyerCatalog();
  return <main className={styles.page}>
    <section className={styles.campaign} aria-label="Belanja lokal Banjarsari">
      <div>
        <h1>Lebih dekat,<br/>lebih banyak manfaat.</h1>
        <p>Belanja, makanan, dan jasa dari usaha warga Banjarsari.</p>
        <Link href="/katalog">Jelajahi katalog <ArrowRight size={16} aria-hidden/></Link>
      </div>
    </section>
    <nav className={styles.verticals} aria-label="Pilihan layanan">{verticals.map(({href,title,Icon},index) =>
      <Link key={href} href={href} data-tone={index}><Icon size={27} aria-hidden/><h2>{title}</h2></Link>)}</nav>
    <CatalogSection title="Pilihan lokal untukmu" href="/katalog?type=product" items={items.filter(item=>item.kind==='product').slice(0,8)}/>
    <CatalogSection title="Jasa dari warga Banjarsari" href="/katalog?type=service" items={items.filter(item=>item.kind==='service').slice(0,4)}/>
    <section className={styles.sectionTitle}><h2>Dukung UMKM Banjarsari</h2><Link href="/bisnis"><Leaf size={18} aria-hidden/> Kenali toko warga</Link></section>
  </main>;
}
