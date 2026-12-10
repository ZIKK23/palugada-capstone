'use client';

import { Circle, TrendingDown, TrendingUp } from 'lucide-react';
import Icon from '@/components/shared/Icon';
import { useEffect, useState } from 'react';
import { subscribeAnalytics } from '@/lib/firestore/analytics';
import { useAuth } from '@/context/AuthContext';
import type { DashboardStats, EventType } from '@/lib/firestore/analytics';
import type { PopularItem } from '@/lib/marketplace/popular-items';
import { getPlatformMetrics, type MetricRange, type PlatformMetrics } from '@/lib/account/admin-shops';
import { money } from '@/lib/marketplace/contracts';
import OperationsOverview from './OperationsOverview';
import TrendChart, { type TrendSeries } from './TrendChart';
import styles from './dashboard.module.css';

/* ============================================================
   Admin Dashboard
   Transaksi  → GET /api/admin/monitoring (pesanan, GMV, batal, seller aktif)
   Minat pengunjung → koleksi `analytics_events`
   PBI-18: Awareness Tracking   → totalSessions
   PBI-19: Analytics Top Access → topProducts, topBusinesses
   PBI-20: Channel Analytics    → eventTypeCounts
   ============================================================ */

// Label display untuk EventType enum
const EVENT_LABELS: Record<EventType, string> = {
  WHATSAPP_CLICK:    'Tombol WhatsApp',
  MARKETPLACE_CLICK: 'Tombol Marketplace',
  SHARE_CLICK:       'Bagikan / Salin Link',
  PRODUCT_VIEW:      'Lihat Detail Produk',
  SERVICE_VIEW:      'Lihat Detail Jasa',
  BUSINESS_VIEW:     'Lihat Profil UMKM',
  PAGE_VIEW:         'Kunjungan Halaman',
};

// Warna bar per event type
const EVENT_COLORS: Record<EventType, string> = {
  WHATSAPP_CLICK:    'aqua',
  MARKETPLACE_CLICK: 'green',
  SHARE_CLICK:       'accent',
  PRODUCT_VIEW:      'muted',
  SERVICE_VIEW:      'muted',
  BUSINESS_VIEW:     'muted',
  PAGE_VIEW:         'muted',
};

