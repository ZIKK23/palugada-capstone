'use client';
import Link from 'next/link';
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import { jakartaDate } from '@/lib/marketplace/dates';
import styles from './toko.module.css';

interface TrendDay { date: string; income: number; expenses: number; revenue: number }
interface Summary {
  start: string; end: string; newOrders: number; activeOrders: number; activeProducts: number; lowStock: number;
  ledger: { totals: { income: number; expenses: number; revenue: number }; trend: TrendDay[] } | null;
}

const DAY = 86_400_000;
const format = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00+07:00`).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',...options});
const dayLabel = (date: string) => format(date,{year:'numeric'});
const compact = new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1});

/** Jarak garis bantu yang bulat, paling banyak empat garis di atas nol. */
function tickStep(max: number) {
  const power = 10 ** Math.floor(Math.log10(max / 4));
  return [1,2,2.5,5,10].map(factor => factor * power).find(step => step * 4 >= max) ?? max;
}

/** Tren satu seri: pendapatan pesanan selesai per hari. */
const SalesTrend = ({ trend }: { trend: TrendDay[] }) => {
  const [selected,setSelected] = useState<number | null>(null);
  const last = trend.length - 1;
  const peak = trend.reduce((best,day,index)=>day.revenue > trend[best].revenue ? index : best,0);
  const max = trend[peak].revenue;
  const index = Math.min(selected ?? peak,last);
  function move(event: KeyboardEvent) {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    setSelected(Math.max(0,Math.min(last,index + step)));
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setSelected(Math.max(0,Math.min(last,Math.round((event.clientX - box.left) / box.width * last))));
  }
  const step = max > 0 ? tickStep(max) : 1;
  const ticks = Array.from({length:Math.ceil(max / step) + 1},(_,tick)=>tick * step);
  const top = ticks[ticks.length - 1] || 1;
  const x = (position: number) => last ? position / last * 100 : 50;
  const y = (value: number) => 100 - value / top * 100;
  const line = trend.map((day,position)=>`${position ? 'L' : 'M'}${x(position)} ${y(day.revenue)}`).join(' ');
  const axis = [...new Set([0,.25,.5,.75,1].map(part=>Math.round(part * last)))];

  return <>
    {max <= 0 ? <p>Belum ada pesanan selesai dalam periode ini.</p> : <>
      <p role="status"><strong>{money(trend[index].revenue)}</strong> · {dayLabel(trend[index].date)}{selected === null && ' (tertinggi)'}</p>
      <div className={styles.trend}>
        <div className={styles.trendScale} aria-hidden>{ticks.map(tick=><span key={tick} style={{bottom:`${100 - y(tick)}%`}}>{compact.format(tick)}</span>)}</div>
        <div className={styles.trendPlot} role="group" tabIndex={0} onKeyDown={move} onPointerDown={point} onPointerMove={point} onPointerLeave={event=>{if(event.pointerType==='mouse')setSelected(null);}} onBlur={()=>setSelected(null)}
          aria-label={`Tren penjualan ${dayLabel(trend[0].date)} sampai ${dayLabel(trend[last].date)}. Pakai panah kiri dan kanan untuk membaca tiap hari.`}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <defs><linearGradient id="tren-toko" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#05472B" stopOpacity=".25"/><stop offset="100%" stopColor="#05472B" stopOpacity="0"/></linearGradient></defs>
            {ticks.map(tick=><line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)}/>)}
            <path d={`${line} L100 100 L0 100 Z`} fill="url(#tren-toko)"/>
            <path d={line} fill="none" stroke="#05472B" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
          </svg>
          <span className={styles.trendCursor} style={{left:`${x(index)}%`}} aria-hidden/>
          <span className={styles.trendDot} style={{left:`${x(index)}%`,top:`${y(trend[index].revenue)}%`}} aria-hidden/>
        </div>
        <div className={styles.trendAxis} aria-hidden>{axis.map(position=><span key={position}>{format(trend[position].date,{})}</span>)}</div>
      </div>
    </>}
    {trend.some(day=>day.revenue || day.income || day.expenses) && <details><summary className={styles.summary}>Rincian harian</summary>
      {trend.filter(day=>day.revenue || day.income || day.expenses).map(day=><p key={day.date}>{dayLabel(day.date)} · Penjualan {money(day.revenue)} · Masuk {money(day.income)} · Keluar {money(day.expenses)}</p>)}
    </details>}
  </>;
};

/** Ringkasan toko; semua angka berasal dari sumber yang sama dengan buku besar. */
const ShopSummary = () => {
  const [days,setDays] = useState(30);
  const [data,setData] = useState<Summary | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  useEffect(()=>{
    let active = true;
    const now = Date.now();
    const range = new URLSearchParams({start:jakartaDate(now - (days - 1) * DAY),end:jakartaDate(now)});
    marketplaceRequest<Summary>(`seller-summary?${range}`)
      .then(result=>{if(active){setData(result);setError('');}})
      .catch(error=>{if(active){setData(null);setError(error.message);}})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[days]);
  const ledger = data ? `/toko/keuangan?start=${data.start}&end=${data.end}` : '/toko/keuangan';
  const stats = data ? [
    { href:'/toko/penjualan?status=menunggu', label:'Pesanan baru', value:data.newOrders, note:'Menunggu diproses' },
    { href:'/toko/penjualan?status=aktif', label:'Pesanan aktif', value:data.activeOrders, note:'Baru sampai diantar' },
    { href:'/toko?tab=produk', label:'Produk aktif', value:data.activeProducts, note:'Tampil di katalog' },
    { href:'/toko/inventaris?stok=menipis', label:'Stok menipis', value:data.lowStock, note:data.lowStock ? 'Perlu ditambah' : 'Stok aman', warn:data.lowStock > 0 },
  ] : [];
  const totals = data?.ledger?.totals;
  const cash = totals ? [
    { label:'Pemasukan (kas masuk)', value:totals.income },
    { label:'Pengeluaran (kas keluar)', value:totals.expenses },
    { label:'Penjualan selesai', value:totals.revenue },
  ] : [];
  const widest = Math.max(1,...cash.map(item=>item.value));

  return <>
    <header className={styles.workspaceHead}>
      <h1 className={styles.title}>Ringkasan Toko</h1>
      <label className={styles.period}>Periode<select value={days} onChange={event=>{setLoading(true);setDays(Number(event.target.value));}}>
        {[7,30,90].map(value=><option key={value} value={value}>{value} hari terakhir</option>)}
      </select></label>
    </header>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {!data && loading && <p role="status">Memuat ringkasan…</p>}
    {data && <div className={styles.stack} aria-busy={loading} style={{opacity:loading ? .6 : 1}}>
      <div className={styles.statGrid}>{stats.map(item=><Link key={item.label} className={styles.statCard} href={item.href} data-tone={item.warn ? 'warn' : undefined}>
        <span className={styles.scLabel}>{item.label}</span><span className={styles.scValue}>{item.value.toLocaleString('id-ID')}</span><span className={styles.scNote}>{item.note}</span>
      </Link>)}</div>
      {!data.ledger && <p role="alert" className={styles.notice}>Jurnal {dayLabel(data.start)} – {dayLabel(data.end)} lebih dari 1.000 baris. Pilih periode yang lebih pendek untuk melihat angka keuangan.</p>}
      {data.ledger && <div className={styles.split}>
        <section className={styles.panel}>
          <div className={styles.cardHead}><h2>Tren penjualan selesai</h2><span>{dayLabel(data.start)} – {dayLabel(data.end)}</span></div>
          <SalesTrend trend={data.ledger.trend}/>
        </section>
        <section className={styles.panel}>
          <h2>Keuangan periode ini</h2>
          <div className={styles.bars}>{cash.map(item=><Link key={item.label} className={styles.barRow} href={ledger}>
            <span>{item.label}</span><strong>{money(item.value)}</strong>
            <span className={styles.barTrack} aria-hidden><span className={styles.barFill} style={{width:`${Math.max(0,item.value) / widest * 100}%`}}/></span>
          </Link>)}</div>
          <p>Angka diambil dari buku besar di Keuangan untuk periode yang sama.</p>
        </section>
      </div>}
    </div>}
  </>;
};

export default ShopSummary;
