'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import { jakartaDate } from '@/lib/marketplace/dates';
import styles from '../toko.module.css';

interface Product { id:string; name:string; available:number;reserved:number;low:boolean;minimum:number;coveredDays:number;historyKnown:boolean;averageDays:number;sold:number;average:number;active:boolean;target:number;recommendation:number }
interface Material { id:string; name:string; stock:number;unit:string }
interface Vendor { id:string; name:string }
interface Purchase { id:string; materialName:string; vendorName:string; quantity:number;unit:string;total:number;status:string;purchasedAt?:number;reference?:string|null;receivedAt?:number }
interface Movement { id:string; name:string;action:string;delta:number;reservedDelta?:number;createdAt:number;reason?:string;source_id?:string }
interface Status {targetDays:number;salesWindow:{start:number;end:number};products:Product[];materials:Material[];vendors:Vendor[];purchases:Purchase[];movements:Movement[]}

const movementLabels: Record<string,string> = {
  initial:'Stok awal',adjusted:'Penyesuaian',order_reserved:'Dicadangkan untuk pesanan',
  order_completed:'Pesanan selesai',order_released:'Cadangan dilepas',purchase_received:'Pembelian diterima',
};

const day = (time: number) => new Date(time).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'});
const decimal = (value: number) => value.toLocaleString('id-ID',{maximumFractionDigits:2});

