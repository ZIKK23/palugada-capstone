'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardPlus } from 'lucide-react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import type { InventoryOverviewData } from '@/lib/marketplace/inventory';
import styles from '../toko.module.css';

const day = (time: number) =>
  new Date(time).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const decimal = (value: number) =>
  value.toLocaleString('id-ID', { maximumFractionDigits: 3 });

interface SalesForecastProps {
  refreshKey?: number;
}

const SalesForecast = ({ refreshKey = 0 }: SalesForecastProps) => {
  const [days, setDays] = useState(7);
  const [lowOnly, setLowOnly] = useState(false);
  const [data, setData] = useState<InventoryOverviewData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    marketplaceRequest<InventoryOverviewData>(`seller-inventory?days=${days}`)
      .then(result => {
        if (active) {
          setData(result);
          setError('');
        }
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat estimasi kebutuhan penjualan.');
      });
    return () => { active = false; };
  }, [days, refreshKey]);

  const forecastProducts = (data?.products ?? []).filter(product => !lowOnly || (product.active && product.low));

  return (
    <section className={styles.tableWrap} aria-label="Estimasi kebutuhan 14 hari">
      <div className={styles.tableHead}>
        <div className={styles.cardHead}>
          <h2>Estimasi Kebutuhan Penjualan (14 Hari)</h2>
          <div className={styles.actions} style={{ alignItems: 'center', gap: 16 }}>
            <label className={styles.check} style={{ minHeight: 36 }}>
              <input type="checkbox" checked={lowOnly} onChange={event => setLowOnly(event.target.checked)} />
              Hanya stok menipis
            </label>
            <label className={styles.period}>
              Target hari stok
              <select value={days} onChange={event => setDays(Number(event.target.value))}>
                {[3, 7, 14, 21, 30].map(value => (
                  <option key={value} value={value}>{value} hari</option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {data && (
          <p>
            Dasar estimasi: penjualan selesai {day(data.salesWindow.start)} – {day(data.salesWindow.end - 1)} (14 hari kalender terakhir, WIB, tanpa hari ini).
            Rata-rata = terjual ÷ hari histori. Target = rata-rata × {data.targetDays} hari. Tambah = target − stok tersedia. Angka ini perkiraan tambahan untuk membantu keputusan pembelian.
          </p>
        )}
      </div>

      {error && <p role="alert" className={styles.empty}>{error}</p>}
      {!data && !error && <p role="status" className={styles.empty}>Memuat estimasi penjualan…</p>}
      {data && (
        forecastProducts.length > 0 ? (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Produk Katalog</th>
                  <th>Tersedia</th>
                  <th>Dicadangkan</th>
                  <th>Minimum</th>
                  <th>Target</th>
                  <th>Saran Tambah</th>
                  <th><span aria-hidden>Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {forecastProducts.map(product => {
                  const suggestedQty = Math.max(1, Math.ceil(product.recommendation));
                  const poHref = `/toko/pembelian?newPo=1&productId=${encodeURIComponent(product.id)}&qty=${suggestedQty}`;
                  return (
                    <tr key={product.id}>
                      <td>
                        <div>
                          <strong>{product.name}</strong>{' '}
                          {product.low && <span className={styles.tag} data-tone="warn">Stok menipis</span>}
                          <p>
                            Terjual {product.sold} {product.unit} · rata-rata {decimal(product.average)} {product.unit}/hari
                            {product.averageDays > 0 && ` (dibagi ${product.averageDays} hari)`}
                          </p>
                          {product.coveredDays < 14 && (
                            <p>
                              Estimasi awal:{' '}
                              {!product.historyKnown
                                ? 'awal pencatatan stok tidak diketahui'
                                : product.coveredDays
                                  ? `histori baru ${product.coveredDays} dari 14 hari`
                                  : 'stok baru mulai dicatat hari ini'}.
                            </p>
                          )}
                        </div>
                      </td>
                      <td data-label="Tersedia" className={styles.num}>{product.available} {product.unit}</td>
                      <td data-label="Dicadangkan" className={styles.num}>{product.reserved}</td>
                      <td data-label="Minimum" className={styles.num}>{product.minimum}</td>
                      <td data-label="Target" className={styles.num}>{product.target} {product.unit}</td>
                      <td data-label="Saran Tambah" className={styles.num}>{product.recommendation} {product.unit}</td>
                      <td>
                        <div className={styles.actions}>
                          <Link
                            href={poHref}
                            className={styles.ghostBtn}
                            aria-label={`Buat Purchase Order untuk ${product.name}`}
                          >
                            <ClipboardPlus size={14} aria-hidden />
                            Buat PO
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.empty}>
            {lowOnly
              ? 'Tidak ada produk katalog dengan stok menipis.'
              : 'Belum ada produk katalog untuk estimasi penjualan.'}
          </p>
        )
      )}
    </section>
  );
};

export default SalesForecast;
