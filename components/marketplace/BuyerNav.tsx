'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Bike, ClipboardList, Home, Leaf, MapPin, Search, ShoppingCart, Store, UserRound } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { trackClickEvent } from '@/lib/firestore/analytics';
import styles from './storefront.module.css';

export default function BuyerNav() {
  const pathname = usePathname();
  const { user, role } = useAuth();
  const lastViewed = useRef('');
  useEffect(() => {
    const location = pathname + window.location.search;
    if (location === lastViewed.current) return;
    lastViewed.current = location;
    void trackClickEvent('page_view',{ itemName:`Halaman: ${pathname}`, marketplaceUrl:location });
  },[pathname]);
  const account = user ? '/profile' : '/login';
  const primaryLinks = [
    { href:'/', label:'Beranda' }, { href:'/katalog?type=product', label:'Belanja' },
    { href:'/katalog?type=product&food=1', label:'Makanan' }, { href:'/katalog?type=service', label:'Jasa' },
    { href:'/ojek', label:'Ojek' }, { href:'/bisnis', label:'Toko warga' }, { href:'/#tentang', label:'Tentang' },
  ];
  const mobile = [
    { href:'/', label:'Beranda', Icon:Home }, { href:'/katalog', label:'Katalog', Icon:Store },
    { href:'/keranjang', label:'Keranjang', Icon:ShoppingCart }, { href:'/pesanan', label:'Pesanan', Icon:ClipboardList },
    { href:account, label:'Akun', Icon:UserRound },
  ];
  return <>
    <header className={styles.header}>
      <div className={styles.topBar}><span>Dari Banjarsari untuk semua kebutuhanmu</span><Link href="/bisnis">Dukung usaha lokal</Link></div>
      <div className={styles.navMain}>
        <Link href="/" className={styles.brand}><Leaf aria-hidden size={32}/><span>Palugada<small>Belanja lokal</small></span></Link>
        <div className={styles.location}><MapPin aria-hidden size={21}/><span>Banjarsari, Garut</span></div>
        <div className={styles.navTools}>
          {role === 'superadmin' && <Link href="/admin">Panel admin</Link>}
          {role === 'seller' && <Link href="/toko">Toko Saya</Link>}
          <Link href="/pesanan" aria-label="Pesanan Saya"><ClipboardList size={22}/></Link>
          <Link href="/keranjang" aria-label="Keranjang"><ShoppingCart size={22}/></Link>
          <Link href={account} aria-label={user ? 'Profil Saya' : 'Masuk'}><UserRound size={22}/></Link>
        </div>
        <form action="/katalog" className={styles.search} role="search">
          <Search size={20} aria-hidden/><input name="q" aria-label="Cari produk, makanan, atau jasa" placeholder="Cari produk, makanan, atau jasa"/>
          <button type="submit">Cari</button>
        </form>
      </div>
      <nav className={styles.navLinks} aria-label="Navigasi utama">
        {primaryLinks.map(({href,label}) => <Link href={href} key={href} aria-current={pathname === href ? 'page' : undefined}>
          {label === 'Ojek' && <Bike size={16} aria-hidden/>}{label}
        </Link>)}
      </nav>
    </header>
    <nav className={styles.mobileBottom} aria-label="Navigasi ponsel">
      {mobile.map(({href,label,Icon}) => <Link href={href} key={label} aria-current={pathname === href ? 'page' : undefined}><Icon size={21} aria-hidden/>{label}</Link>)}
    </nav>
  </>;
}
