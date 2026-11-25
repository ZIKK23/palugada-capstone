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
interface ShopSummaryProps { onOpenProducts: () => void }

const DAY = 86_400_000;
const dayLabel = (date: string) => new Date(`${date}T00:00:00+07:00`).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'});

/** Tren satu seri: pendapatan pesanan selesai per hari. */
const SalesTrend = ({ trend }: { trend: TrendDay[] }) => {
  const [selected,setSelected] = useState<number | null>(null);
  const peak = trend.reduce((best,day,index)=>day.revenue > trend[best].revenue ? index : best,0);
  const max = trend[peak].revenue;
  const index = Math.min(selected ?? peak,trend.length - 1);
  function move(event: KeyboardEvent) {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    setSelected(Math.max(0,Math.min(trend.length - 1,index + step)));
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setSelected(Math.max(0,Math.min(trend.length - 1,Math.floor((event.clientX - box.left) / box.width * trend.length))));
  }
  return <>
    {!max ? <p>Belum ada pesanan selesai dalam periode ini.</p> : <>
    <p role="status"><strong>{money(trend[index].revenue)}</strong> · {dayLabel(trend[index].date)}{selected === null && ' (tertinggi)'}</p>
    <div className={styles.trend} role="group" tabIndex={0} onKeyDown={move} onPointerDown={point} onPointerMove={point} onPointerLeave={event=>{if(event.pointerType==='mouse')setSelected(null);}} onBlur={()=>setSelected(null)}
      aria-label={`Tren penjualan ${dayLabel(trend[0].date)} sampai ${dayLabel(trend[trend.length - 1].date)}. Pakai panah kiri dan kanan untuk membaca tiap hari.`}>
      {trend.map((day,position)=><div key={day.date} className={styles.trendDay} aria-hidden>
        {day.revenue > 0 && <div className={position === index ? styles.trendBarActive : styles.trendBar} style={{height:`${Math.max(2,day.revenue / max * 100)}%`}}/>}
      </div>)}
    </div>
    <div className={styles.trendAxis} aria-hidden><span>{dayLabel(trend[0].date)}</span><span>{dayLabel(trend[trend.length - 1].date)}</span></div></>}
    {trend.some(day=>day.revenue || day.income || day.expenses) && <details><summary className={styles.summary}>Rincian harian</summary>
      {trend.filter(day=>day.revenue || day.income || day.expenses).map(day=><p key={day.date}>{dayLabel(day.date)} · Penjualan {money(day.revenue)} · Masuk {money(day.income)} · Keluar {money(day.expenses)}</p>)}
    </details>}
  </>;
};

/** Ringkasan toko; semua angka berasal dari sumber yang sama dengan buku besar. */
const ShopSummary = ({ onOpenProducts }: ShopSummaryProps) => {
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

  return <div className={styles.sales}>
    <label>Periode<select value={days} onChange={event=>{setLoading(true);setDays(Number(event.target.value));}}>
      {[7,30,90].map(value=><option key={value} value={value}>{value} hari terakhir</option>)}
    </select></label>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {!data && loading && <p role="status">Memuat ringkasan…</p>}
    {data && <div className={styles.sales} aria-busy={loading} style={{opacity:loading ? .6 : 1,marginTop:0}}>
      <section className={styles.panel}><h2>Saat ini</h2>
        <div className={`${styles.tiles} ${styles.tilesCompact}`}>
          <Link className={styles.tile} href="/toko/penjualan?status=menunggu"><span>Pesanan baru</span><strong>{data.newOrders}</strong></Link>
          <Link className={styles.tile} href="/toko/penjualan?status=aktif"><span>Pesanan aktif</span><strong>{data.activeOrders}</strong></Link>
          <button type="button" className={styles.tile} onClick={onOpenProducts}><span>Produk aktif</span><strong>{data.activeProducts}</strong></button>
          <Link className={styles.tile} href="/toko/inventaris?stok=menipis"><span>Stok menipis</span><strong>{data.lowStock}</strong></Link>
        </div>
        <p>Pesanan aktif mencakup pesanan baru sampai yang sedang diantar.</p>
      </section>
      {!data.ledger && <p role="alert" className={styles.notice}>Jurnal {dayLabel(data.start)} – {dayLabel(data.end)} lebih dari 1.000 baris. Pilih periode yang lebih pendek untuk melihat angka keuangan.</p>}
      {data.ledger && <><section className={styles.panel}><h2>{dayLabel(data.start)} – {dayLabel(data.end)}</h2>
        <div className={styles.tiles}>
          <Link className={styles.tile} href={ledger}><span>Pemasukan (kas masuk)</span><strong>{money(data.ledger.totals.income)}</strong></Link>
          <Link className={styles.tile} href={ledger}><span>Pengeluaran (kas keluar)</span><strong>{money(data.ledger.totals.expenses)}</strong></Link>
          <Link className={styles.tile} href={ledger}><span>Penjualan selesai</span><strong>{money(data.ledger.totals.revenue)}</strong></Link>
        </div>
        <p>Angka diambil dari buku besar di Keuangan untuk periode yang sama.</p>
      </section>
      <section className={styles.panel}><h2>Tren penjualan selesai per hari</h2><SalesTrend trend={data.ledger.trend}/></section></>}
    </div>}
  </div>;
};

export default ShopSummary;
