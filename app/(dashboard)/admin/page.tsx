'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, Coins, Download, FileClock,
  Info, Layers, MapPin, Search, ShoppingBag, Store, type LucideIcon,
} from 'lucide-react';
import { getDecisionDashboard } from '@/lib/account/admin-shops';
import { decisionWindow, percentChange, standardDecisionDates, type DecisionDashboard, type DecisionFilters, type DecisionRank } from '@/lib/marketplace/admin-decision';
import { money } from '@/lib/marketplace/contracts';
import TrendChart from './TrendChart';
import OperationsOverview, { Forecast } from './OperationsOverview';
import type { AdminOperations } from '@/lib/marketplace/admin-metrics';
import { downloadDecisionReport } from './decision-report';
import styles from './decision.module.css';

const GREEN = 'var(--color-primary)';
const TEAL = 'var(--color-aqua)';
const ID = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
const number = (value: number) => ID.format(value);
const day = (date: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  .format(new Date(date + 'T00:00:00Z'));
const dayRange = ({ from, to }: { from: string; to: string }) => day(from) + ' – ' + day(to);
const datetimeWib = (stamp: number) => Intl.DateTimeFormat('id-ID', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
}).format(stamp);
type Mode = 'gmv' | 'orders';

function Delta({ value }: { value: number | null }) {
  if (value === null) return <span className={styles.muted}>Pembanding belum cukup</span>;
  return <span className={value < 0 ? styles.loss : styles.gain}>
    {value < 0 ? <ArrowDownRight size={13} aria-hidden /> : value > 0 ? <ArrowUpRight size={13} aria-hidden /> : null}
    {value > 0 ? '+' : ''}{number(value)}%
  </span>;
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2 || values.every(value => value === 0)) return null;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => (index * 100 / (values.length - 1)) + ',' + (34 - value / max * 29)).join(' ');
  return <svg viewBox="0 0 100 36" className={styles.spark} aria-hidden>
    <polygon points={'0,36 ' + points + ' 100,36'} fill={GREEN} fillOpacity=".10" />
    <polyline points={points} fill="none" stroke={GREEN} strokeWidth="2.3" />
  </svg>;
}

function Kpi({ icon: Icon, title, value, hint, children, trend, href, priority }: {
  icon: LucideIcon; title: string; value: ReactNode; hint: string; children: ReactNode;
  trend?: number[]; href: string; priority?: boolean;
}) {
  return <article className={styles.kpi}>
    <div className={styles.kpiTop}>
      <span className={priority ? styles.priorityIcon : styles.kpiIcon}><Icon size={18} aria-hidden /></span>
      <h2><Link href={href}>{title}</Link></h2>
      <span data-hint={hint} tabIndex={0} className={styles.info} aria-label={hint}><Info size={13} aria-hidden /></span>
    </div>
    <strong className={styles.kpiValue}>{value}</strong>
    <div className={styles.kpiFoot}>{children}{trend && <Spark values={trend} />}</div>
  </article>;
}

