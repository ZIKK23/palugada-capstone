'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { adminMarketplaceRequest } from '@/lib/marketplace/client';
import { DEFAULT_OJEK_HOURS, formatOjekHours, OJEK_DAYS, parseOjekHours, type DriverListing, type OjekHours } from '@/lib/marketplace/ojek';
import { Eye, EyeOff, MessageCircle, Users } from 'lucide-react';
import styles from './marketplace.module.css';

const shortDate = (date?: string) => date ? new Date(`${date}T00:00:00`).toLocaleDateString('id-ID',{day:'numeric',month:'short'}) : '';

interface Metrics {
  active:number;hidden:number;clicks:number;visitors:number;
  top:{id:string;name:string;clicks:number}[];
  trend:{date:string;clicks:number}[];
}
const initial: Omit<DriverListing,'id'> = {name:'',description:'',hours:formatOjekHours(DEFAULT_OJEK_HOURS),phone:'',active:true};

export default function AdminOjek() {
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
  // Jam disimpan sebagai teks; data lama yang tidak terbaca ditampilkan dan diganti saat disimpan.
  const hours = parseOjekHours(form.hours);
  const shownHours = hours ?? DEFAULT_OJEK_HOURS;
  const setHours = (patch: Partial<OjekHours>) => setForm({...form,hours:formatOjekHours({...shownHours,...patch})});
  function save(event: FormEvent) {
    event.preventDefault();
    if (!shownHours.days.length) { setError('Pilih minimal satu hari operasional.'); return; }
    if (!shownHours.allDay && shownHours.open === shownHours.close) { setError('Jam buka dan jam tutup tidak boleh sama. Pilih Buka 24 jam bila tidak pernah tutup.'); return; }
    void run(async()=>{await adminMarketplaceRequest('ojek','POST',{...form,hours:formatOjekHours(shownHours)});});
  }
  const count = Math.max(1,...(metrics?.trend.map(day=>day.clicks) ?? []));
  return <main className={styles.wrapper}>
    <h1>Ojek</h1>
    <section className={styles.panel} aria-labelledby="ojek-summary">
      <header className={styles.summaryHead}>
        <div><h2 id="ojek-summary">Ringkasan</h2><p className={styles.muted}>Dari klik tombol Chat pengemudi</p></div>
        <div className={styles.period} role="group" aria-label="Periode">
          {[7,30,90].map(value=><button key={value} type="button" aria-pressed={days===value}
            onClick={()=>{if(value===days)return;setDays(value);setMetrics(null);setMetricsError('');}}>{value} hari</button>)}
        </div>
      </header>
      {metricsError && <p role="alert">{metricsError}</p>}
      {!metrics && !metricsError && <p className={styles.muted} role="status">Memuat…</p>}
      {metrics && <>
        <div className={styles.metrics}>
          {([
            [MessageCircle,'Klik chat',metrics.clicks,true],[Users,'Penumpang',metrics.visitors,true],
            [Eye,'Tampil',metrics.active,false],[EyeOff,'Disembunyikan',metrics.hidden,false],
          ] as const).map(([Icon,label,value,highlight])=><div key={label} className={highlight ? styles.highlight : undefined}>
            <Icon size={18} aria-hidden/><strong>{value.toLocaleString('id-ID')}</strong><span>{label}</span>
          </div>)}
        </div>
        {!metrics.clicks ? <p className={styles.empty}><MessageCircle size={20} aria-hidden/>Belum ada klik chat dalam {days} hari terakhir</p>
        : <div className={styles.charts}>
          <div>
            <h3>Klik per hari</h3>
            <div className={styles.trend} role="img" aria-label={`${metrics.clicks} klik dalam ${days} hari`}>
              {metrics.trend.map(day=><div key={day.date} title={`${day.date}: ${day.clicks} klik`} style={{height:`${Math.max(3,day.clicks/count*100)}%`}}/>)}
            </div>
            <div className={styles.axis}><span>{shortDate(metrics.trend[0]?.date)}</span><span>{shortDate(metrics.trend.at(-1)?.date)}</span></div>
          </div>
          <div>
            <h3>Paling dihubungi</h3>
            <ol className={styles.top}>{metrics.top.map(driver=><li key={driver.id}>
              <span>{driver.name}</span><strong>{driver.clicks.toLocaleString('id-ID')}</strong>
              <i style={{width:`${driver.clicks/metrics.top[0].clicks*100}%`}} aria-hidden/>
            </li>)}</ol>
          </div>
        </div>}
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
        <fieldset className={styles.hours}>
          <legend>Jam operasional</legend>
          {!hours && <p>Tersimpan sebelumnya: “{form.hours}”. Pilih ulang jamnya lalu simpan.</p>}
          <label className={styles.check}><input type="checkbox" checked={shownHours.allDay} onChange={event=>setHours({allDay:event.target.checked})}/>Buka 24 jam</label>
          {!shownHours.allDay && <div className={styles.hoursRow}>
            <label>Buka<input type="time" required value={shownHours.open} onChange={event=>event.target.value && setHours({open:event.target.value})}/></label>
            <label>Tutup<input type="time" required value={shownHours.close} onChange={event=>event.target.value && setHours({close:event.target.value})}/></label>
          </div>}
          <div className={styles.dayGroup} role="group" aria-label="Hari operasional">
            <span className={styles.dayLabel}>Hari <small>(boleh lebih dari satu)</small></span>
            <div className={styles.days}>
              {OJEK_DAYS.map((day,index)=><label key={day} className={styles.day}>
                <input type="checkbox" className={styles.dayInput} checked={shownHours.days.includes(index)} onChange={event=>setHours({days:event.target.checked
                  ? [...shownHours.days,index].sort((a,b)=>a-b) : shownHours.days.filter(value=>value!==index)})}/>
                <span className={styles.dayDot} aria-hidden/>
                <span>{day}</span>
              </label>)}
            </div>
            <div className={styles.dayShortcuts}>
              <span>Pilih cepat:</span>
              <button type="button" onClick={()=>setHours({days:[0,1,2,3,4,5,6]})}>Setiap hari</button>
              <button type="button" onClick={()=>setHours({days:[0,1,2,3,4]})}>Senin–Jumat</button>
              <button type="button" onClick={()=>setHours({days:[5,6]})}>Akhir pekan</button>
            </div>
          </div>
          <small>Tampil di halaman Ojek: {formatOjekHours(shownHours)}</small>
        </fieldset>
        <label>WhatsApp<input required type="tel" value={form.phone} maxLength={20} onChange={event=>setForm({...form,phone:event.target.value})}/></label>
        <label className={styles.check}><input type="checkbox" checked={form.active} onChange={event=>setForm({...form,active:event.target.checked})}/>Tampilkan di direktori</label>
        <button disabled={busy} type="submit">Simpan</button>
        {form.id && <button type="button" onClick={()=>setForm(initial)}>Batal edit</button>}
      </form>
    </section>
  </main>;
}
