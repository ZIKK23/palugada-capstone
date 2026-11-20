'use client';
import Link from 'next/link';
import OrderWorkspace from '@/components/marketplace/OrderWorkspace';
import styles from '../toko.module.css';

export default function SalesPage() {
  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Penjualan</h1><Link href="/toko" className={styles.ghostBtn}>Toko Saya</Link></header>
    <div className={styles.sales}>
      <OrderWorkspace seller panel={styles.panel} row={styles.listItem} actions={styles.actions}/>
    </div>
  </main>;
}
