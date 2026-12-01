import { redirect } from 'next/navigation';

// Daftar produk kini ada di detail tiap toko (/admin/umkm/{id}).
export default function AdminProdukPage() {
  redirect('/admin/umkm');
}
