'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import type { Promotion } from '@/lib/marketplace/promotions';
import styles from '../toko.module.css';

interface Data {
  promotions: Promotion[];
  products: {id:string;name:string}[];
}
interface Form {
  id?: string; name: string; type: Promotion['type']; amount: number;
  starts: string; ends: string; active: boolean; productIds: string[];
}
const initial: Form = {name:'',type:'fixed',amount:0,starts:'',ends:'',active:true,productIds:[]};
const localDateTime = (time: number) => new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0,16);

const period = (time: number) => new Date(time).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'});

export default function SellerPromos() {
  const [data,setData] = useState<Data | null>(null);
  const [form,setForm] = useState<Form>(initial);
  const [error,setError] = useState('');
  const [saved,setSaved] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=> {
    let active = true;
    marketplaceRequest<Data>('seller-promos').then(result=>{if(active)setData(result);}).catch(error=>{if(active)setError(error.message);});
    return ()=>{active=false;};
  },[]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const {starts,ends,...payload} = form;
      await marketplaceRequest('seller-promos','POST',{...payload,startsAt:new Date(starts).getTime(),endsAt:new Date(ends).getTime()});
      setData(await marketplaceRequest<Data>('seller-promos'));
      setForm(initial);
      setSaved('Promo disimpan.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Promo gagal disimpan.'); }
    finally { setBusy(false); }
  }

  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Promo Toko</h1></header>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {saved && <p role="status" className={styles.notice}>{saved}</p>}
    <div className={styles.split}>
      <section className={styles.tableWrap} aria-label="Daftar promo">
        {!data && !error && <p role="status" className={styles.empty}>Memuat promo…</p>}
        {data?.promotions.length === 0 && <p className={styles.empty}>Belum ada promo.</p>}
        {data && data.promotions.length > 0 && <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Promo</th><th>Potongan</th><th>Status</th><th><span aria-hidden>Aksi</span></th></tr></thead>
          <tbody>{data.promotions.map(promo => <tr key={promo.id} data-selected={promo.id === form.id}>
            <td><div><strong>{promo.name}</strong><p>{period(promo.startsAt)} – {period(promo.endsAt)}</p>
              <p>{data.products.filter(product=>promo.productIds.includes(product.id)).map(product=>product.name).join(', ')}</p></div></td>
            <td data-label="Potongan" className={styles.num}>{promo.type==='percent' ? `${promo.amount}%` : money(promo.amount)}</td>
            <td data-label="Status"><span className={styles.tag} data-tone={promo.active ? undefined : 'off'}>{promo.active ? 'Aktif sesuai periode' : 'Nonaktif'}</span></td>
            <td><button type="button" className={styles.ghostBtn} aria-label={`Edit ${promo.name}`} onClick={()=>setForm({...promo,starts:localDateTime(promo.startsAt),ends:localDateTime(promo.endsAt)})}>Edit</button></td>
          </tr>)}</tbody>
        </table></div>}
      </section>
      {data && <form className={styles.panel} onSubmit={event=>void submit(event)}>
        <h2>{form.id ? 'Edit promo' : 'Tambah promo'}</h2>
        <fieldset disabled={busy} className={styles.fields}>
          <label>Nama promo<input value={form.name} required minLength={3} maxLength={100} onChange={event=>setForm({...form,name:event.target.value})}/></label>
          <label>Jenis potongan<select value={form.type} onChange={event=>setForm({...form,type:event.target.value as Promotion['type']})}><option value="fixed">Nominal (Rp)</option><option value="percent">Persentase (%)</option></select></label>
          <label>Nilai potongan<input type="number" min={1} max={form.type==='percent'?100:1e12} value={form.amount} required onChange={event=>setForm({...form,amount:Number(event.target.value)})}/></label>
          <label>Mulai<input type="datetime-local" required value={form.starts} onChange={event=>setForm({...form,starts:event.target.value})}/></label>
          <label>Berakhir<input type="datetime-local" required value={form.ends} onChange={event=>setForm({...form,ends:event.target.value})}/></label>
          <label className={styles.check}><input type="checkbox" checked={form.active} onChange={event=>setForm({...form,active:event.target.checked})}/> Aktifkan promo selama periode ini</label>
          <p>Pilih produk yang mendapat potongan.</p>
          {data.products.map(product=><label className={styles.check} key={product.id}>
            <input type="checkbox" checked={form.productIds.includes(product.id)} onChange={event=>setForm({...form,productIds:event.target.checked?[...form.productIds,product.id]:form.productIds.filter(id=>id!==product.id)})}/>{product.name}
          </label>)}
          <button type="submit" className={styles.primaryBtn} disabled={!form.productIds.length}>Simpan</button>
          {form.id && <button type="button" className={styles.ghostBtn} onClick={()=>setForm(initial)}>Batal edit</button>}
        </fieldset>
      </form>}
    </div>
  </main>;
}
