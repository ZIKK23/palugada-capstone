'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import SalesForecast from './SalesForecast';
import SellerOrders from './SellerOrders';
import styles from '../toko.module.css';

function Sales() {
  const params = useSearchParams();
  const selected = params.get('id') ?? undefined;
  const status = params.get('status') ?? undefined;
  const [forecastRefresh, setForecastRefresh] = useState(0);
  return (
    <div className={styles.stack}>
      <SellerOrders
        key={selected}
        selectedId={selected}
        initialStatus={status}
        onUpdated={() => setForecastRefresh(value => value + 1)}
      />
      <SalesForecast refreshKey={forecastRefresh} />
    </div>
  );
}

export default function SalesPage() {
  return (
    <main className={styles.workspace}>
      <header className={styles.workspaceHead}><h1 className={styles.title}>Penjualan</h1></header>
      <Suspense fallback={<p>Memuat pesanan…</p>}><Sales /></Suspense>
    </main>
  );
}
