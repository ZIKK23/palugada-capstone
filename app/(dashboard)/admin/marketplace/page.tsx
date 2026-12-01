'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { adminMarketplaceRequest } from '@/lib/marketplace/client';
import { DEFAULT_OJEK_HOURS, formatOjekHours, OJEK_DAYS, parseOjekHours, type DriverListing, type OjekHours } from '@/lib/marketplace/ojek';
import { Bike, Check, CircleCheck, Eye, EyeOff, MessageCircle, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import styles from './marketplace.module.css';

const shortDate = (date?: string) => date ? new Date(`${date}T00:00:00`).toLocaleDateString('id-ID',{day:'numeric',month:'short'}) : '';

interface Metrics {
  active:number;hidden:number;clicks:number;visitors:number;
  top:{id:string;name:string;clicks:number}[];
  trend:{date:string;clicks:number}[];
}
type DriverForm = Omit<DriverListing,'id'> & {id?:string};
const initial: DriverForm = {name:'',description:'',hours:formatOjekHours(DEFAULT_OJEK_HOURS),phone:'',active:true};

export default function AdminOjek() {
  const [days,setDays] = useState(30);
  const [metrics,setMetrics] = useState<Metrics|null>(null);
  const [listings,setListings] = useState<DriverListing[]>([]);
  const [form,setForm] = useState<DriverForm>(initial);
  const [editing,setEditing] = useState(false);
  const [remove,setRemove] = useState<DriverListing|null>(null);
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

  // Pop-up tertutup hanya bila simpan/hapus berhasil; saat gagal, isian dan pesan error tetap di pop-up.
  async function run(action:()=>Promise<void>, message:string) {
    setBusy(true);setError('');setNotice('');
    try {
      await action();
      setListings((await adminMarketplaceRequest<{listings:DriverListing[]}>('ojek')).listings);
      setEditing(false);setRemove(null);setForm(initial);setNotice(message);
    } catch (error) { setError(error instanceof Error ? error.message : 'Perubahan gagal.'); }
    finally { setBusy(false); }
  }
  const openForm = (value: DriverForm) => { setForm(value);setError('');setNotice('');setEditing(true); };
  const closeModal = () => { setEditing(false);setRemove(null);setError(''); };
  const modalOpen = editing || remove !== null;
  useEffect(()=>{
    if (!modalOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key==='Escape' && !busy) { setEditing(false);setRemove(null);setError(''); } };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[modalOpen,busy]);
  useEffect(()=>{
    if (!notice) return;
    const timer = window.setTimeout(()=>setNotice(''),3000);
    return ()=>window.clearTimeout(timer);
  },[notice]);

  // Jam disimpan sebagai teks; data lama yang tidak terbaca ditampilkan dan diganti saat disimpan.
  const hours = parseOjekHours(form.hours);
  const shownHours = hours ?? DEFAULT_OJEK_HOURS;
  const setHours = (patch: Partial<OjekHours>) => setForm({...form,hours:formatOjekHours({...shownHours,...patch})});
  function save(event: FormEvent) {
    event.preventDefault();
    if (!shownHours.days.length) { setError('Pilih minimal satu hari operasional.'); return; }
    if (!shownHours.allDay && shownHours.open === shownHours.close) { setError('Jam buka dan jam tutup tidak boleh sama. Pilih Buka 24 jam bila tidak pernah tutup.'); return; }
    void run(async()=>{await adminMarketplaceRequest('ojek','POST',{...form,hours:formatOjekHours(shownHours)});},
      form.id ? 'Kontak Ojek diperbarui.' : 'Kontak Ojek ditambahkan.');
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

    <section className={styles.panel} aria-labelledby="ojek-directory">
      <header className={styles.summaryHead}>
        <div><h2 id="ojek-directory">Direktori Ojek</h2><p className={styles.muted}>{listings.length} kontak pengemudi</p></div>
        <button type="button" className={styles.primary} disabled={busy} onClick={()=>openForm(initial)}>
          <Plus size={16} aria-hidden/> Tambah Ojek
        </button>
      </header>
      {error && !modalOpen && <p role="alert" className={styles.alert}>{error}</p>}
      {listings.length === 0
        ? <p className={styles.empty}><Bike size={20} aria-hidden/>Belum ada kontak Ojek</p>
        : <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead><tr><th>Nama</th><th>Jam operasional</th><th>WhatsApp</th><th>Status</th><th><span className={styles.srOnly}>Aksi</span></th></tr></thead>
            <tbody>{listings.map(driver=><tr key={driver.id}>
              <td><strong>{driver.name}</strong><span className={styles.desc}>{driver.description}</span></td>
              <td>{driver.hours}</td>
              <td className={styles.mono}>{driver.phone}</td>
              <td><span className={driver.active ? styles.tagOn : styles.tagOff}>{driver.active ? 'Aktif' : 'Nonaktif'}</span></td>
              <td><div className={styles.actions}>
                <button type="button" className={styles.iconBtn} disabled={busy} aria-label={`Edit ${driver.name}`} title="Edit"
                  onClick={()=>openForm(driver)}><Pencil size={16} aria-hidden/></button>
                <button type="button" className={`${styles.iconBtn} ${styles.iconDanger}`} disabled={busy} aria-label={`Hapus ${driver.name}`} title="Hapus"
                  onClick={()=>{setError('');setRemove(driver);}}><Trash2 size={16} aria-hidden/></button>
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>

    {editing && <div className={styles.backdrop} onClick={()=>!busy && closeModal()}>
      <form onSubmit={save} className={`${styles.modal} ${styles.form}`} role="dialog" aria-modal="true" aria-labelledby="ojek-form-title"
        onClick={event=>event.stopPropagation()}>
        <header className={styles.modalHead}>
          <h2 id="ojek-form-title">{form.id ? 'Edit Ojek' : 'Tambah Ojek'}</h2>
          <button type="button" className={styles.iconBtn} aria-label="Tutup" disabled={busy} onClick={closeModal}><X size={18} aria-hidden/></button>
        </header>
        <div className={styles.modalBody}>
          {error && <p role="alert" className={styles.alert}>{error}</p>}
          <label>Nama<input required autoFocus value={form.name} maxLength={100} onChange={event=>setForm({...form,name:event.target.value})}/></label>
          <label>Deskripsi<textarea required rows={3} value={form.description} maxLength={400} onChange={event=>setForm({...form,description:event.target.value})}/></label>
          <label>WhatsApp<input required type="tel" value={form.phone} maxLength={20} placeholder="08xxxxxxxxxx" onChange={event=>setForm({...form,phone:event.target.value})}/></label>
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
          <label className={styles.check}><input type="checkbox" checked={form.active} onChange={event=>setForm({...form,active:event.target.checked})}/>Tampilkan di direktori</label>
        </div>
        <footer className={styles.modalFoot}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={closeModal}>Batal</button>
          <button type="submit" className={styles.primary} disabled={busy}><Check size={16} aria-hidden/> {busy ? 'Menyimpan…' : 'Simpan'}</button>
        </footer>
      </form>
    </div>}

    {remove && <div className={styles.backdrop} onClick={()=>!busy && closeModal()}>
      <div className={`${styles.modal} ${styles.confirm}`} role="alertdialog" aria-modal="true" aria-labelledby="ojek-remove-title"
        onClick={event=>event.stopPropagation()}>
        <div className={styles.modalBody}>
          <h2 id="ojek-remove-title">Hapus kontak &ldquo;{remove.name}&rdquo;?</h2>
          <p className={styles.muted}>Kontak hilang dari direktori Ojek dan tidak bisa dikembalikan. Bila hanya ingin menyembunyikannya, pilih Edit lalu matikan &ldquo;Tampilkan di direktori&rdquo;.</p>
          {error && <p role="alert" className={styles.alert}>{error}</p>}
        </div>
        <footer className={styles.modalFoot}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={closeModal}>Batal</button>
          <button type="button" className={styles.danger} disabled={busy} onClick={()=>{
            const target = remove;
            void run(async()=>{await adminMarketplaceRequest(`ojek?id=${encodeURIComponent(target.id)}`,'DELETE');},'Kontak Ojek dihapus.');
          }}><Trash2 size={16} aria-hidden/> {busy ? 'Menghapus…' : 'Hapus'}</button>
        </footer>
      </div>
    </div>}

    {notice && <p role="status" className={styles.toast}><CircleCheck size={16} aria-hidden/> {notice}</p>}
  </main>;
}
