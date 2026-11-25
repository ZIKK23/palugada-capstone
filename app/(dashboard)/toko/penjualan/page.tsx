'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import OrderWorkspace from '@/components/marketplace/OrderWorkspace';
import styles from '../toko.module.css';

function Sales() {
  const params = useSearchParams();
  const selected = params.get('id') ?? undefined;
  const status = params.get('status') ?? undefined;
  return <OrderWorkspace key={selected} seller selectedId={selected} initialStatus={status} panel={styles.panel} row={styles.listItem} actions={styles.actions}/>;
}

export default function SalesPage() {
  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Penjualan</h1><Link href="/toko" className={styles.ghostBtn}>Toko Saya</Link></header>
    <div className={styles.sales}>
      <Suspense fallback={<p>Memuat pesanan…</p>}><Sales/></Suspense>
    </div>
  </main>;
}
