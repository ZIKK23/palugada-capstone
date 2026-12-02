import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Bike, ShoppingBasket, Store, Wrench } from 'lucide-react';
import { BuyerCard, type BuyerItem } from '@/components/marketplace/BuyerCatalog';
import CategoryIcon from '@/components/marketplace/CategoryIcon';
import ShopLogo from '@/components/marketplace/ShopLogo';
import styles from '@/components/marketplace/storefront.module.css';
import { loadBuyerCatalog } from '@/lib/marketplace/buyer-catalog';

export const dynamic = 'force-dynamic';
function CatalogSection({ title, href, items }: { title: string; href: string; items: BuyerItem[] }) {
  return <section>
    <header className={styles.sectionTitle}><h2>{title}</h2><Link href={href}>Lihat semua <ArrowRight size={16} aria-hidden/></Link></header>
    {items.length ? <div className={`${styles.productGrid} ${styles.rail}`}>{items.map(item => <BuyerCard key={item.id} item={item}/>)}</div>
      : <p className={styles.empty}>Katalog bagian ini belum tersedia.</p>}
  </section>;
}

export default async function Home() {
  const {items,businesses} = await loadBuyerCatalog();
  const products = items.filter(item => item.kind === 'product');
  const services = items.filter(item => item.kind === 'service');
  const shortcuts = [
    { href:'/katalog?type=product', title:'Produk', note:`${products.length} barang`, Icon:ShoppingBasket },
    { href:'/katalog?type=service', title:'Jasa', note:`${services.length} layanan`, Icon:Wrench },
    { href:'/bisnis', title:'Toko warga', note:`${businesses.length} toko`, Icon:Store },
  ];
  // Kategori yang punya item, diurutkan dari yang paling banyak isinya.
  const categories = [...items.filter(item => item.categoryId && item.category).reduce((all,item) => {
    const entry = all.get(item.categoryId) ?? { id:item.categoryId, name:item.category, kind:item.kind, count:0 };
    entry.count++;
    return all.set(item.categoryId,entry);
  },new Map<string,{ id: string; name: string; kind: BuyerItem['kind']; count: number }>()).values()]
    .sort((a,b) => b.count - a.count || a.name.localeCompare(b.name,'id')).slice(0,6);
  return <main className={styles.page}>
    <div className={styles.hero}>
      <section className={styles.campaign} aria-label="Belanja lokal Banjarsari">
        <Image src="/illustrations/banjarsari-market.png" alt="" fill priority sizes="(max-width: 760px) 100vw, 800px"/>
        <div>
          <h1>Belanja langsung ke warga Banjarsari</h1>
          <p>Produk, makanan, jasa, dan ojek dari tetangga di Banjarsari, Garut.</p>
          <Link href="/katalog" className={styles.primary}>Jelajahi katalog</Link>
        </div>
      </section>
      <Link href="/ojek" className={styles.promo} data-tone="mint"><Bike size={32} aria-hidden/><div><h2>Butuh ojek?</h2><p>Sepakati jemput dan tarif lewat WhatsApp.</p></div></Link>
      <Link href="/profile" className={styles.promo} data-tone="white"><Store size={32} aria-hidden/><div><h2>Punya usaha?</h2><p>Ajukan toko dan mulai berjualan.</p></div></Link>
    </div>
    <nav className={styles.verticals} aria-label="Jelajahi produk, jasa, dan kategori">
      {shortcuts.map(({href,title,note,Icon}) => <Link key={href} href={href} data-main>
        <i><Icon size={24} aria-hidden/></i><span>{title}</span><small>{note}</small></Link>)}
      {categories.length > 0 && <hr aria-hidden/>}
      {categories.map(category => <Link key={category.id} href={`/katalog?type=${category.kind}&category=${encodeURIComponent(category.id)}`}>
        <i><CategoryIcon category={category.name} kind={category.kind}/></i><span>{category.name}</span>
        <small>{category.count} {category.kind === 'product' ? 'produk' : 'jasa'}</small></Link>)}
    </nav>
    <CatalogSection title="Pilihan lokal untukmu" href="/katalog?type=product" items={items.filter(item=>item.kind==='product').slice(0,12)}/>
    <CatalogSection title="Jasa dari warga Banjarsari" href="/katalog?type=service" items={items.filter(item=>item.kind==='service').slice(0,6)}/>
    {businesses.length > 0 && <section>
      <header className={styles.sectionTitle}><h2>Toko warga</h2><Link href="/bisnis">Lihat semua <ArrowRight size={16} aria-hidden/></Link></header>
      <div className={styles.shopRail}>{businesses.slice(0,12).map(shop => <Link key={shop.business_id} href={`/bisnis/${encodeURIComponent(shop.business_id)}`}>
        <ShopLogo name={shop.business_name} image={shop.business_logo_url} size={64}/><strong>{shop.business_name}</strong><span>{shop.area_name || 'Banjarsari'}</span>
      </Link>)}</div>
    </section>}
    <section className={styles.about} id="tentang" aria-labelledby="tentang-palugada">
      <div className={styles.aboutIntro}>
        <h2 id="tentang-palugada">Tentang PALUGADA</h2>
        <p>PALUGADA mempertemukan warga yang membutuhkan barang atau jasa dengan UMKM dan penyedia layanan di Banjarsari.</p>
      </div>
      <div className={`${styles.aboutGrid} ${styles.rail}`}>
        <article><ShoppingBasket size={24} aria-hidden/><h3>Belanja lokal</h3><p>Masukkan produk yang tersedia ke keranjang, pilih pembayaran, lalu pantau pesanan.</p><Link href="/katalog?type=product">Lihat produk</Link></article>
        <article><Bike size={24} aria-hidden/><h3>Cari Ojek</h3><p>Lihat kontak pengemudi dan sepakati titik jemput, tujuan, serta tarif lewat WhatsApp.</p><Link href="/ojek">Lihat direktori Ojek</Link></article>
        <article><Store size={24} aria-hidden/><h3>Mulai berjualan</h3><p>Punya usaha di Banjarsari? Ajukan toko melalui profil untuk menampilkan produk atau jasa.</p><Link href="/profile">Buka profil</Link></article>
      </div>
    </section>
  </main>;
}