function UMKMPieChart({ data }: { data: { name: string; count: number }[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  
  const total = data.reduce((sum, b) => sum + b.count, 0);
  if (total === 0) {
    return <div style={{ height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>Belum ada data</div>;
  }

  const radius = 50;
  const normalStroke = 18;
  const hoverStroke = 24;
  const circumference = 2 * Math.PI * radius; // ~314.159
  
  const colors = ['#05472B', '#00C0A3', '#CDFF00', '#AADCAB', '#013020'];
  
  // Awal tiap segmen = jumlah porsi segmen sebelumnya (tanpa variabel yang diubah selama render).
  const segments = data.map((b, i) => {
    const percent = b.count / total;
    const before = data.slice(0, i).reduce((sum, prev) => sum + prev.count, 0) / total;
    const strokeLength = percent * circumference;
    const strokeOffset = -before * circumference;

    const displayPercent = Math.round(percent * 100);
    
    return {
      name: b.name,
      count: b.count,
      percent: displayPercent,
      color: colors[i % colors.length],
      strokeLength,
      strokeOffset,
    };
  });

  const activeSegment = hoveredIdx !== null ? segments[hoveredIdx] : null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 32, padding: '16px 0', flexWrap: 'wrap', justifyContent: 'space-around' }}>
      {/* SVG Donut Chart */}
      <div style={{ position: 'relative', width: 180, height: 180, flexShrink: 0 }}>
        <svg width="100%" height="100%" viewBox="0 0 140 140" style={{ transform: 'rotate(-90deg)', overflow: 'visible' }}>
          {/* Background circle */}
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="transparent"
            stroke="var(--surface-2)"
            strokeWidth={normalStroke}
          />
          {/* Segments */}
          {segments.map((seg, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <circle
                key={idx}
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke={seg.color}
                strokeWidth={isHovered ? hoverStroke : normalStroke}
                strokeDasharray={`${seg.strokeLength} ${circumference}`}
                strokeDashoffset={seg.strokeOffset}
                style={{
                  transition: 'stroke-width 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease',
                  cursor: 'pointer',
                  opacity: hoveredIdx === null || isHovered ? 1 : 0.6,
                }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>
        
        {/* Center Text inside Donut - Dynamic on Hover */}
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          textAlign: 'center',
          pointerEvents: 'none',
          width: '70%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          {activeSegment ? (
            <>
              <div 
                style={{ 
                  fontSize: '11px', 
                  fontWeight: 700, 
                  color: 'var(--text-muted)', 
                  textTransform: 'uppercase', 
                  whiteSpace: 'nowrap', 
                  overflow: 'hidden', 
                  textOverflow: 'ellipsis',
                  maxWidth: '110px' 
                }}
              >
                {activeSegment.name}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: activeSegment.color, lineHeight: 1.1, margin: '2px 0' }}>
                {activeSegment.count}
              </div>
              <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                {activeSegment.percent}% dari total
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>
                {total}
              </div>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.08em', fontWeight: 700, marginTop: '2px' }}>
                Total Interaksi
              </div>
            </>
          )}
        </div>
      </div>

      {/* Legend with percentages */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 180 }}>
        {segments.map((seg, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 13.5,
                padding: '6px 10px',
                borderRadius: 'var(--radius-sm)',
                background: isHovered ? 'var(--surface-2)' : 'transparent',
                transition: 'background 0.15s ease',
                cursor: 'pointer',
                border: isHovered ? '1px solid var(--border-strong)' : '1px solid transparent',
              }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 170 }}>
                <span style={{ width: 12, height: 12, borderRadius: '50%', background: seg.color, flexShrink: 0, border: '1px solid #fff', boxShadow: '0 0 0 1px rgba(0,0,0,0.1)' }} />
                <span style={{ color: isHovered ? 'var(--color-primary)' : 'var(--text-primary)', fontWeight: isHovered ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={seg.name}>
                  {seg.name}
                </span>
              </div>
              <span style={{ color: isHovered ? 'var(--color-primary)' : 'var(--text-secondary)', fontFamily: 'var(--font-mono)', fontWeight: 600, flexShrink: 0 }}>
                {seg.percent}% ({seg.count})
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---- StatCard ---- */
function StatCard({ label, value, delta, dir, loading }: {
  label: string; value: string | number; delta?: string;
  dir?: 'up' | 'down'; loading?: boolean;
}) {
  return (
    <div className={styles.statCard}>
      <div className={styles.scLabel}>{label}</div>
      <div className={`${styles.scValue} ${loading ? styles.skeleton : ''}`}>
        {loading ? '—' : value}
      </div>
      {delta && (
        <div className={`${styles.scDelta} ${dir === 'up' ? styles.deltaUp : styles.deltaDown}`}>
          {dir === 'up' ? <Icon icon={TrendingUp} size={13} /> : <Icon icon={TrendingDown} size={13} />} {delta}
        </div>
      )}
    </div>
  );
}

const VISITOR_SERIES: TrendSeries[] = [
  { key: 'sessions', label: 'Pengunjung', color: '#05472B' },
  { key: 'clicks', label: 'Klik Item', color: '#00C0A3' },
];
const ORDER_SERIES: TrendSeries[] = [
  { key: 'orders', label: 'Pesanan', color: '#05472B' },
  { key: 'cancelled', label: 'Batal/kedaluwarsa', color: '#00C0A3' },
];
const GMV_SERIES: TrendSeries[] = [{ key: 'gmv', label: 'GMV', color: '#05472B' }];
const RANGES: MetricRange[] = [7, 30, 90];

/* ---- Transaksi: angka dari pesanan checkout ---- */
function TransactionSection() {
  const [range, setRange] = useState<MetricRange>(30);
  const [chartMode, setChartMode] = useState<'orders' | 'gmv'>('orders');
  // Hasil disimpan bersama rentangnya; selama rentang berbeda, kartu menampilkan status memuat.
  const [result, setResult] = useState<{ range: MetricRange; metrics?: PlatformMetrics; error?: string } | null>(null);

  useEffect(() => {
    let active = true;
    getPlatformMetrics(range)
      .then((metrics) => { if (active) setResult({ range, metrics }); })
      .catch((err: Error) => { if (active) setResult({ range, error: err.message || 'Data transaksi belum dapat dimuat.' }); });
    return () => { active = false; };
  }, [range]);

  const current = result?.range === range ? result : null;
  const metrics = current?.metrics ?? null;
  const error = current?.error ?? '';
  const busy = !metrics;

  return (
    <section id="transaksi" className={styles.section} aria-labelledby="section-transaksi">
      <div className={styles.sectionHead}>
        <div>
          <h2 id="section-transaksi" className={styles.sectionTitle}>Transaksi</h2>
          <p className={styles.sectionNote}>
            Pesanan dari keranjang dan checkout. GMV adalah nilai produk pesanan lunas setelah diskon, tanpa ongkir dan pesanan batal.
          </p>
        </div>
        <div className={styles.filterPills} role="group" aria-label="Rentang waktu transaksi">
          {RANGES.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={range === days}
              className={`${styles.filterPill} ${range === days ? styles.filterPillActive : ''}`}
              onClick={() => setRange(days)}
            >
              {days} hari
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className={styles.errorBox} role="alert">{error}</p>
      ) : (
        <>
          <div className={styles.statGrid}>
            <StatCard label="Pesanan" value={metrics?.orders.toLocaleString('id-ID') ?? '—'} loading={busy} />
            <StatCard label="GMV" value={metrics ? money(metrics.gmv) : '—'} loading={busy} />
            <StatCard label="Batal / kedaluwarsa" value={metrics?.cancelled.toLocaleString('id-ID') ?? '—'} loading={busy} />
            <StatCard label="Penjual aktif" value={metrics?.activeSellers.toLocaleString('id-ID') ?? '—'} loading={busy} />
          </div>

          {metrics && <dl className={styles.transactionDetails}>
            <div><dt>Pesanan selesai</dt><dd>{metrics.completed.toLocaleString('id-ID')}</dd></div>
            <div><dt>Rata-rata nilai barang per pesanan lunas</dt><dd>{metrics.paidOrders ? money(Math.round(metrics.gmv / metrics.paidOrders)) : '—'}</dd></div>
            <div><dt>Bukti QRIS menunggu pemeriksaan</dt><dd>{metrics.pendingProof.toLocaleString('id-ID')}</dd></div>
            <div><dt>Pengembalian dana menunggu</dt><dd>{metrics.pendingRefund.toLocaleString('id-ID')}</dd></div>
          </dl>}
          <div className={styles.card}>
            <div className={styles.cardHead} style={{ flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <h4 className={styles.cardTitle}>Tren Transaksi Harian</h4>
                <div className={styles.filterPills} role="group" aria-label="Isi grafik transaksi">
                  <button
                    type="button"
                    aria-pressed={chartMode === 'orders'}
                    className={`${styles.filterPill} ${chartMode === 'orders' ? styles.filterPillActive : ''}`}
                    onClick={() => setChartMode('orders')}
                  >
                    Pesanan
                  </button>
                  <button
                    type="button"
                    aria-pressed={chartMode === 'gmv'}
                    className={`${styles.filterPill} ${chartMode === 'gmv' ? styles.filterPillActive : ''}`}
                    onClick={() => setChartMode('gmv')}
                  >
                    GMV
                  </button>
                </div>
              </div>
              <div className={styles.legend}>
                {(chartMode === 'orders' ? ORDER_SERIES : GMV_SERIES).map((item) => (
                  <span key={item.key} className={styles.legendItem}>
                    <span className={styles.dot} style={{ background: item.color }} /> {item.label}
                  </span>
                ))}
              </div>
            </div>
            {busy ? (
              <div className={styles.skeleton} style={{ height: 200, borderRadius: 8 }} />
            ) : chartMode === 'orders' ? (
              <TrendChart rows={metrics.trend} series={ORDER_SERIES} />
            ) : (
              <TrendChart rows={metrics.trend} series={GMV_SERIES} format={money} />
            )}
          </div>
        </>
      )}
    </section>
  );
}

/* ============================================================
   Main Page
   ============================================================ */
export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [trendRange, setTrendRange] = useState<MetricRange>(30);
  const [topItemsFilter, setTopItemsFilter] = useState<'all' | 'produk' | 'jasa'>('all');
  const [topItemsFromDb, setTopItemsFromDb] = useState<PopularItem[]>([]);
  // Layout admin baru merender halaman setelah superadmin terkonfirmasi, jadi UID sudah ada.
  const uid = useAuth().user?.uid;

  // Analitik dipantau berkala; item populer dari cache katalog server (angka klik bisa tertinggal ≤15 menit).
  useEffect(() => {
    let active = true;
    const unsub = subscribeAnalytics(
      (data) => { setStats(data); setLoading(false); },
      () => { setLoading(false); },
      uid,
    );

    fetch('/api/catalog/popular')
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items: PopularItem[] }) => { if (active) setTopItemsFromDb(data.items ?? []); })
      .catch((err) => console.error('[admin] item populer:', err));

    return () => { active = false; unsub(); };
  }, [uid]);

  // Hitung max untuk progress bar channel
  const channelEntries = stats
    ? (Object.entries(stats.eventTypeCounts) as [EventType, number][])
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
    : [];
  const maxChannel = channelEntries[0]?.[1] ?? 1;

  return (
    <div className={styles.wrapper}>

      {/* ===== HEADER ===== */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Analitik PALUGADA</h1>
          <p className={styles.sectionNote}>Pantau transaksi dan aktivitas toko untuk menentukan prioritas hari ini.</p>
        </div>
      </div>

      <nav className={styles.dashboardSections} aria-label="Bagian analitik">
        <a href="#transaksi">Transaksi</a>
        <a href="#operasional">Operasional</a>
        <a href="#prakiraan">Prakiraan besok</a>
        <a href="#minat-pengunjung">Minat pengunjung</a>
      </nav>
      <TransactionSection />
      <OperationsOverview />

      <section id="minat-pengunjung" className={styles.section} aria-labelledby="section-minat">
      <div className={styles.sectionHead}>
        <div>
          <h2 id="section-minat" className={styles.sectionTitle}>Minat pengunjung</h2>
          <p className={styles.sectionNote}>
            Kunjungan dan klik di katalog. Jasa dan Ojek masih dihubungi lewat WhatsApp, jadi klik WhatsApp tetap dihitung di sini.
          </p>
        </div>
      </div>

      {/* ===== PBI-18: STAT CARDS ===== */}
      <div className={styles.statGrid}>
        <StatCard
          label="Total Sesi Pengunjung"
          value={stats?.totalSessions.toLocaleString('id-ID') ?? '—'}
          loading={loading}
          delta={stats?.deltas.sessions.delta ?? '0%'}
          dir={stats?.deltas.sessions.dir ?? 'up'}
        />
        <StatCard
          label="Total Event Tercatat"
          value={stats?.totalEvents.toLocaleString('id-ID') ?? '—'}
          loading={loading}
          delta={stats?.deltas.events.delta ?? '0%'}
          dir={stats?.deltas.events.dir ?? 'up'}
        />
        <StatCard
          label="Klik WhatsApp"
          value={stats?.eventTypeCounts.WHATSAPP_CLICK.toLocaleString('id-ID') ?? '—'}
          loading={loading}
          delta={stats?.deltas.waClicks.delta ?? '0%'}
          dir={stats?.deltas.waClicks.dir ?? 'up'}
        />
        <StatCard
          label="Klik Marketplace"
          value={stats?.eventTypeCounts.MARKETPLACE_CLICK.toLocaleString('id-ID') ?? '—'}
          loading={loading}
          delta={stats?.deltas.mpClicks.delta ?? '0%'}
          dir={stats?.deltas.mpClicks.dir ?? 'down'}
        />
      </div>

      {/* ===== CHART ROW ===== */}
      <div className={styles.chartRow}>
        {/* Line chart — tren visual */}
        <div className={styles.card}>
          <div className={styles.cardHead} style={{ flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <h4 className={styles.cardTitle}>Tren Aktivitas</h4>
              <div className={styles.filterPills} role="group" aria-label="Rentang waktu tren aktivitas">
                {RANGES.map((days) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={trendRange === days}
                    className={`${styles.filterPill} ${trendRange === days ? styles.filterPillActive : ''}`}
                    onClick={() => setTrendRange(days)}
                  >
                    {days} hari
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.legend}>
              <span className={styles.legendItem}>
                <span className={styles.dot} style={{ background: '#05472B' }} /> Pengunjung
              </span>
              <span className={styles.legendItem}>
                <span className={styles.dot} style={{ background: '#00C0A3' }} /> Klik Item
              </span>
            </div>
          </div>
          {loading ? (
            <div className={styles.skeleton} style={{ height: 200, borderRadius: 8 }} />
          ) : (
            <TrendChart rows={(stats?.dailyStats ?? []).slice(-trendRange)} series={VISITOR_SERIES} />
          )}
        </div>

        {/* PBI-20: Channel Analytics bar chart */}
        <div className={styles.card}>
          <h4 className={styles.cardTitle}>Aktivitas paling sering</h4>
          <div className={styles.barList}>
            {loading ? (
              [1, 2, 3, 4].map((i) => <div key={i} className={`${styles.barRow} ${styles.skeleton}`} style={{ height: 36 }} />)
            ) : channelEntries.length === 0 ? (
              <p className={styles.emptyText}>Belum ada data.</p>
            ) : (
              channelEntries.map(([ch, val]) => (
                <div key={ch} className={styles.barRow}>
                  <span className={styles.barName}>{EVENT_LABELS[ch]}</span>
                  <div className={styles.barTrack}>
                    <div
                      className={`${styles.barFill} ${styles[`fill_${EVENT_COLORS[ch]}`]}`}
                      style={{ width: `${(val / maxChannel) * 100}%` }}
                    />
                  </div>
                  <span className={styles.barVal}>{val}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ===== PBI-19: TOP ITEMS ROW ===== */}
      <div className={styles.topRow}>
        {/* Top Products & Services */}
        <div className={styles.card}>
          <div className={styles.cardHead} style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <h4 className={styles.cardTitle}>Produk / Jasa Paling Populer</h4>
            <div className={styles.filterPills}>
              <button
                type="button"
                className={`${styles.filterPill} ${topItemsFilter === 'all' ? styles.filterPillActive : ''}`}
                onClick={() => setTopItemsFilter('all')}
              >
                Semua
              </button>
              <button
                type="button"
                className={`${styles.filterPill} ${topItemsFilter === 'produk' ? styles.filterPillActive : ''}`}
                onClick={() => setTopItemsFilter('produk')}
              >
                Produk
              </button>
              <button
                type="button"
                className={`${styles.filterPill} ${topItemsFilter === 'jasa' ? styles.filterPillActive : ''}`}
                onClick={() => setTopItemsFilter('jasa')}
              >
                Jasa
              </button>
            </div>
          </div>
          <div className={styles.itemList}>
            {loading ? (
              [1, 2, 3, 4, 5, 6].map((i) => <div key={i} className={`${styles.itemRow} ${styles.skeleton}`} style={{ height: 44 }} />)
            ) : (() => {
              const rawList: { name: string; businessName?: string; count: number; thumb?: string | null; type: 'produk' | 'jasa' }[] =
                topItemsFromDb.length > 0
                  ? topItemsFromDb
                  : (stats?.topProducts ?? []).map((p) => ({
                      name: p.name,
                      businessName: 'UMKM Banjarsari',
                      count: p.count,
                      thumb: null,
                      type: p.type || 'produk',
                    }));

              const displayList = rawList
                .filter((it) => (topItemsFilter === 'all' ? true : it.type === topItemsFilter))
                .slice(0, 6);

              if (displayList.length === 0) {
                return <p className={styles.emptyText}>Belum ada data.</p>;
              }

              return displayList.map((it, i) => (
                <div key={i} className={`${styles.itemRow} ${i > 0 ? styles.itemRowBorder : ''}`}>
                  <span className={styles.rank}>#{i + 1}</span>
                  {it.thumb ? (
                    <img
                      src={it.thumb}
                      alt={it.name}
                      style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                    />
                  ) : (
                    <div
                      className={styles.itemThumb}
                      style={{ background: ['#AADCAB', '#05472B', '#00C0A3', '#013020', '#CDFF00', '#AADCAB'][i % 6] }}
                    />
                  )}
                  <div className={styles.itemMeta}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span className={styles.itemName} title={it.name}>{it.name}</span>
                      <span className={it.type === 'jasa' ? styles.badgeJasa : styles.badgeProduk}>
                        {it.type === 'jasa' ? 'Jasa' : 'Produk'}
                      </span>
                    </div>
                    <div className={styles.itemSub}>{it.businessName || 'UMKM Banjarsari'}</div>
                  </div>
                  <span className={styles.itemClicks}>{it.count}</span>
                </div>
              ));
            })()}
          </div>
        </div>

        {/* Top Businesses */}
        <div className={styles.card}>
          <h4 className={styles.cardTitle}>UMKM Terpopuler</h4>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 0' }}>
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className={styles.skeleton} style={{ height: 28, borderRadius: 4 }} />
              ))}
            </div>
          ) : (
            <UMKMPieChart data={stats?.topBusinesses ?? []} />
          )}
        </div>
      </div>

      {/* ===== EVENT LOG TABLE ===== */}
      <div className={styles.tableWrap}>
        <div className={styles.tableHead}>
          <div>
            <h4 className={styles.tableTitle}>Aktivitas Pengunjung Terkini</h4>
          </div>
          <span className={styles.liveChip}><Icon icon={Circle} size={8} fill /> Live</span>
        </div>
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Tipe Event</th>
                <th>Produk / Layanan</th>
                <th>UMKM</th>
                <th>Detail / Tujuan</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} className={styles.tdCenter}>Memuat data...</td></tr>
              ) : stats?.recentEvents.filter(r => r.event_type !== 'PAGE_VIEW').length === 0 ? (
                <tr><td colSpan={5} className={styles.tdCenter}>
                  Belum ada aktivitas pengunjung tercatat.
                </td></tr>
              ) : (
                stats?.recentEvents
                  .filter(r => r.event_type !== 'PAGE_VIEW')
                  .map((r) => (
                    <tr key={r.event_id}>
                      <td className={styles.tdMono} style={{ whiteSpace: 'nowrap' }}>
                        {r.createdAt
                          ? new Date(r.createdAt).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td><span className={styles.tag}>{EVENT_LABELS[r.event_type] || r.event_type}</span></td>
                      <td className={styles.tdBold}>
                        {r.itemName || r.product_id || r.service_id || '—'}
                      </td>
                      <td>{r.businessName || r.business_id || '—'}</td>
                      <td className={styles.tdMono} style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {r.destination_url
                          ? <a href={r.destination_url} target="_blank" rel="noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'none' }}>
                              {r.destination_url}
                            </a>
                          : '—'}
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      </section>

    </div>
  );
}
