'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import SellerOrders from './SellerOrders';
import styles from '../toko.module.css';

function Sales() {
  const params = useSearchParams();
  const selected = params.get('id') ?? undefined;
  const status = params.get('status') ?? undefined;
  return <SellerOrders key={selected} selectedId={selected} initialStatus={status}/>;
}

export default function SalesPage() {
  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Penjualan</h1></header>
    <Suspense fallback={<p>Memuat pesanan…</p>}><Sales/></Suspense>
  </main>;
}
