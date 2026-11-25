'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import styles from '../toko.module.css';

interface FinanceData {
  start:string;end:string;cashFlow:number;estimate:number|null;
  totals:{income:number;expenses:number;gross:number;discount:number;cogs:number;revenue:number;purchases:number;refunds:number;operating:number};
  trend:{date:string;income:number;expenses:number}[];
  entries:{id:string;date:number;account:string;direction:string;source:string;sourceId:string;description:string;amount:number;costKnown:boolean;reversalOf:string|null;reversed:boolean}[];
  activeOrders:number;activeProducts:number;lowStock:number;
}
const sourceName: Record<string,string> = {order:'Pesanan',purchase:'Pembelian',manual:'Manual'};

function Finance() {
  const params = useSearchParams();
  const [data,setData] = useState<FinanceData | null>(null);
  const [filters,setFilters] = useState(()=>new URLSearchParams({start:params.get('start')??'',end:params.get('end')??''}).toString());
  const [account,setAccount] = useState('');
  const [error,setError] = useState('');
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [revision,setRevision] = useState(0);
  const pending = useRef<{fingerprint:string;key:string}|null>(null);
  useEffect(()=>{
    let active = true;
    marketplaceRequest<FinanceData>(`seller-finances?${filters}`)
      .then(data=>{if(active)setData(data);}).catch(error=>{if(active)setError(error.message);});
    return ()=>{active=false;};
  },[filters,revision]);

  async function expense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const entry = {account:fields.get('account'),amount:Number(fields.get('amount')),description:fields.get('description')};
    const fingerprint = JSON.stringify(entry);
    if (pending.current?.fingerprint!==fingerprint) pending.current = {fingerprint,key:crypto.randomUUID()};
    setBusy(true);setError('');setNote('');
    try {
      await marketplaceRequest('seller-finances','POST',{...entry,key:pending.current.key});
      pending.current = null;
      form.reset();setRevision(value=>value+1);setNote('Pengeluaran dicatat.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Pengeluaran gagal dicatat.'); }
    finally { setBusy(false); }
  }
  async function reverse(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get('reason');
    if (!window.confirm('Batalkan pengeluaran ini? Jurnal balik bertanggal hari ini akan dicatat dan tidak bisa dihapus.')) return;
    setBusy(true);setError('');setNote('');
    try {
      await marketplaceRequest('seller-finances','POST',{action:'reverse',id,reason});
      setRevision(value=>value+1);setNote('Pengeluaran dibatalkan lewat jurnal balik. Catat pengeluaran baru bila nilainya perlu diganti.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Pengeluaran gagal dibatalkan.');
      setRevision(value=>value+1); // Jurnal balik bisa sudah tercatat walau jawabannya hilang.
    }
    finally { setBusy(false); }
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError('');
    setFilters(new URLSearchParams({start:String(fields.get('start')??''),end:String(fields.get('end')??''),source:String(fields.get('source')??'')}).toString());
  }

  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Keuangan Toko</h1></header>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {note && <p role="status" className={styles.notice}>{note}</p>}
    <div className={styles.stack}>
      <form className={styles.panel} onSubmit={apply}>
        <h2>Periode laporan</h2>
        <div className={styles.filters}><label>Mulai (WIB)<input key={data?.start} name="start" type="date" defaultValue={data?.start}/></label>
          <label>Sampai (WIB)<input key={data?.end} name="end" type="date" defaultValue={data?.end}/></label>
        <label>Sumber<select name="source"><option value="">Semua sumber</option>{Object.entries(sourceName).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <button className={styles.primaryBtn}>Terapkan</button></div>
      </form>
      {!data && !error && <p>Memuat buku besar…</p>}
      {data && <>
        <div className={styles.statGrid}>{[['Kas masuk',data.totals.income],['Kas keluar',data.totals.expenses],['Arus kas netto',data.cashFlow]].map(([label,value])=><div key={label} className={styles.statCard}>
          <span className={styles.scLabel}>{label}</span><span className={`${styles.scValue} ${styles.scMoney}`}>{money(Number(value))}</span></div>)}
          <div className={styles.statCard}><span className={styles.scLabel}>Estimasi laba operasional</span>{data.estimate===null ? <span className={styles.scNote}>Belum dapat dihitung</span> : <span className={`${styles.scValue} ${styles.scMoney}`}>{money(data.estimate)}</span>}</div>
        </div>
        <section className={styles.panel}><h2>Ringkasan</h2>
          <p>{data.activeOrders} pesanan aktif · {data.activeProducts} produk aktif · {data.lowStock} stok menipis</p>
          <div className={styles.columns}>
            <div><strong>Arus kas</strong><p>Masuk {money(data.totals.income)} · Keluar {money(data.totals.expenses)}</p><p>Netto {money(data.cashFlow)}</p><p>Refund {money(data.totals.refunds)} · Pembelian {money(data.totals.purchases)}</p>
              <p>Penjualan bruto dibayar {money(data.totals.gross)} · Potongan {money(data.totals.discount)}</p></div>
            <div><strong>Estimasi laba operasional (semua sumber)</strong><p>Pendapatan pesanan selesai {money(data.totals.revenue)} · Harga modal {money(data.totals.cogs)}</p>
              <p>{data.estimate===null?'Belum dapat dihitung karena ada harga modal yang belum tercatat.':money(data.estimate)}</p></div>
          </div>
          {data.trend.some(day=>day.income||day.expenses) && <details><summary className={styles.summary}>Arus kas harian</summary>
            {data.trend.filter(day=>day.income||day.expenses).map(day=><p key={day.date}>{day.date} · Masuk {money(day.income)} · Keluar {money(day.expenses)}</p>)}
          </details>}
        </section>
        <section className={styles.tableWrap}><div className={styles.tableHead}><div className={styles.cardHead}><h2>Buku besar</h2>
          <label className={styles.period}>Akun<select value={account} onChange={event=>setAccount(event.target.value)}><option value="">Semua akun</option>
            {[...new Set(data.entries.map(item=>item.account))].map(item=><option key={item}>{item}</option>)}
          </select></label></div></div>
          {data.entries.length > 0 && <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Keterangan</th><th>Tanggal</th><th>Sumber</th><th>Arah</th><th>Jumlah</th></tr></thead>
          <tbody>{data.entries.filter(item=>!account||item.account===account).map(item=><tr key={item.id}>
            <td><div><strong>{item.description}</strong><p>{item.account.replaceAll('_',' ')}</p>
              {item.source==='order' && <Link className={styles.link} href={`/toko/penjualan?id=${encodeURIComponent(item.sourceId)}`}>Pesanan #{item.sourceId.slice(0,8)}</Link>}
              {item.source==='purchase' && <Link className={styles.link} href="/toko/inventaris">Pembelian #{item.sourceId.slice(0,8)}</Link>}
              {item.reversalOf && <p>Jurnal balik</p>}
              {item.reversed && <p>Dibatalkan</p>}
              {item.source==='manual' && !item.reversalOf && !item.reversed && <details><summary className={styles.summary}>Batalkan pengeluaran</summary>
                <form className={styles.fields} onSubmit={event=>void reverse(event,item.id)}>
                  <label>Alasan<textarea name="reason" required minLength={5} maxLength={300}/></label>
                  <button className={styles.ghostBtn} disabled={busy}>Catat jurnal balik</button>
                </form></details>}</div></td>
            <td data-label="Tanggal">{new Date(item.date).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}</td>
            <td data-label="Sumber"><span className={styles.tag} data-tone="off">{sourceName[item.source] ?? item.source}</span></td>
            <td data-label="Arah"><span className={styles.tag} data-tone={item.direction==='keluar' ? 'off' : undefined}>{item.direction}</span></td>
            <td data-label="Jumlah" className={styles.num}>{item.costKnown ? money(item.amount) : 'Modal belum tercatat'}</td>
          </tr>)}</tbody></table></div>}
          {!data.entries.length && <p className={styles.empty}>Belum ada jurnal dalam periode ini.</p>}
        </section>
      </>}
      <form className={styles.panel} onSubmit={event=>void expense(event)}><h2>Pengeluaran manual</h2>
        <div className={styles.columns}><label>Kategori<select name="account"><option value="operasional">Operasional</option><option value="transportasi">Transportasi</option><option value="lainnya">Lainnya</option></select></label>
        <label>Jumlah (Rp)<input name="amount" type="number" min={1} step={1} required/></label></div>
        <label>Keterangan<textarea name="description" minLength={5} maxLength={300} required/></label>
        <button className={styles.primaryBtn} disabled={busy}>Catat pengeluaran</button>
      </form>
    </div>
  </main>;
}

export default function FinancePage() {
  return <Suspense fallback={<p>Memuat keuangan…</p>}><Finance/></Suspense>;
}
