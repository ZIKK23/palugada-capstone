'use client';

import { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Contact,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  TicketPercent,
  Truck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
// Kerangka (sidebar, area isi) sengaja memakai CSS panel admin supaya keduanya selalu serupa.
import shell from '../admin/admin.module.css';
import styles from './toko.module.css';

const topNavItems = [
  { href: '/toko', label: 'Ringkasan', Icon: LayoutDashboard },
  { href: '/toko?tab=produk', label: 'Produk', Icon: Package },
  { href: '/toko?tab=jasa', label: 'Jasa', Icon: Wrench },
  { href: '/toko/penjualan', label: 'Penjualan', Icon: ShoppingBag },
  { href: '/toko/promo', label: 'Promo', Icon: TicketPercent },
  { href: '/toko/kontak', label: 'Kontak', Icon: Contact },
];

const supplyChainItems = [
  { href: '/toko/inventaris', label: 'Inventaris', Icon: Boxes },
  { href: '/toko/pembelian', label: 'Pembelian', Icon: ClipboardList },
];

const bottomNavItems = [
  { href: '/toko/keuangan', label: 'Keuangan', Icon: Wallet },
  { href: '/toko?tab=settings', label: 'Setting Toko', Icon: Settings },
];

interface ShopNavProps {
  onNavigate: () => void;
}

const ShopNav = ({ onNavigate }: ShopNavProps) => {
  const pathname = usePathname();
  const tab = useSearchParams().get('tab');
  const current = pathname === '/toko' && tab && tab !== 'ringkasan' ? `/toko?tab=${tab}` : pathname;
  const inSupplyChain = supplyChainItems.some(item => pathname.startsWith(item.href));
  const [scmOpen, setScmOpen] = useState(true);
  const expanded = scmOpen || inSupplyChain;

  return (
    <nav className={shell.nav} aria-label="Navigasi toko">
      <span className={shell.navSection}>Menu</span>
      {topNavItems.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={onNavigate}
          className={`${shell.navItem} ${current === href ? shell.active : ''}`}
          aria-current={current === href ? 'page' : undefined}
        >
          <span className={shell.navIcon}><Icon size={18} aria-hidden /></span>
          {label}
        </Link>
      ))}

      <div className={styles.navGroup}>
        <button
          type="button"
          className={styles.navGroupBtn}
          data-active={inSupplyChain}
          aria-expanded={expanded}
          onClick={() => setScmOpen(open => !open)}
        >
          <span className={styles.navGroupLabel}>
            <span className={shell.navIcon}><Truck size={18} aria-hidden /></span>
            <span>Manajemen Rantai Pasok</span>
          </span>
          {expanded ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}
        </button>
        {expanded && (
          <div className={styles.navSub}>
            {supplyChainItems.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                className={styles.navSubItem}
                data-active={pathname.startsWith(href)}
                aria-current={pathname.startsWith(href) ? 'page' : undefined}
              >
                <span className={shell.navIcon}><Icon size={16} aria-hidden /></span>
                {label}
              </Link>
            ))}
          </div>
        )}
      </div>

      {bottomNavItems.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={onNavigate}
          className={`${shell.navItem} ${current === href ? shell.active : ''}`}
          aria-current={current === href ? 'page' : undefined}
        >
          <span className={shell.navIcon}><Icon size={18} aria-hidden /></span>
          {label}
        </Link>
      ))}
    </nav>
  );
};

// Guard tampilan Toko Saya: hanya seller. Akses data tetap dijaga Rules
// (claim role + business_id + bisnis.owner_uid).
export default function TokoLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, role, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/login');
    else if (role !== 'seller') router.replace('/profile');
  }, [user, role, loading, router]);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  if (loading || !user || role !== 'seller') {
    return <div className={shell.loadingScreen}>
      <div className={shell.loader}><span className={shell.loaderDot} /><span className={shell.loaderDot} /><span className={shell.loaderDot} /></div>
      <p className={shell.loadingText} role="status">Memeriksa akses…</p>
    </div>;
  }
  return <div className={`${shell.shell} ${styles.shell}`}>
    <button type="button" className={`${shell.hamburger} ${styles.hamburger}`} onClick={() => setOpen(!open)}
      aria-label={open ? 'Tutup menu toko' : 'Buka menu toko'} aria-expanded={open} aria-controls="menu-toko">
      {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
    </button>
    {open && <div className={`${shell.mobileOverlay} ${shell.open}`} onClick={() => setOpen(false)} aria-hidden="true" />}
    <aside id="menu-toko" className={`${shell.sidebar} ${open ? shell.open : styles.closed}`}>
      <div className={shell.sidebarTop}>
        <div className={`${shell.brand} ${styles.brand}`}>
          <Image src="/logo-palugada.webp" alt="" width={30} height={30} unoptimized />
          <span className={shell.brandText}>PALUGADA</span>
        </div>
        <p className={shell.brandSub}>Toko Saya</p>
        <Suspense><ShopNav onNavigate={() => setOpen(false)} /></Suspense>
      </div>
      <div className={shell.sidebarBottom}>
        <Link href="/" className={shell.navItem}><span className={shell.navIcon}><Home size={18} aria-hidden /></span>Laman User</Link>
        <div className={shell.userInfo}>
          <div className={shell.userAvatar} aria-hidden>{user.email?.[0]?.toUpperCase() ?? 'S'}</div>
          <div className={shell.userMeta}><span className={shell.userName}>Seller</span><span className={shell.userEmail}>{user.email}</span></div>
        </div>
        <button type="button" className={shell.logoutBtn} onClick={() => { void logout(); router.replace('/'); }}><LogOut size={15} aria-hidden />Keluar</button>
      </div>
    </aside>
    <div className={`${shell.main} ${styles.shellMain}`}>{children}</div>
  </div>;
}
