'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import styles from './toko.module.css';

// Guard tampilan Toko Saya: hanya seller. Akses data tetap dijaga Rules
// (claim role + business_id + bisnis.owner_uid).
export default function TokoLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, role, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/login');
    else if (role !== 'seller') router.replace('/profile');
  }, [user, role, loading, router]);

  if (loading || !user || role !== 'seller') {
    return <div className={styles.center}><p className={styles.muted}>Memeriksa akses…</p></div>;
  }
  return <>{children}</>;
}
