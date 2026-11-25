'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import styles from '../toko.module.css';

interface Product { id:string; name:string; available:number;reserved:number;low:boolean;minimum:number;coveredDays:number;target:number;recommendation:number }
interface Material { id:string; name:string; stock:number;unit:string }
interface Vendor { id:string; name:string }
interface Purchase { id:string; materialName:string; vendorName:string; quantity:number;unit:string;total:number;status:string }
interface Movement { id:string; name:string;action:string;delta:number;reservedDelta?:number;createdAt:number;reason?:string;source_id?:string }
interface Status {products:Product[];materials:Material[];vendors:Vendor[];purchases:Purchase[];movements:Movement[]}

const movementLabels: Record<string,string> = {
  initial:'Stok awal',adjusted:'Penyesuaian',order_reserved:'Dicadangkan untuk pesanan',
  order_completed:'Pesanan selesai',order_released:'Cadangan dilepas',purchase_received:'Pembelian diterima',
};

export default function InventoryPage() {
  const [days,setDays] = useState(7);
  const [data,setData] = useState<Status | null>(null);
  const [error,setError] = useState('');
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [revision,setRevision] = useState(0);
  const pending = useRef<{ key:string; body:string } | null>(null);
  useEffect(()=>{
    let active = true;
    marketplaceRequest<Status>(`seller-inventory?days=${days}`)
      .then(data=>{if(active)setData(data);}).catch(error=>{if(active)setError(error.message);});
    return ()=>{active=false;};
  },[days,revision]);

  async function submit(data: Record<string, unknown>, onSuccess?:()=>void) {
    setBusy(true);setError('');setNote('');
    try {
      const body = JSON.stringify(data);
      if (pending.current?.body !== body) pending.current = {key:crypto.randomUUID(),body};
      await marketplaceRequest('seller-inventory','POST',{ ...data,key:pending.current.key });
      pending.current = null;
      onSuccess?.();
      setRevision(value=>value+1);setNote('Perubahan disimpan.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Perubahan gagal.'); }
    finally { setBusy(false); }
  }
  function submitForm(event: FormEvent<HTMLFormElement>, kind: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (kind === 'adjust') {
      const [type,id] = String(fields.get('item')).split(':');
      void submit({action:'adjust',kind:type,id,delta:Number(fields.get('quantity')),reason:fields.get('reason')},()=>form.reset());
    } else if (kind === 'material') {
      void submit({action:'material',name:fields.get('name'),unit:fields.get('unit')},()=>form.reset());
    } else {
      void submit({action:'purchase',materialId:fields.get('material'),vendorId:fields.get('vendor'),quantity:Number(fields.get('quantity')),unitCost:Number(fields.get('unitCost'))},()=>form.reset());
    }
  }

  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Inventaris</h1><Link href="/toko" className={styles.ghostBtn}>Toko Saya</Link></header>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {note && <p role="status" className={styles.notice}>{note}</p>}
    {!data && !error && <p>Memuat inventaris…</p>}
    {data && <div className={styles.sales}>
      <section className={styles.panel}><h2>Stok produk</h2>
        <label>Target hari stok <select value={days} onChange={event=>setDays(Number(event.target.value))}>
          {[3,7,14,21,30].map(value=><option key={value}>{value}</option>)}
        </select></label>
        {data.products.length ? data.products.map(product=><div className={styles.listItem} key={product.id}>
          <div><strong>{product.name}</strong><p>Tersedia {product.available} · Dicadangkan {product.reserved} · Minimum {product.minimum}</p>
            {product.low && <p>Stok menipis</p>}</div>
          <p>{product.coveredDays < 14 && 'Estimasi awal · '}Target {product.target} unit · Tambah {product.recommendation} unit</p>
        </div>) : <p>Belum ada produk.</p>}
      </section>
      <div className={styles.columns}>
        <form className={styles.panel} onSubmit={event=>submitForm(event,'adjust')}><h2>Penyesuaian stok</h2>
          <label>Barang<select name="item" required defaultValue=""><option value="">Pilih barang</option>
            {data.products.map(product=><option key={product.id} value={`produk:${product.id}`}>{product.name} (produk)</option>)}
            {data.materials.map(material=><option key={material.id} value={`materials:${material.id}`}>{material.name} (bahan)</option>)}
          </select></label>
          <label>Perubahan jumlah<input name="quantity" required type="number" step=".001" placeholder="Negatif untuk stok keluar"/></label>
          <label>Alasan<textarea name="reason" required minLength={5} maxLength={300}/></label>
          <button className={styles.primaryBtn} disabled={busy}>Simpan penyesuaian</button>
        </form>
        <form className={styles.panel} onSubmit={event=>submitForm(event,'material')}><h2>Bahan</h2>
          {data.materials.map(material=><p key={material.id}>{material.name} · {material.stock} {material.unit}</p>)}
          <label>Nama bahan<input name="name" required minLength={2} maxLength={100}/></label>
          <label>Satuan<input name="unit" required maxLength={30} placeholder="Contoh kg, liter, lembar"/></label>
          <button className={styles.primaryBtn} disabled={busy}>Tambah bahan</button>
        </form>
      </div>
      <form className={styles.panel} onSubmit={event=>submitForm(event,'purchase')}><h2>Pembelian bahan</h2>
        {!data.vendors.length && <Link href="/toko/kontak">Tambahkan vendor di Kontak</Link>}
        <div className={styles.columns}>
          <label>Bahan<select name="material" defaultValue="" required><option value="">Pilih bahan</option>{data.materials.map(item=><option value={item.id} key={item.id}>{item.name} ({item.unit})</option>)}</select></label>
          <label>Vendor<select name="vendor" defaultValue="" required><option value="">Pilih vendor</option>{data.vendors.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Jumlah<input name="quantity" required type="number" min=".001" step=".001"/></label>
          <label>Harga satuan (Rp)<input name="unitCost" required type="number" min={1} step={1}/></label>
        </div>
        <button className={styles.primaryBtn} disabled={busy || !data.materials.length || !data.vendors.length}>Catat pembelian</button>
      </form>
      <section className={styles.panel}><h2>Riwayat pembelian</h2>
        {data.purchases.map(item=><div key={item.id} className={styles.listItem}><div><strong>{item.materialName} · #{item.id.slice(0,8)}</strong><p>{item.vendorName} · {item.quantity} {item.unit} · {money(item.total)} · {item.status}</p></div>
          {item.status==='menunggu' && <button disabled={busy} onClick={()=>void submit({action:'receive',id:item.id})}>Terima bahan</button>}
        </div>)}
        {!data.purchases.length && <p>Belum ada pembelian.</p>}
      </section>
      <section className={styles.panel}><h2>Mutasi stok terbaru</h2>
        {data.movements.map(item=><div className={styles.listItem} key={item.id}>
          <div><strong>{item.name}</strong><p>{movementLabels[item.action] ?? item.action.replaceAll('_',' ')} · {new Date(item.createdAt).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}</p>
            {item.reason && <p>{item.reason}</p>}
            {item.source_id && (item.action.startsWith('order_')
              ? <Link href={`/toko/penjualan?id=${encodeURIComponent(item.source_id)}`}>Pesanan #{item.source_id.slice(0,8)}</Link>
              : <p>Pembelian #{item.source_id.slice(0,8)}</p>)}</div>
          <span>Perubahan {item.delta}{item.reservedDelta ? ` · Cadangan ${item.reservedDelta}` : ''}</span>
        </div>)}
        {!data.movements.length && <p>Belum ada mutasi stok.</p>}
      </section>
    </div>}
  </main>;
}
