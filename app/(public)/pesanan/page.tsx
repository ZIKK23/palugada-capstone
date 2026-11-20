'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import OrderWorkspace from '@/components/marketplace/OrderWorkspace';
import styles from '../marketplace.module.css';

function Orders() {
  const query = useSearchParams();
  const { user, role, loading } = useAuth();
  if (loading) return <p>Memuat akun…</p>;
  if (!user || role === 'superadmin') return <Link href="/login">Masuk sebagai pembeli</Link>;
  const selected = query.get('id') ?? undefined;
  return <OrderWorkspace key={selected ?? user.uid} selectedId={selected} panel={styles.panel} row={styles.row} actions={styles.actions}/>;
}

export default function OrdersPage() {
  return <main className={styles.page}><header><h1>Pesanan Saya</h1><Link href="/keranjang">Keranjang</Link></header>
    <Suspense fallback={<p>Memuat pesanan…</p>}><Orders/></Suspense>
  </main>;
}
