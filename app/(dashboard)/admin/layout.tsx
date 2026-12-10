'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import styles from './admin.module.css';
import {
  LayoutDashboard,
  Store,
  Tag,
  Home,
  LogOut,
  Search,
  MessageSquare,
  Menu,
  X,
  UserPlus,
  Bike,
} from 'lucide-react';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, role, loading, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Guard tampilan: redirect jika bukan superadmin (akses data tetap dijaga Rules)
  useEffect(() => {
    if (!loading) {
      if (!user) router.replace('/login');
      else if (role !== 'superadmin') router.replace('/');
    }
  }, [user, role, loading, router]);

  if (loading || !user || role !== 'superadmin') {
    return (
      <div className={styles.loadingScreen}>
        <div className={styles.loader}>
          <span className={styles.loaderDot} />
          <span className={styles.loaderDot} />
          <span className={styles.loaderDot} />
        </div>
        <p className={styles.loadingText}>Memeriksa akses...</p>
      </div>
    );
  }

  const sections = [
    { title: 'Pengelolaan bisnis', items: [
      { href: '/admin', icon: <LayoutDashboard size={17} />, label: 'Dashboard' },
      { href: '/admin/pengajuan', icon: <UserPlus size={17} />, label: 'Pengajuan Seller' },
      { href: '/admin/umkm', icon: <Store size={17} />, label: 'UMKM / Penyedia Jasa' },
      { href: '/admin/kategori', icon: <Tag size={17} />, label: 'Kategori' },
    ] },
    { title: 'Operasional', items: [
      { href: '/admin/marketplace', icon: <Bike size={17} />, label: 'Ojek' },
      { href: '/admin/ulasan', icon: <MessageSquare size={17} />, label: 'Ulasan & Rating' },
    ] },
    { title: 'Analitik', items: [
      { href: '/admin/seo', icon: <Search size={17} />, label: 'SEO & Meta Tag' },
    ] },
  ];

  return (
    <div className={[styles.shell, pathname === '/admin' ? styles.decisionShell : ''].join(' ')}>
      {/* ===== HAMBURGER BUTTON (mobile only) ===== */}
      <button
        id="admin-hamburger-btn"
        className={styles.hamburger}
        onClick={() => setSidebarOpen(!sidebarOpen)}
        aria-label="Buka atau tutup navigasi"
        aria-expanded={sidebarOpen}
        aria-controls="sidebar-admin"
      >
        {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
      </button>

      {/* ===== MOBILE OVERLAY ===== */}
      {sidebarOpen && (
        <div
          className={`${styles.mobileOverlay} ${sidebarOpen ? styles.open : ''}`}
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ===== SIDEBAR ===== */}
      <aside id="sidebar-admin" className={`${styles.sidebar} ${sidebarOpen ? styles.open : ''}`}>
        <div className={styles.sidebarTop}>
          {/* Brand */}
          <div className={styles.brand}>
            <Image
              src="/Logo Palugada.png"
              alt="Logo Palugada"
              width={30}
              height={30}
              style={{ objectFit: 'contain' }}
            />
            <span className={styles.brandText}>PALUGADA</span>
          </div>
          <p className={styles.brandSub}>Admin Panel</p>

          {/* Nav */}
          <nav className={styles.nav} aria-label="Navigasi admin">
            {sections.map(section => <div key={section.title} className={styles.navGroup}>
              <span className={styles.navSection}>{section.title}</span>
              {section.items.map(item => {
                const active = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href + '/'));
                return <Link key={item.href} href={item.href} className={styles.navItem}
                  aria-current={active ? 'page' : undefined} onClick={() => setSidebarOpen(false)}>
                  <span className={styles.navIcon}>{item.icon}</span>
                  {item.label}
                </Link>;
              })}
            </div>)}
          </nav>
        </div>

        {/* User info + logout */}
        <div className={styles.sidebarBottom}>
          <Link
            href="/"
            className={styles.navItem}
            id="admin-nav-laman-user"
            onClick={() => setSidebarOpen(false)}
          >
            <span className={styles.navIcon}><Home size={18} /></span>
            Laman User
          </Link>
          <div className={styles.userInfo}>
            <div className={styles.userAvatar}>
              {user.email?.[0]?.toUpperCase() ?? 'A'}
            </div>
            <div className={styles.userMeta}>
              <span className={styles.userName}>Admin</span>
              <span className={styles.userEmail}>{user.email}</span>
            </div>
          </div>
          <button
            id="admin-logout-btn"
            onClick={() => { logout(); router.replace('/'); }}
            className={styles.logoutBtn}
          >
            <LogOut size={15} />
            Keluar
          </button>
        </div>
      </aside>

      {/* ===== MAIN ===== */}
      <main className={[styles.main, pathname === '/admin' ? styles.decisionMain : ''].join(' ')}>
        {children}
      </main>
    </div>
  );
}
