'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { ClipboardList, Home, LayoutDashboard, MapPin, Search, ShoppingCart, Store, UserRound } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { trackClickEvent } from '@/lib/firestore/analytics';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { onCartChange } from '@/lib/marketplace/storefront';
import styles from './storefront.module.css';

const primaryLinks = [
  { href:'/', label:'Beranda', active:(path: string) => path === '/' },
  { href:'/katalog?type=product', label:'Produk', active:(path: string, type: string | null) => path.startsWith('/produk/') || (path === '/katalog' && type === 'product') },
  { href:'/katalog?type=service', label:'Jasa', active:(path: string, type: string | null) => path.startsWith('/layanan/') || (path === '/katalog' && type === 'service') },
  { href:'/ojek', label:'Ojek', active:(path: string) => path === '/ojek' },
  { href:'/bisnis', label:'Toko warga', active:(path: string) => path === '/bisnis' || path.startsWith('/bisnis/') },
];

function PrimaryLinks({ type = null }: { type?: string | null }) {
  const pathname = usePathname();
  return <nav aria-label="Navigasi utama">
    {primaryLinks.map(({href,label,active}) => <Link href={href} key={href} aria-current={active(pathname,type) ? 'page' : undefined}>{label}</Link>)}
  </nav>;
}

// useSearchParams butuh Suspense agar halaman statis tetap bisa dirender di server.
function PrimaryLinksWithQuery() {
  return <PrimaryLinks type={useSearchParams().get('type')}/>;
}

export default function BuyerNav() {
  const pathname = usePathname();
  const { user, role } = useAuth();
  const lastViewed = useRef('');
  const [cartCount,setCartCount] = useState(0);
  useEffect(() => {
    const location = pathname + window.location.search;
    if (location === lastViewed.current) return;
    lastViewed.current = location;
    void trackClickEvent('page_view',{ itemName:`Halaman: ${pathname}`, marketplaceUrl:location });
  },[pathname]);
  const uid = user?.uid;
  const shopper = Boolean(uid) && role !== 'superadmin';
  useEffect(() => {
    if (!shopper) return;
    let active = true;
    const load = () => void marketplaceRequest<{ groups: { items: unknown[] }[] }>('cart')
      .then(cart => { if (active) setCartCount(cart.groups.reduce((sum,group) => sum + group.items.length,0)); })
      .catch(() => { /* Angka keranjang hanya pelengkap navigasi. */ });
    load();
    const stop = onCartChange(load);
    return () => { active = false; stop(); };
  },[uid,shopper]);
  const [orderUpdate, setOrderUpdate] = useState<{ uid: string; unread: boolean } | null>(null);
  useEffect(() => {
    if (!uid || !shopper) return;
    const key = 'palugada-order-updates:' + uid;
    let active = true;
    let inFlight = false;
    let lastRevision = 0;
    function reconcile(revision: number) {
      let seen = 0;
      try {
        seen = Number(window.localStorage.getItem(key)) || 0;
        if (pathname === '/pesanan') window.localStorage.setItem(key, String(Math.max(revision, seen)));
      } catch { /* Pembatasan penyimpanan browser tidak menghalangi melihat pesanan. */ }
      setOrderUpdate({ uid: uid!, unread: pathname !== '/pesanan' && revision > seen });
    }
    function check() {
      if (document.visibilityState !== 'visible' || inFlight) return;
      inFlight = true;
      void marketplaceRequest<{ revision: number }>('order-updates')
        .then(({ revision }) => {
          if (active) { lastRevision = revision; reconcile(revision); }
        })
        .catch(() => { /* Lanjutkan pengecekan pada kesempatan berikutnya. */ })
        .finally(() => { inFlight = false; });
    }
    const sync = (event: StorageEvent) => { if (event.key === key) reconcile(lastRevision); };
    check();
    const timer = window.setInterval(check, 120_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('storage', sync);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('storage', sync);
    };
  }, [pathname, shopper, uid]);
  const unread = shopper && pathname !== '/pesanan' && orderUpdate?.uid === uid && orderUpdate?.unread;
  const ordersLabel = unread ? 'Pesanan, ada pembaruan' : 'Pesanan';
  const orderDot = unread && <span className={styles.orderDot} aria-hidden />;
  const account = user ? '/profile' : '/login';
  const count = shopper ? cartCount : 0;
  const cartLabel = count ? `Keranjang, ${count} produk` : 'Keranjang';
  const badge = count > 0 && <b className={styles.badge} aria-hidden>{count > 99 ? '99+' : count}</b>;
  const mobile = [
    { href:'/', label:'Beranda', Icon:Home, current:pathname === '/' },
    { href:'/katalog', label:'Katalog', Icon:Store, current:/^\/(katalog|produk|layanan)/.test(pathname) },
    { href:'/keranjang', label:'Keranjang', Icon:ShoppingCart, current:pathname === '/keranjang' },
    { href:'/pesanan', label:'Pesanan', Icon:ClipboardList, current:pathname === '/pesanan' },
    { href:account, label:'Akun', Icon:UserRound, current:pathname === account },
  ];
  return <>
    <header className={styles.header}>
      <div className={styles.navMain}>
        <Link href="/" className={styles.brand} aria-label="PALUGADA, ke beranda"><i><Image src="/logo-palugada.webp" alt="" width={48} height={48} unoptimized priority/></i><span>Palugada</span></Link>
        <form action="/katalog" className={styles.search} role="search">
          <input name="q" aria-label="Cari produk, makanan, atau jasa" placeholder="Cari produk, makanan, atau jasa"/>
          <button type="submit" aria-label="Cari"><Search size={20} aria-hidden/></button>
        </form>
        <div className={styles.navTools}>
          {role === 'superadmin' && <Link href="/admin"><LayoutDashboard size={22} aria-hidden/><span>Panel admin</span></Link>}
          {role === 'seller' && <Link href="/toko"><Store size={22} aria-hidden/><span>Toko Saya</span></Link>}
          <Link href="/pesanan" aria-label={ordersLabel}><i><ClipboardList size={22} aria-hidden/>{orderDot}</i><span>Pesanan</span></Link>
          <Link href="/keranjang" aria-label={cartLabel}><i><ShoppingCart size={22} aria-hidden/>{badge}</i><span>Keranjang</span></Link>
          <Link href={account}><UserRound size={22} aria-hidden/><span>{user ? 'Akun' : 'Masuk'}</span></Link>
        </div>
      </div>
      <div className={styles.navLinks}>
        <Suspense fallback={<PrimaryLinks/>}><PrimaryLinksWithQuery/></Suspense>
        <span><MapPin aria-hidden size={16}/>Banjarsari, Garut</span>
      </div>
    </header>
    <nav className={styles.mobileBottom} aria-label="Navigasi ponsel">
      {mobile.map(({href,label,Icon,current}) => <Link href={href} key={label} aria-current={current ? 'page' : undefined}
        aria-label={label === 'Keranjang' ? cartLabel : label === 'Pesanan' ? ordersLabel : undefined}>
        <i><Icon size={22} aria-hidden/>{label === 'Keranjang' && badge}{label === 'Pesanan' && orderDot}</i>{label}
      </Link>)}
    </nav>
  </>;
}
