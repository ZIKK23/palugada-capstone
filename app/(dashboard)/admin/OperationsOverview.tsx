'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Bike, Boxes, ClipboardList, PackageSearch, Store } from 'lucide-react';
import { getAdminOperations } from '@/lib/account/admin-shops';
import type { AdminOperations } from '@/lib/marketplace/admin-metrics';
import styles from './dashboard.module.css';

const number = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 });
const date = (value: string) => new Intl.DateTimeFormat('id-ID', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
}).format(new Date(value + 'T00:00:00+07:00'));
const shortTimestamp = (value: number) => new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
}).format(value);
const PAGE_SIZE = 10;

export function Forecast({ forecast }: { forecast: AdminOperations['forecast'] }) {
  const [keyword, setKeyword] = useState('');
  const [shortageOnly, setShortageOnly] = useState(false);
  const [page, setPage] = useState(1);

  const query = keyword.trim().toLocaleLowerCase('id');
  const matches = forecast.rows.filter(row => (!shortageOnly || row.shortage)
    && (row.name.toLocaleLowerCase('id').includes(query) || row.shop.toLocaleLowerCase('id').includes(query)));
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return <section id="prakiraan-besok" className={styles.section} aria-labelledby="section-prakiraan">
    <div className={styles.sectionHead}>
      <div>
        <h2 id="section-prakiraan" className={styles.sectionTitle}>Prakiraan penjualan besok</h2>
        <p className={styles.sectionNote}>{date(forecast.date)} · WIB</p>
      </div>
    </div>
    <div className={styles.card}>
      <p className={styles.forecastMethod}>
        Rata-rata unit pesanan selesai per hari tercatat, dari {date(forecast.from)} sampai {date(forecast.through)}.
        Minimal {forecast.minDays} hari riwayat. Stok habis dapat menekan penjualan tercatat.
      </p>
      {forecast.limited ? <p role="status" className={styles.emptyText}>
        Volume mutasi melewati batas pembacaan. Prakiraan tidak tersedia untuk jendela ini.
      </p> : <>
        <div className={styles.forecastControls}>
          <label className={styles.forecastSearch}>
            <span>Cari produk atau toko</span>
            <input type="search" value={keyword} onChange={event => { setKeyword(event.target.value); setPage(1); }} />
          </label>
          <label className={styles.forecastCheck}>
            <input type="checkbox" checked={shortageOnly} onChange={event => { setShortageOnly(event.target.checked); setPage(1); }} />
            Stok di bawah prakiraan
          </label>
        </div>

        {visible.length ? <div className={styles.forecastTableWrap}>
          <table className={styles.forecastTable}>
            <thead><tr>
              <th scope="col">Produk dan toko</th>
              <th scope="col">Terjual</th>
              <th scope="col">Besok</th>
              <th scope="col">Stok tersedia</th>
              <th scope="col">Tindak lanjut</th>
            </tr></thead>
            <tbody>
              {visible.map(row => <tr key={row.id}>
                <th scope="row">
                  <strong>{row.name}</strong>
                  {row.demo ? <small>{row.shop}</small> : <Link href={'/admin/umkm/' + encodeURIComponent(row.shopId)}>{row.shop}</Link>}
                  {row.demo && <small>Data demo</small>}
                </th>
                <td><span className={styles.forecastMobileLabel}>Terjual</span>{number(row.sold)} {row.unit}
                  <small>{row.coveredDays} hari riwayat</small>
                </td>
                <td><span className={styles.forecastMobileLabel}>Besok</span>{row.expected === null ? '—' : number(row.expected) + ' ' + row.unit}</td>
                <td><span className={styles.forecastMobileLabel}>Stok tersedia</span>{row.available === null ? '—' : number(row.available) + ' ' + row.unit}
                  <small>Minimum {number(row.minimum)}</small>
                </td>
                <td><span className={styles.forecastMobileLabel}>Tindak lanjut</span>{row.shortage
                  ? <strong className={styles.forecastPriority}>Cek tambahan stok</strong>
                  : row.expected === null ? 'Riwayat belum cukup'
                    : row.available === null ? 'Periksa pencatatan stok'
                      : row.available <= row.minimum ? 'Cek stok minimum' : 'Stok mencukupi prakiraan'}
                </td>
              </tr>)}
            </tbody>
          </table>
        </div> : <p className={styles.emptyText}>
          {forecast.rows.length ? 'Tidak ada produk yang cocok dengan pencarian.' : 'Belum ada produk aktif dari toko yang tampil.'}
        </p>}
        {totalPages > 1 && <nav className={styles.forecastPaging} aria-label="Halaman prakiraan">
          <button type="button" className={styles.btnSecondary} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button>
          <span>Halaman {currentPage} dari {totalPages}</span>
          <button type="button" className={styles.btnSecondary} disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Berikutnya</button>
        </nav>}
      </>}
    </div>
  </section>;
}

