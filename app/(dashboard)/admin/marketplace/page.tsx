'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { adminMarketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import type { DriverListing } from '@/lib/marketplace/ojek';
import styles from './marketplace.module.css';

interface Metrics {
  activeSellers:number;applications:number;orders:number;gmv:number;cancelled:number;
  trend:{date:string;orders:number;cancelled:number;gmv:number}[];
}
const initial: Omit<DriverListing,'id'> = {name:'',description:'',hours:'',phone:'',active:true};

export default function AdminMarketplace() {
  const [days,setDays] = useState(30);
  const [metrics,setMetrics] = useState<Metrics|null>(null);
  const [listings,setListings] = useState<DriverListing[]>([]);
  const [form,setForm] = useState<Omit<DriverListing,'id'> & {id?:string}>(initial);
  const [error,setError] = useState('');
  const [metricsError,setMetricsError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    let active=true;
    adminMarketplaceRequest<Metrics>(`metrics?days=${days}`).then(data=>{if(active)setMetrics(data);})
      .catch(error=>{if(active)setMetricsError(error.message);});
    return ()=>{active=false;};
  },[days]);
  useEffect(()=>{
    let active=true;
    adminMarketplaceRequest<{listings:DriverListing[]}>('ojek').then(data=>{if(active)setListings(data.listings);})
      .catch(error=>{if(active)setError(error.message);});
    return ()=>{active=false;};
  },[]);

  async function run(action:()=>Promise<void>) {
    setBusy(true);setError('');setNotice('');
    try {
      await action();
      setListings((await adminMarketplaceRequest<{listings:DriverListing[]}>('ojek')).listings);
      setForm(initial);setNotice('Direktori diperbarui.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Perubahan gagal.'); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    void run(async()=>{await adminMarketplaceRequest('ojek','POST',form);});
  }
  const count = Math.max(1,...(metrics?.trend.map(day=>day.orders) ?? []));
  return <main className={styles.wrapper}>
    <h1>Marketplace</h1>
    <section className={styles.panel}>
      <h2>Metrik agregat</h2>
      <label>Periode<select value={days} onChange={event=>{setDays(Number(event.target.value));setMetrics(null);setMetricsError('');}}>
        {[7,30,90].map(value=><option key={value} value={value}>{value} hari</option>)}
      </select></label>
      {metricsError && <p role="alert">{metricsError}</p>}
      {!metrics && !metricsError && <p>Memuat metrik…</p>}
      {metrics && <>
        <div className={styles.metrics}>
          {[
            ['Seller aktif',metrics.activeSellers],['Pengajuan',metrics.applications],['Pesanan',metrics.orders],
            ['GMV produk',money(metrics.gmv)],['Batal atau kedaluwarsa',metrics.cancelled],
          ].map(([label,value])=><div key={label}><p>{label}</p><strong>{value}</strong></div>)}
        </div>
        <p>GMV menghitung nilai produk pesanan lunas setelah promo, di luar ongkir dan pesanan batal.</p>
        <h3>Tren pesanan harian</h3>
        <div className={styles.trend}>{metrics.trend.map(day=><div key={day.date} title={`${day.date}: ${day.orders} pesanan, ${day.cancelled} batal, GMV ${money(day.gmv)}`}
          style={{height:`${Math.max(3,day.orders/count*100)}%`}} />)}</div>
        <details><summary>Rincian harian</summary>{metrics.trend.map(day=><p key={day.date}>{day.date} · {day.orders} pesanan · {day.cancelled} batal · {money(day.gmv)}</p>)}</details>
      </>}
    </section>
    <section className={styles.panel}>
      <h2>Direktori Ojek</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {listings.map(driver=><div className={styles.row} key={driver.id}>
        <div><strong>{driver.name}</strong><p>{driver.hours} · {driver.active ? 'Aktif' : 'Nonaktif'}</p></div>
        <button disabled={busy} onClick={()=>setForm(driver)}>Edit</button>
        <button disabled={busy} onClick={()=>{
          if (window.confirm(`Hapus kontak Ojek ${driver.name}?`)) void run(async()=>{await adminMarketplaceRequest(`ojek?id=${encodeURIComponent(driver.id)}`,'DELETE');});
        }}>Hapus</button>
      </div>)}
      <form onSubmit={save} className={styles.form}>
        <h3>{form.id ? 'Edit kontak Ojek' : 'Tambah kontak Ojek'}</h3>
        <label>Nama<input required value={form.name} maxLength={100} onChange={event=>setForm({...form,name:event.target.value})}/></label>
        <label>Deskripsi<textarea required value={form.description} maxLength={400} onChange={event=>setForm({...form,description:event.target.value})}/></label>
        <label>Jam operasional<input required value={form.hours} maxLength={100} onChange={event=>setForm({...form,hours:event.target.value})}/></label>
        <label>WhatsApp<input required type="tel" value={form.phone} maxLength={20} onChange={event=>setForm({...form,phone:event.target.value})}/></label>
        <label className={styles.check}><input type="checkbox" checked={form.active} onChange={event=>setForm({...form,active:event.target.checked})}/>Tampilkan di direktori</label>
        <button disabled={busy} type="submit">Simpan</button>
        {form.id && <button type="button" onClick={()=>setForm(initial)}>Batal edit</button>}
      </form>
    </section>
  </main>;
}
