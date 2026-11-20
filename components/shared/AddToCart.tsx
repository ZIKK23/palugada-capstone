'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import type { ProdukItem } from '@/lib/firestore/types';
import { marketplaceRequest } from '@/lib/marketplace/client';

export default function AddToCart({ product, quantity = 1 }: { product: ProdukItem; quantity?: number }) {
  const { user, role, loading } = useAuth();
  const [state, setState] = useState<'idle' | 'adding' | 'added'>('idle');
  const [error, setError] = useState('');
  if (!product.stock_available || loading || role === 'superadmin') return null;
  if (!user) return <Link href="/login" className="btn btn-outline">Masuk untuk belanja</Link>;
  async function add() {
    setState('adding');
    setError('');
    try {
      await marketplaceRequest('cart','POST',{ productId: product.product_id, quantity });
      setState('added');
    } catch (error) {
      setState('idle');
      setError(error instanceof Error ? error.message : 'Produk gagal ditambahkan.');
    }
  }
  return <div>
    <button type="button" className="btn btn-primary" disabled={state === 'adding' || !Number.isInteger(quantity) || quantity < 1 || quantity > (product.stock_available ?? 0)} onClick={() => void add()}>
      {state === 'adding' ? 'Menambahkan…' : 'Tambah ke keranjang'}
    </button>
    {state === 'added' && <p role="status">Ditambahkan. <Link href="/keranjang">Lihat keranjang</Link></p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
