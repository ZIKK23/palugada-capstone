import { redirect } from 'next/navigation';

// Daftar jasa kini ada di detail tiap toko (/admin/umkm/{id}).
export default function AdminJasaPage() {
  redirect('/admin/umkm');
}