function Heading({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return <header className={styles.panelHead}><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div>{children}</header>;
}

function Failure({ text, retry }: { text: string; retry: () => void }) {
  return <div className={styles.error} role="alert"><span>{text}</span><button type="button" onClick={retry}>Coba lagi</button></div>;
}

function SalesPanel({ data, selected, previous, retry }: {
  data: DecisionDashboard['commerce']; selected: DecisionFilters; previous: DecisionDashboard['previous']; retry: () => void;
}) {
  const [mode, setMode] = useState<Mode>('gmv');
  const totals = data.data;
  const isGmv = mode === 'gmv';
  const format = isGmv ? money : number;
  return <article id="tren-penjualan" className={styles.panel}>
    <Heading title="Tren Penjualan dan Pesanan" hint="Bandingkan kinerja dua periode setara.">
      <div className={styles.segment} role="group" aria-label="Metrik tren penjualan">
        <button type="button" aria-pressed={isGmv} onClick={() => setMode('gmv')}>GMV</button>
        <button type="button" aria-pressed={!isGmv} onClick={() => setMode('orders')}>Pesanan</button>
      </div>
    </Heading>
    {!totals ? <Failure text={data.error} retry={retry} /> : <>
      <TrendChart key={mode} rows={totals.trend} format={format}
        axisFormat={value => compact.format(value)} series={[
          { key: isGmv ? 'currentGmv' : 'currentOrders', label: 'Periode ini', color: GREEN },
          { key: isGmv ? 'previousGmv' : 'previousOrders', label: 'Pembanding', color: TEAL, dashed: true, dateKey: 'priorDate' },
        ]} />
      <div className={styles.chartLegend}>
        <span><i />{dayRange(selected)} <strong>{format(totals.current[mode])}</strong></span>
        <span><i data-prior />{dayRange(previous)} <strong>{format(totals.previous[mode])}</strong></span>
        <Delta value={percentChange(totals.current[mode], totals.previous[mode])} />
      </div>
      {!totals.current.orders && <p className={styles.muted}>Belum ada pesanan pada periode ini.</p>}
      {!!totals.current.orders && <p className={styles.scope}>{number(totals.current.open)} terbuka · {number(totals.current.completed)} selesai · {number(totals.current.cancelled)} batal/kedaluwarsa</p>}
    </>}
  </article>;
}

function TrafficPanel({ data, filters, retry }: {
  data: DecisionDashboard['traffic']; filters: DecisionFilters; retry: () => void;
}) {
  const [mode, setMode] = useState<'sessions' | 'interactions'>('sessions');
  const traffic = data.data;
  const bars = traffic?.trend ?? [];
  const max = Math.max(1, ...bars.map(row => row[mode]));
  const chartMode = mode === 'sessions' ? 'Sesi' : 'Interaksi';
  const covered = traffic && traffic.coverageFrom !== filters.from;
  return <article id="kunjungan" className={styles.panel}>
    <Heading title="Kunjungan dan Interaksi" hint="Sesi platform dan aktivitas katalog tercatat.">
      <div className={styles.segment} role="group" aria-label="Metrik kunjungan">
        <button type="button" aria-pressed={mode === 'sessions'} onClick={() => setMode('sessions')}>Sesi</button>
        <button type="button" aria-pressed={mode === 'interactions'} onClick={() => setMode('interactions')}>Interaksi</button>
      </div>
    </Heading>
    {!traffic ? <Failure text={data.error} retry={retry} /> : <>
      {bars.length ? <div className={styles.barChart} role="img" aria-label={chartMode + ' per interval WIB'}>
        <div className={styles.barScale} aria-hidden><span>{compact.format(max)}</span><span>{compact.format(Math.round(max / 2))}</span><span>0</span></div>
        <div className={styles.bars}>
          {bars.map((row, index) => <div key={row.date} className={styles.barSlot}
            title={day(row.date) + ': ' + number(row[mode]) + ' ' + chartMode.toLowerCase()}>
            <i style={{ height: row[mode] / max * 100 + '%' }} />
            {(index === 0 || index === bars.length - 1 || index % Math.max(1, Math.ceil(bars.length / 4)) === 0)
              && (bars.length - index > 2 || index === bars.length - 1) && <small>{day(row.date)}</small>}
          </div>)}
        </div>
      </div> : <p className={styles.empty}>Aktivitas tersedia di ringkasan, dengan interval grafik penuh belum tersedia.</p>}
      <div className={styles.trafficTotals}>
        <div><span>Sesi platform</span><strong>{number(traffic.sessions)}</strong>
          <Delta value={traffic.previousSessions === null ? null : percentChange(traffic.sessions, traffic.previousSessions)} /></div>
        <div><span>Lihat detail item</span><strong>{number(traffic.channels.product + traffic.channels.service)}</strong>
          <span className={styles.muted}>Produk dan jasa</span></div>
      </div>
      {covered && <p className={styles.scope}>Cakupan trafik mulai {day(traffic.coverageFrom)} karena retensi data.</p>}
      {(filters.area || filters.category) && <p className={styles.scope}>Sesi tetap seluruh platform. Filter berlaku untuk interaksi yang memiliki tautan katalog.</p>}
    </>}
  </article>;
}

function Alerts({ dashboard, onForecast }: { dashboard: DecisionDashboard; onForecast: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const hidden = Math.max(0, dashboard.alerts.length - 4);
  const alerts = expanded ? dashboard.alerts : dashboard.alerts.slice(0, 4);
  return <article id="tindak-lanjut" className={styles.panel}>
    <Heading title="Insight dan Tindak Lanjut" hint="Prioritas berdasarkan stok, pengajuan, dan penjualan." />
    {dashboard.alerts.length ? <ul id="daftar-tindak-lanjut" className={styles.alerts}>
      {alerts.map(alert => <li key={alert.label}>
        <Link href={alert.href} data-tone={alert.tone} onClick={alert.href === '#prakiraan' ? onForecast : undefined}>
          <span className={styles.alertIcon}>{alert.tone === 'growth' ? <ArrowUpRight size={16} /> : alert.tone === 'urgent' ? <FileClock size={16} /> : <Activity size={16} />}</span>
          <span><strong>{alert.label}</strong><small>{alert.detail}</small></span><ChevronRight size={15} className={styles.alertArrow} aria-hidden />
        </Link>
      </li>)}
    </ul> : <p className={styles.empty}>{dashboard.operations.error || dashboard.commerce.error
      ? 'Belum ada tindak lanjut dari sumber yang tersedia.' : 'Tidak ada indikator pada cakupan ini yang memerlukan tindak lanjut.'}</p>}
    {hidden > 0 && <button type="button" className={styles.panelLink} aria-controls="daftar-tindak-lanjut"
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Tampilkan prioritas utama' : 'Lihat ' + hidden + ' temuan lainnya'} <ChevronRight size={14} aria-hidden />
    </button>}
  </article>;
}

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();

function RankedList({ items, format, empty }: { items: DecisionRank[]; format: (value: number) => string; empty: string }) {
  if (!items.length) return <p className={styles.empty}>{empty}</p>;
  return <ol className={styles.rankList}>{items.slice(0, 5).map((item, index) => <li key={item.id}>
    <Link href={item.href}><span className={styles.rankNo}>{index + 1}</span>
      <span className={styles.avatar} aria-hidden>{initials(item.name)}</span>
      <span className={styles.rankName}><strong>{item.name}</strong><small>{item.context}</small></span>
      <span className={styles.rankValue}><strong>{format(item.value)}</strong>
        {item.change !== null && <Delta value={item.change} />}
      </span>
    </Link>
  </li>)}</ol>;
}

function ShopRanks({ data, retry }: { data: DecisionDashboard['commerce']; retry: () => void }) {
  const [mode, setMode] = useState<'gmv' | 'completed' | 'growth'>('gmv');
  const rows = data.data;
  return <article id="peringkat" className={styles.panel}>
    <Heading title="Top UMKM" hint="Kinerja usaha dalam periode terpilih." />
    <div className={styles.segment} role="group" aria-label="Urutan UMKM">
      <button type="button" aria-pressed={mode === 'gmv'} onClick={() => setMode('gmv')}>GMV</button>
      <button type="button" aria-pressed={mode === 'completed'} onClick={() => setMode('completed')}>Selesai</button>
      <button type="button" aria-pressed={mode === 'growth'} onClick={() => setMode('growth')}>Pertumbuhan</button>
    </div>
    {rows ? <RankedList items={mode === 'gmv' ? rows.shopGmv : mode === 'completed' ? rows.shopCompleted : rows.shopGrowth}
      format={mode === 'gmv' ? money : mode === 'growth' ? value => '+' + number(value) + '%' : number}
      empty={mode === 'growth' ? 'Belum ada pertumbuhan dengan pembanding yang mencukupi.' : 'Belum ada UMKM pada peringkat ini.'} />
      : <Failure text={data.error} retry={retry} />}
    <Link href="/admin/umkm" className={styles.panelLink}>Lihat semua UMKM <ArrowRight size={14} /></Link>
  </article>;
}

function ItemRanks({ commerce, traffic, retry }: {
  commerce: DecisionDashboard['commerce']; traffic: DecisionDashboard['traffic']; retry: () => void;
}) {
  const [mode, setMode] = useState<'units' | 'products' | 'services'>('units');
  const selected = mode === 'units' ? commerce.data?.topUnits : traffic.data?.[mode];
  const notes = { units: 'Unit dari pesanan produk selesai dan lunas.', products: 'Tampilan dan klik terkait produk.', services: 'Tampilan dan klik jasa, termasuk kontak.' };
  return <article className={styles.panel}>
    <Heading title="Top Produk dan Jasa" hint={notes[mode]} />
    <div className={styles.segment} role="group" aria-label="Urutan produk dan jasa">
      <button type="button" aria-pressed={mode === 'units'} onClick={() => setMode('units')}>Unit produk</button>
      <button type="button" aria-pressed={mode === 'products'} onClick={() => setMode('products')}>Minat produk</button>
      <button type="button" aria-pressed={mode === 'services'} onClick={() => setMode('services')}>Minat jasa</button>
    </div>
    {selected ? <RankedList items={selected} format={value => number(value) + (mode === 'units' ? ' unit' : '')}
      empty="Belum ada item yang tercatat pada peringkat ini." />
      : <Failure text={(mode === 'units' ? commerce.error : traffic.error) ?? 'Peringkat belum tersedia.'} retry={retry} />}
    <Link href="/admin/umkm" className={styles.panelLink}>Buka katalog UMKM <ArrowRight size={14} /></Link>
  </article>;
}

const hues = ['var(--color-dark)', 'var(--color-primary)', 'var(--color-aqua)', 'var(--color-secondary)', '#d7e6dd'];

function CategoryPanel({ data, retry }: { data: DecisionDashboard['commerce']; retry: () => void }) {
  const categories = data.data?.categories.filter(item => item.value > 0) ?? [];
  const value = data.data?.current.gmv ?? 0;
  const visible = categories.slice(0, 4);
  const rest = categories.slice(4).reduce((sum, item) => sum + item.value, 0);
  const entries = rest ? [...visible, { name: 'Lainnya', value: rest }] : visible;
  const ends = [0, ...entries.map((_, i) =>
    entries.slice(0, i + 1).reduce((sum, item) => sum + item.value, 0) / (value || 1) * 100)];
  const gradient = entries.map((_, i) => hues[i] + ' ' + ends[i] + '% ' + ends[i + 1] + '%');
  return <article id="kategori" className={styles.panel}>
    <Heading title="Performa Kategori" hint="Kontribusi nilai barang setelah diskon." />
    {data.error ? <Failure text={data.error} retry={retry} /> : value > 0 && entries.length ? <>
      <div className={styles.categoryContent}>
        <div className={styles.donut} aria-hidden style={{ background: 'conic-gradient(' + gradient.join(',') + ')' }}>
          <span><strong>{compact.format(value)}</strong><small>rupiah</small></span>
        </div>
        <ul className={styles.categoryList}>{entries.map((item, i) => <li key={item.name + i}>
          <i style={{ backgroundColor: hues[i] }} /><span>{item.name}<small>{money(item.value)}</small></span>
          <strong>{number(item.value / value * 100)}%</strong>
        </li>)}</ul>
      </div>
      {data.data?.unattributed ? <p className={styles.scope}>{money(data.data.unattributed)} belum dapat dikaitkan ke kategori.</p> : null}
    </> : <p className={styles.empty}>Belum ada nilai transaksi untuk kategori ini.</p>}
  </article>;
}

function JourneyPanel({ traffic, retry }: { traffic: DecisionDashboard['traffic']; retry: () => void }) {
  const data = traffic.data;
  const rows = data ? [
    { label: 'Sesi platform', value: data.sessions }, { label: 'Lihat produk', value: data.channels.product },
    { label: 'Lihat jasa', value: data.channels.service }, { label: 'Lihat profil UMKM', value: data.channels.business },
    { label: 'Kontak dan bagikan', value: data.channels.contact }, { label: 'Klik chat Ojek', value: data.channels.ojek },
  ] : [];
  const max = Math.max(1, ...rows.map(row => row.value));
  return <article className={styles.panel}>
    <Heading title="Aktivitas Perjalanan Pengguna" hint="Volume aktivitas tercatat per jenis." />
    {data ? <ul className={styles.journey}>{rows.map(row => <li key={row.label}>
      <span>{row.label}</span><strong>{number(row.value)}</strong>
      <i aria-hidden><b style={{ width: row.value / max * 100 + '%' }} /></i>
    </li>)}</ul> : <Failure text={traffic.error} retry={retry} />}
    <p className={styles.scope}>Sesi checkout belum dapat ditautkan ke sesi kunjungan.</p>
  </article>;
}

function ActivityPanel({ data, retry }: { data: DecisionDashboard['operations']; retry: () => void }) {
  return <article id="aktivitas" className={styles.panel}>
    <Heading title="Aktivitas Operasional Terbaru" hint="Cuplikan terakhir di seluruh platform." />
    {data.data ? data.data.activity.length ? <ul className={styles.activityList}>
      {data.data.activity.slice(0, 5).map((event, i) => <li key={event.label + event.at + i}>
        <Link href={event.href}>
          <span className={styles.activityIcon}><Activity size={15} aria-hidden /></span>
          <span><strong>{event.label} · {event.entity}</strong><small>{event.status} · {datetimeWib(event.at)}</small></span>
        </Link>
      </li>)}
    </ul> : <p className={styles.empty}>Belum ada aktivitas yang dapat ditampilkan.</p>
      : <Failure text={data.error} retry={retry} />}
    <Link href="/admin/pengajuan" className={styles.panelLink}>Tinjau pengajuan <ArrowRight size={14} /></Link>
  </article>;
}

const sourceEvent = 'palugada-dashboard-source';
const sourceKey = 'palugada-dashboard-data-source';
const subscribeSource = (callback: () => void) => {
  window.addEventListener(sourceEvent, callback);
  return () => window.removeEventListener(sourceEvent, callback);
};
const serverSource = () => 'initial' as const;
function browserSource() {
  const localhost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  if (process.env.NODE_ENV !== 'development' || !localhost) return 'firebase';
  return window.sessionStorage.getItem(sourceKey) === 'firebase' ? 'local-firebase' : 'demo';
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const source = useSyncExternalStore(subscribeSource, browserSource, serverSource);
  const demo = source === 'demo';
  const [filters, setFilters] = useState<DecisionFilters>(() => ({ ...standardDecisionDates(30), area: '', category: '' }));
  const [preset, setPreset] = useState('30');
  const [draft, setDraft] = useState(() => standardDecisionDates(30));
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; source: typeof source; dashboard?: DecisionDashboard & { demoForecast?: AdminOperations['forecast'] }; error?: string } | null>(null);
  const [keyword, setKeyword] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showForecast, setShowForecast] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const dates = useRef<HTMLDetailsElement>(null);
  const key = JSON.stringify([filters, attempt, source]);

  useEffect(() => {
    if (source === 'initial') return;
    let active = true;
    const data = demo
      ? import('@/lib/marketplace/admin-decision-demo').then(({ buildDemoDashboard }) => buildDemoDashboard(filters))
      : getDecisionDashboard(filters);
    data.then(dashboard => {
      if (active) setState({ key, source, dashboard });
    }).catch((error: Error) => {
      if (active) setState({ key, source, error: error.message });
    });
    return () => { active = false; };
  }, [demo, filters, key, source]);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const current = state?.key === key ? state : null;
  const dashboard = current?.dashboard;
  const options = state?.source === source ? state.dashboard : undefined;
  const retry = () => setAttempt(count => count + 1);
  const input = keyword.trim().toLocaleLowerCase('id');
  const results = input && dashboard ? dashboard.search.filter(item =>
    (item.name + ' ' + item.context).toLocaleLowerCase('id').includes(input)).slice(0, 7) : [];
  const commerce = dashboard?.commerce.data;
  const pending = dashboard?.operations.data;
  const latest = standardDecisionDates(1).to;
  function applyDays(days: number) {
    const next = standardDecisionDates(days);
    setPreset(String(days));
    setDraft(next);
    setFilters(before => ({ ...before, ...next }));
    if (dates.current) dates.current.open = false;
  }
  function toggleSource() {
    window.sessionStorage.setItem(sourceKey, demo ? 'firebase' : 'demo');
    setFilters(before => ({ ...before, area: '', category: '' }));
    setKeyword('');
    setShowForecast(false);
    window.dispatchEvent(new Event(sourceEvent));
  }
  return <div className={styles.dashboard} onClickCapture={event => {
    const target = event.target;
    if (target instanceof Element) {
      const href = target.closest('a')?.getAttribute('href');
      if (demo && href?.startsWith('/')) event.preventDefault();
      if (href && ['#kategori', '#kunjungan', '#peringkat', '#aktivitas'].includes(href)) {
        const details = document.getElementById('rincian-analitik');
        if (details instanceof HTMLDetailsElement) details.open = true;
      }
    }
  }}>
    <header className={styles.header}>
      <div className={styles.title}><h1>Dashboard Admin</h1><p>Performa marketplace dan prioritas operasional PALUGADA.</p></div>
      <div className={styles.controls}>
        <form className={styles.search} role="search" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setShowSearch(false);
        }} onSubmit={event => {
          event.preventDefault();
          if (results[0]) { router.push(results[0].href); setShowSearch(false); }
        }}>
          <Search size={16} aria-hidden />
          <input ref={search} type="search" aria-label="Cari UMKM, produk, atau jasa" placeholder="Cari UMKM, produk, atau jasa"
            value={keyword} onFocus={() => setShowSearch(true)} onKeyDown={event => { if (event.key === 'Escape') setShowSearch(false); }}
            onChange={event => { setKeyword(event.target.value); setShowSearch(true); }} />
          <kbd>Ctrl K</kbd>
          {input && showSearch && <ul className={styles.searchResults}>
            {results.length ? results.map(item => <li key={item.href}><Link href={item.href}><strong>{item.name}</strong><small>{item.context}</small></Link></li>)
              : <li className={styles.searchEmpty}>{dashboard ? 'Tidak ada hasil pada cakupan ini.' : 'Pencarian sedang dimuat.'}</li>}
          </ul>}
        </form>
        <details className={styles.dateSelect} ref={dates}>
          <summary><CalendarDays size={16} aria-hidden />{dayRange(filters)}</summary>
          <div className={styles.dateMenu}>
            <div className={styles.segment} role="group" aria-label="Periode cepat">
              {[7, 30, 90].map(days => <button type="button" key={days} aria-pressed={preset === String(days)} onClick={() => applyDays(days)}>{days} hari</button>)}
            </div>
            <form onSubmit={event => {
              event.preventDefault();
              if (!decisionWindow(draft.from, draft.to)) return;
              setPreset('custom');
              setFilters(before => ({ ...before, ...draft }));
              if (dates.current) dates.current.open = false;
            }}>
              <label>Dari<input type="date" max={draft.to || latest} required value={draft.from}
                onChange={event => setDraft({ ...draft, from: event.target.value })} /></label>
              <label>Sampai<input type="date" min={draft.from || undefined} max={latest} required value={draft.to}
                onChange={event => setDraft({ ...draft, to: event.target.value })} /></label>
              <p className={styles.scope}>Maksimal 90 hari, hingga kemarin WIB.</p>
              <button type="submit" className={styles.primary} disabled={!decisionWindow(draft.from, draft.to)}>Terapkan</button>
            </form>
          </div>
        </details>
        <label className={styles.selectControl}><MapPin size={16} aria-hidden />
          <select aria-label="Filter wilayah" value={filters.area} onChange={event => setFilters({ ...filters, area: event.target.value })}>
            <option value="">Semua wilayah</option>
            {options?.areas.map(area => <option key={area}>{area}</option>)}
          </select>
        </label>
        <label className={styles.selectControl}><Layers size={16} aria-hidden />
          <select aria-label="Filter kategori" value={filters.category} onChange={event => setFilters({ ...filters, category: event.target.value })}>
            <option value="">Semua kategori</option>
            {options?.categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button type="button" className={styles.primary} disabled={!dashboard || demo} onClick={() => dashboard && downloadDecisionReport(dashboard)}>
          <Download size={16} aria-hidden /> Unduh laporan
        </button>
      </div>
    </header>

    {(demo || source === 'local-firebase') && <div className={styles.sourceBar}>
      <p><strong>{demo ? 'Mode demo ? Data simulasi' : 'Data Firebase'}</strong>
        {demo && <span> Contoh untuk presentasi. Tautan pengelolaan dan unduhan laporan tersedia di mode Firebase.</span>}</p>
      <button type="button" className={styles.primary} onClick={toggleSource}>
        {demo ? 'Kembali ke data Firebase' : 'Tampilkan data demo'}
      </button>
    </div>}

    {current?.error ? <Failure text={current.error} retry={retry} /> : !dashboard ? <div className={styles.loading} role="status">
      <span className={styles.visuallyHidden}>Memuat dasbor admin</span>
      <div className={styles.kpiGrid} aria-hidden>{Array.from({ length: 5 }, (_, i) => <div key={i} className={styles.skeletonKpi} />)}</div>
      <div className={styles.primaryGrid} aria-hidden>{Array.from({ length: 3 }, (_, i) => <div key={i} className={styles.skeletonPanel} />)}</div>
    </div> : <>
      <div className={styles.caption}>Data diperiksa {datetimeWib(dashboard.capturedAt)} WIB · {dayRange(filters)} · Hari penuh</div>
      <section className={styles.summaryCard} aria-labelledby="ringkasan-admin">
        <h2 id="ringkasan-admin">Ringkasan dasbor</h2>
        <p>{commerce ? <>Selama periode ini, ada <strong>{number(commerce.current.orders)} pesanan</strong>.
          Nilai barang dari transaksi lunas mencapai <strong>{money(commerce.current.gmv)}</strong>.</>
          : 'Ringkasan transaksi belum bisa dimuat.'}</p>
        {dashboard.alerts.length > 0 && <p>Prioritas saat ini <a href="#tindak-lanjut">{dashboard.alerts[0].label}</a>.</p>}
      </section>
      <div className={styles.kpiGrid}>
        <Kpi icon={Coins} title="Nilai Transaksi (GMV)" href="#tren-penjualan" value={commerce ? money(commerce.current.gmv) : '—'}
          hint="Subtotal barang lunas setelah diskon. Ongkir, pesanan batal, dan pengembalian dana dikecualikan."
          trend={commerce?.trend.map(row => row.currentGmv)}>
          <Delta value={commerce ? percentChange(commerce.current.gmv, commerce.previous.gmv) : null} />
        </Kpi>
        <Kpi icon={ShoppingBag} title="Total Pesanan" href="#tren-penjualan" value={commerce ? number(commerce.current.orders) : '—'}
          hint="Jumlah pesanan unik yang dibuat pada periode terpilih, termasuk pesanan batal."
          trend={commerce?.trend.map(row => row.currentOrders)}>
          <Delta value={commerce ? percentChange(commerce.current.orders, commerce.previous.orders) : null} />
        </Kpi>
        <Kpi icon={Store} title="UMKM Aktif" href="/admin/umkm" value={number(dashboard.catalog.active)}
          hint="UMKM dengan publikasi aktif saat ini, sesuai filter area dan katalog.">
          <span>{number(dashboard.catalog.ready)} siap checkout{commerce ? ' · ' + number(commerce.current.tradingShops) + ' bertransaksi' : ''}</span>
        </Kpi>
        <Kpi icon={FileClock} title="Pengajuan Menunggu" href="/admin/pengajuan" value={pending ? number(pending.pending) : '—'}
          priority={!!pending?.pending} hint="Antrean sekarang. Filter area berlaku, tanpa filter kategori atau waktu.">
          <span>{pending?.oldest ? 'Tertua ' + datetimeWib(pending.oldest) : 'Antrean saat ini'}</span>
        </Kpi>
      </div>
      <div className={styles.overviewGrid}>
        <SalesPanel data={dashboard.commerce} selected={filters} previous={dashboard.previous} retry={retry} />
        <Alerts dashboard={dashboard} onForecast={() => setShowForecast(true)} />
      </div>
      <details id="rincian-analitik" className={styles.forecast} open={showDetails} onToggle={event => setShowDetails(event.currentTarget.open)}>
        <summary><span>Rincian analitik</span><span className={styles.muted}>Kunjungan, peringkat, kategori, dan aktivitas <ChevronRight size={15} aria-hidden /></span></summary>
        <TrafficPanel data={dashboard.traffic} filters={filters} retry={retry} />
        <div className={styles.detailGrid}>
          <ShopRanks data={dashboard.commerce} retry={retry} />
          <ItemRanks commerce={dashboard.commerce} traffic={dashboard.traffic} retry={retry} />
          <CategoryPanel data={dashboard.commerce} retry={retry} />
          <JourneyPanel traffic={dashboard.traffic} retry={retry} />
          <ActivityPanel data={dashboard.operations} retry={retry} />
        </div>
      </details>
      <details key={source} id="prakiraan" open={showForecast} className={styles.forecast} onToggle={event => setShowForecast(event.currentTarget.open)}>
        <summary><span>Prakiraan Penjualan Besok</span><span className={styles.muted}>{demo ? '14 hari terakhir ? Simulasi' : 'Seluruh platform'} <ChevronRight size={15} aria-hidden /></span></summary>
        {showForecast && (dashboard.demoForecast ? <Forecast forecast={dashboard.demoForecast} /> : <OperationsOverview />)}
      </details>
    </>}
  </div>;
}