function Inventory() {
  const [lowOnly,setLowOnly] = useState(useSearchParams().get('stok') === 'menipis');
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
      void submit({action:'purchase',materialId:fields.get('material'),vendorId:fields.get('vendor'),quantity:Number(fields.get('quantity')),unitCost:Number(fields.get('unitCost')),
        purchasedAt:fields.get('purchasedAt'),reference:fields.get('reference')},()=>form.reset());
    }
  }

  const products = data?.products.filter(product=>!lowOnly || (product.active && product.low)) ?? [];
  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Inventaris</h1></header>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {note && <p role="status" className={styles.notice}>{note}</p>}
    {!data && !error && <p>Memuat inventaris…</p>}
    {data && <div className={styles.stack}>
      <section className={styles.tableWrap}><div className={styles.tableHead}><div className={styles.cardHead}><h2>Stok produk</h2>
        <label className={styles.period}>Target hari stok<select value={days} onChange={event=>setDays(Number(event.target.value))}>
          {[3,7,14,21,30].map(value=><option key={value}>{value}</option>)}
        </select></label></div>
        <p>Dasar estimasi: penjualan selesai {day(data.salesWindow.start)} – {day(data.salesWindow.end - 1)} (14 hari kalender terakhir, WIB, tanpa hari ini).
          Rata-rata = terjual ÷ hari histori. Target = rata-rata × {data.targetDays} hari. Tambah = target − stok tersedia. Angka ini perkiraan, bukan kepastian penjualan.</p>
        <label className={styles.check}><input type="checkbox" checked={lowOnly} onChange={event=>setLowOnly(event.target.checked)}/>Hanya produk aktif yang stoknya menipis</label></div>
        {products.length ? <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Produk</th><th>Tersedia</th><th>Dicadangkan</th><th>Minimum</th><th>Target</th><th>Tambah</th></tr></thead>
          <tbody>{products.map(product=><tr key={product.id}>
          <td><div><strong>{product.name}</strong> {product.low && <span className={styles.tag} data-tone="warn">Stok menipis</span>}
            <p>Terjual {product.sold} unit · rata-rata {decimal(product.average)} unit/hari{product.averageDays > 0 && ` (dibagi ${product.averageDays} hari)`}</p>
            {product.coveredDays < 14 && <p>Estimasi awal: {!product.historyKnown ? 'awal pencatatan stok tidak diketahui' : product.coveredDays ? `histori baru ${product.coveredDays} dari 14 hari` : 'stok baru mulai dicatat hari ini'}.</p>}</div></td>
          <td data-label="Tersedia" className={styles.num}>{product.available}</td><td data-label="Dicadangkan" className={styles.num}>{product.reserved}</td><td data-label="Minimum" className={styles.num}>{product.minimum}</td>
          <td data-label="Target" className={styles.num}>{product.target} unit</td><td data-label="Tambah" className={styles.num}>{product.recommendation} unit</td>
        </tr>)}</tbody></table></div> : <p className={styles.empty}>{lowOnly ? 'Tidak ada produk aktif yang stoknya menipis.' : 'Belum ada produk.'}</p>}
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
        {!data.vendors.length && <Link className={styles.link} href="/toko/kontak">Tambahkan vendor di Kontak</Link>}
        <div className={styles.columns}>
          <label>Bahan<select name="material" defaultValue="" required><option value="">Pilih bahan</option>{data.materials.map(item=><option value={item.id} key={item.id}>{item.name} ({item.unit})</option>)}</select></label>
          <label>Vendor<select name="vendor" defaultValue="" required><option value="">Pilih vendor</option>{data.vendors.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Jumlah<input name="quantity" required type="number" min=".001" step=".001"/></label>
          <label>Harga satuan (Rp)<input name="unitCost" required type="number" min={1} step={1}/></label>
          <label>Tanggal pembelian (WIB)<input name="purchasedAt" required type="date" min="2020-01-01" max={jakartaDate(data.salesWindow.end)} defaultValue={jakartaDate(data.salesWindow.end)}/></label>
          <label>Nomor nota atau keterangan (opsional)<input name="reference" maxLength={200}/></label>
        </div>
        <button className={styles.primaryBtn} disabled={busy || !data.materials.length || !data.vendors.length}>Catat pembelian</button>
      </form>
      <section className={styles.tableWrap}><div className={styles.tableHead}><h2>Riwayat pembelian</h2></div>
        {data.purchases.length > 0 && <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Pembelian</th><th>Jumlah</th><th>Total</th><th>Status</th><th><span aria-hidden>Aksi</span></th></tr></thead>
          <tbody>{data.purchases.map(item=><tr key={item.id}><td><div><strong>{item.materialName} · #{item.id.slice(0,8)}</strong><p>{item.vendorName}</p>
          {item.purchasedAt !== undefined && <p>Dibeli {day(item.purchasedAt)}{item.receivedAt ? ` · Diterima ${day(item.receivedAt)}` : ''}</p>}
          {item.reference && <p>Ref. {item.reference}</p>}</div></td>
          <td data-label="Jumlah" className={styles.num}>{item.quantity} {item.unit}</td><td data-label="Total" className={styles.num}>{money(item.total)}</td>
          <td data-label="Status"><span className={styles.tag} data-tone={item.status==='menunggu' ? 'act' : undefined}>{item.status}</span></td>
          <td>{item.status==='menunggu' && <button type="button" className={styles.ghostBtn} disabled={busy} onClick={()=>void submit({action:'receive',id:item.id})}>Terima bahan</button>}</td>
        </tr>)}</tbody></table></div>}
        {!data.purchases.length && <p className={styles.empty}>Belum ada pembelian.</p>}
      </section>
      <section className={styles.tableWrap}><div className={styles.tableHead}><h2>Mutasi stok terbaru</h2></div>
        {data.movements.length > 0 && <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Barang</th><th>Jenis</th><th>Perubahan</th><th>Cadangan</th></tr></thead>
          <tbody>{data.movements.map(item=><tr key={item.id}>
          <td><div><strong>{item.name}</strong><p>{new Date(item.createdAt).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}</p>
            {item.reason && <p>{item.reason}</p>}
            {item.source_id && (item.action.startsWith('order_')
              ? <Link className={styles.link} href={`/toko/penjualan?id=${encodeURIComponent(item.source_id)}`}>Pesanan #{item.source_id.slice(0,8)}</Link>
              : <p>Pembelian #{item.source_id.slice(0,8)}</p>)}</div></td>
          <td data-label="Jenis"><span className={styles.tag}>{movementLabels[item.action] ?? item.action.replaceAll('_',' ')}</span></td>
          <td data-label="Perubahan" className={styles.num}>{item.delta}</td><td data-label="Cadangan" className={styles.num}>{item.reservedDelta || '–'}</td>
        </tr>)}</tbody></table></div>}
        {!data.movements.length && <p className={styles.empty}>Belum ada mutasi stok.</p>}
      </section>
    </div>}
  </main>;
}

export default function InventoryPage() {
  return <Suspense fallback={<p>Memuat inventaris…</p>}><Inventory/></Suspense>;
}
