import Link from 'next/link';
import { ArrowRight, Bike, Leaf, ShoppingBasket, Store, Utensils, Wrench } from 'lucide-react';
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
        <h1>PALUGADA Banjarsari</h1>
        <p>Temukan produk, makanan, jasa, dan layanan Ojek dari warga Banjarsari, Garut.</p>
        <div className={styles.campaignActions}>
          <Link href="/katalog">Jelajahi katalog <ArrowRight size={16} aria-hidden/></Link>
          <Link href="#tentang" className={styles.campaignSecondary}>Tentang PALUGADA</Link>
        </div>
      </div>
    </section>
    <nav className={styles.verticals} aria-label="Pilihan layanan">{verticals.map(({href,title,Icon},index) =>
      <Link key={href} href={href} data-tone={index}><Icon size={27} aria-hidden/><h2>{title}</h2></Link>)}</nav>
    <section className={styles.about} id="tentang" aria-labelledby="tentang-palugada">
      <div className={styles.aboutIntro}>
        <h2 id="tentang-palugada">Tentang PALUGADA</h2>
        <p>PALUGADA mempertemukan warga yang membutuhkan barang atau jasa dengan UMKM dan penyedia layanan di Banjarsari.</p>
      </div>
      <div className={styles.aboutGrid}>
        <article><ShoppingBasket size={24} aria-hidden/><h3>Belanja lokal</h3><p>Masukkan produk yang tersedia ke keranjang, pilih pembayaran, lalu pantau pesanan.</p><Link href="/katalog?type=product">Lihat produk <ArrowRight size={16} aria-hidden/></Link></article>
        <article><Bike size={24} aria-hidden/><h3>Cari Ojek</h3><p>Lihat kontak pengemudi dan sepakati titik jemput, tujuan, serta tarif lewat WhatsApp.</p><Link href="/ojek">Lihat direktori Ojek <ArrowRight size={16} aria-hidden/></Link></article>
        <article><Store size={24} aria-hidden/><h3>Mulai berjualan</h3><p>Punya usaha di Banjarsari? Ajukan toko melalui profil untuk menampilkan produk atau jasa.</p><Link href="/profile">Buka profil <ArrowRight size={16} aria-hidden/></Link></article>
      </div>
    </section>
    <CatalogSection title="Pilihan lokal untukmu" href="/katalog?type=product" items={items.filter(item=>item.kind==='product').slice(0,8)}/>
    <CatalogSection title="Jasa dari warga Banjarsari" href="/katalog?type=service" items={items.filter(item=>item.kind==='service').slice(0,4)}/>
    <section className={styles.sectionTitle}><h2>Dukung UMKM Banjarsari</h2><Link href="/bisnis"><Leaf size={18} aria-hidden/> Kenali toko warga</Link></section>
  </main>;
}
