'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ClipboardList } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import BuyerOrders, { BackToOrders } from '@/components/marketplace/BuyerOrders';
import store from '@/components/marketplace/storefront.module.css';

function Orders() {
  const query = useSearchParams();
  const { user, role, loading } = useAuth();
  const selected = query.get('id') ?? undefined;
  return <>
    {selected && <BackToOrders/>}
    <h1 className={store.catalogTitle}>{selected ? 'Rincian pesanan' : 'Pesanan Saya'}</h1>
    {loading ? <p role="status">Memuat akun…</p>
      : !user || role === 'superadmin' ? <div className={store.empty}><ClipboardList size={40} aria-hidden/><p>Masuk dengan akun pembeli untuk melihat pesanan.</p><Link className={store.primary} href="/login">Masuk</Link></div>
      : <BuyerOrders key={selected ?? user.uid} selectedId={selected}/>}
  </>;
}

export default function OrdersPage() {
  return <main className={store.page}>
    <Suspense fallback={<p role="status">Memuat pesanan…</p>}><Orders/></Suspense>
  </main>;
}
