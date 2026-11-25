'use client';
import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { useCallback, useState } from 'react';
import Toast, { type ToastState } from '@/components/marketplace/Toast';
import { useAuth } from '@/context/AuthContext';
import type { ProdukItem } from '@/lib/firestore/types';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { notifyCart } from '@/lib/marketplace/storefront';

interface AddToCartProps { product: ProdukItem; quantity?: number; className?: string }

export default function AddToCart({ product, quantity = 1, className }: AddToCartProps) {
  const { user, role, loading } = useAuth();
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const closeToast = useCallback(() => setToast(null),[]);
  if (!product.stock_available || loading || role === 'superadmin') return null;
  if (!user) return <Link href="/login" className={className}>Masuk untuk belanja</Link>;
  async function add() {
    setAdding(true);
    try {
      await marketplaceRequest('cart','POST',{ productId: product.product_id, quantity });
      notifyCart();
      setToast({message:'Ditambahkan ke keranjang.',tone:'ok'});
    } catch (error) {
      setToast({message:error instanceof Error ? error.message : 'Produk gagal ditambahkan.',tone:'error'});
    } finally { setAdding(false); }
  }
  return <>
    <button type="button" className={className} disabled={adding || !Number.isInteger(quantity) || quantity < 1 || quantity > product.stock_available} onClick={() => void add()}>
      <ShoppingCart size={20} aria-hidden/>{adding ? 'Menambahkan…' : 'Tambah ke keranjang'}
    </button>
    {toast && <Toast {...toast} onClose={closeToast} action={toast.tone === 'ok' ? {href:'/keranjang',label:'Lihat keranjang'} : undefined}/>}
  </>;
}