export default function OperationsOverview() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ data: AdminOperations } | { error: string } | null>(null);
  useEffect(() => {
    let active = true;
    getAdminOperations().then(data => { if (active) setResult({ data }); })
      .catch((error: Error) => { if (active) setResult({ error: error.message }); });
    return () => { active = false; };
  }, [attempt]);

  const data = result && 'data' in result ? result.data : null;
  const notReady = data ? data.activeShops - data.readyShops : 0;
  const priorities = data ? [
    { count: data.pendingApplications, label: 'pengajuan menunggu', detail: 'Periksa kelengkapan data calon penjual.', href: '/admin/pengajuan' },
    { count: notReady, label: 'toko belum siap checkout', detail: 'Tinjau pemilik, metode bayar, pemenuhan, dan ketersediaan barang.', href: '/admin/umkm' },
    { count: data.forecastShortage, label: 'produk di bawah prakiraan', detail: 'Periksa stok dan diskusikan kebutuhan besok dengan penjual.', href: '#prakiraan' },
  ].filter(item => item.count > 0) : [];

  return <>
    <section id="operasional" className={styles.section} aria-labelledby="section-operasional">
      <div className={styles.sectionHead}>
        <div>
          <h2 id="section-operasional" className={styles.sectionTitle}>Operasional toko</h2>
          <p className={styles.sectionNote}>{data ? 'Ringkasan diperbarui ' + shortTimestamp(data.generatedAt) + ' WIB' : 'Kesiapan toko, katalog, dan pengajuan'}</p>
        </div>
      </div>
      {!result && <p role="status" className={styles.emptyText}>Memuat ringkasan operasional…</p>}
      {result && 'error' in result && <div className={styles.operationError}>
        <p className={styles.errorBox} role="alert">{result.error}</p>
        <button type="button" className={styles.btnSecondary} onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Coba lagi</button>
      </div>}
      {data && <>
        <div className={styles.operationGrid}>
          {([
            [Store, 'Toko siap checkout', number(data.readyShops) + ' / ' + number(data.activeShops)],
            [Boxes, 'Produk aktif', number(data.activeProducts)],
            [PackageSearch, 'Jasa aktif', number(data.activeServices)],
            [Bike, 'Ojek aktif', number(data.activeDrivers)],
            [ClipboardList, 'Pengajuan menunggu', number(data.pendingApplications)],
            [Boxes, 'Stok di batas minimum', number(data.lowStock)],
          ] as const).map(([Icon, label, value]) => <div className={styles.operationMetric} key={label}>
            <Icon size={19} aria-hidden />
            <span>{label}</span>
            <strong>{value}</strong>
          </div>)}
        </div>
        <div className={styles.card}>
          <h3 className={styles.cardTitle}>Prioritas tindak lanjut</h3>
          {priorities.length ? <ul className={styles.operationPriorities}>
            {priorities.map(item => <li key={item.label}>
              <Link href={item.href}>
                <span><strong>{number(item.count)} {item.label}</strong><small>{item.detail}</small></span>
                <ArrowUpRight size={18} aria-hidden />
              </Link>
            </li>)}
          </ul> : <p className={styles.sectionNote}>Belum ada tindak lanjut dari indikator kesiapan, pengajuan, dan prakiraan yang tersedia.</p>}
        </div>
      </>}
    </section>
    {data && <Forecast forecast={data.forecast} />}
  </>;
}
