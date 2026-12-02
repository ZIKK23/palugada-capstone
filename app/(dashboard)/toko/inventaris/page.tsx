'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowRightLeft,
  ClipboardList,
  ImageIcon,
  Pencil,
  Plus,
  Store,
  X,
} from 'lucide-react';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import {
  INVENTORY_ITEM_TYPES,
  INVENTORY_TYPE_LABELS,
  INVENTORY_TYPE_SHORT,
  UNIT_SUGGESTIONS,
  type InventoryItem,
  type InventoryItemType,
  type InventoryOverviewData,
} from '@/lib/marketplace/inventory';
import styles from '../toko.module.css';

const movementLabels: Record<string, string> = {
  initial: 'Stok awal',
  adjusted: 'Penyesuaian',
  order_reserved: 'Dicadangkan untuk pesanan',
  order_completed: 'Pesanan selesai',
  order_released: 'Cadangan dilepas',
  purchase_received: 'Pembelian diterima',
};

const day = (time: number) =>
  new Date(time).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const decimal = (value: number) =>
  value.toLocaleString('id-ID', { maximumFractionDigits: 3 });

interface ItemFormState {
  mode: 'create' | 'edit';
  refKind: 'materials' | 'produk';
  id: string;
  name: string;
  itemType: InventoryItemType;
  unit: string;
  stock: string;
  unitCost: string;
  sellingPrice: string;
  imageUrl: string;
  archived: boolean;
  inCatalog: boolean;
}

const emptyItemForm = (): ItemFormState => ({
  mode: 'create',
  refKind: 'materials',
  id: '',
  name: '',
  itemType: 'raw_material',
  unit: 'pcs',
  stock: '',
  unitCost: '',
  sellingPrice: '',
  imageUrl: '',
  archived: false,
  inCatalog: false,
});

interface AdjustState {
  targetKey: string;
  quantity: string;
  reason: string;
}

const InventoryWorkspace = () => {
  const searchParams = useSearchParams();
  const [lowOnly, setLowOnly] = useState(searchParams.get('stok') === 'menipis');
  const [showArchived, setShowArchived] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | InventoryItemType>('all');
  const [search, setSearch] = useState('');
  const [days, setDays] = useState(7);
  const [data, setData] = useState<InventoryOverviewData | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [itemModal, setItemModal] = useState<ItemFormState | null>(null);
  const [adjustModal, setAdjustModal] = useState<AdjustState | null>(null);
  const pending = useRef<{ key: string; body: string } | null>(null);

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
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat inventaris.');
      });
    return () => { active = false; };
  }, [days, revision]);

  useEffect(() => {
    if (!itemModal && !adjustModal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setItemModal(null);
        setAdjustModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [itemModal, adjustModal, busy]);

  async function mutate(payload: Record<string, unknown>, onSuccess?: () => void) {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const body = JSON.stringify(payload);
      if (pending.current?.body !== body) pending.current = { key: crypto.randomUUID(), body };
      await marketplaceRequest('seller-inventory', 'POST', { ...payload, key: pending.current.key });
      pending.current = null;
      onSuccess?.();
      setRevision(v => v + 1);
      setNote('Perubahan inventaris berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Perubahan gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  function openCreate() {
    setError('');
    setItemModal(emptyItemForm());
  }

  function openEdit(item: InventoryItem) {
    setError('');
    setItemModal({
      mode: 'edit',
      refKind: item.refKind,
      id: item.id,
      name: item.name,
      itemType: item.itemType,
      unit: item.unit,
      stock: String(item.stock),
      unitCost: item.unitCost !== null ? String(item.unitCost) : '',
      sellingPrice: item.sellingPrice !== null ? String(item.sellingPrice) : '',
      imageUrl: item.imageUrl ?? '',
      archived: item.archived,
      inCatalog: item.inCatalog,
    });
  }

  function openAdjust(item?: InventoryItem) {
    setError('');
    setAdjustModal({
      targetKey: item ? `${item.refKind}:${item.id}` : '',
      quantity: '',
      reason: '',
    });
  }

  async function uploadItemImage(file?: File) {
    if (!file || !itemModal) return;
    setBusy(true);
    setError('');
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('Pilih gambar PNG/JPEG/WebP maksimal 5 MB.');
      }
      const encoded = await compressToWebPBase64(file, 800, 0.6);
      if (encoded.length > 400000) throw new Error('Gambar terlalu besar setelah dikompres.');
      setItemModal(curr => (curr ? { ...curr, imageUrl: encoded } : curr));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setBusy(false);
    }
  }

  function submitItem(event: FormEvent) {
    event.preventDefault();
    if (!itemModal) return;
    const unitCost = itemModal.unitCost.trim() === '' ? null : Number(itemModal.unitCost);
    const sellingPrice = itemModal.sellingPrice.trim() === '' ? null : Number(itemModal.sellingPrice);
    if (itemModal.mode === 'create') {
      const stock = itemModal.stock.trim() === '' ? 0 : Number(itemModal.stock);
      void mutate(
        {
          action: 'create_item',
          name: itemModal.name,
          itemType: itemModal.itemType,
          unit: itemModal.unit,
          stock,
          unitCost,
          sellingPrice,
          imageUrl: itemModal.imageUrl || null,
        },
        () => setItemModal(null),
      );
    } else {
      void mutate(
        {
          action: 'update_item',
          kind: itemModal.refKind,
          id: itemModal.id,
          name: itemModal.name,
          itemType: itemModal.itemType,
          unit: itemModal.unit,
          unitCost,
          sellingPrice,
          imageUrl: itemModal.imageUrl || null,
          archived: itemModal.archived,
        },
        () => setItemModal(null),
      );
    }
  }

  function submitAdjust(event: FormEvent) {
    event.preventDefault();
    if (!adjustModal || !adjustModal.targetKey) return;
    const [kind, id] = adjustModal.targetKey.split(':');
    void mutate(
      {
        action: 'adjust',
        kind,
        id,
        delta: Number(adjustModal.quantity),
        reason: adjustModal.reason,
      },
      () => setAdjustModal(null),
    );
  }

  const allItems = data?.items ?? [];
  const activeItems = allItems.filter(item => !item.archived);
  const rawCount = activeItems.filter(i => i.itemType === 'raw_material').length;
  const semiCount = activeItems.filter(i => i.itemType === 'semi_finished').length;
  const finishedCount = activeItems.filter(i => i.itemType === 'finished_goods').length;
  const lowCount = activeItems.filter(i => (i.inCatalog ? i.catalogActive && i.low : i.replenishmentEnabled && i.low)).length;
  const replNeedCount = data?.replenishment.length ?? 0;

  const filteredItems = allItems.filter(item => {
    if (!showArchived && item.archived) return false;
    if (typeFilter !== 'all' && item.itemType !== typeFilter) return false;
    if (lowOnly) {
      const matchesLow = item.inCatalog ? (item.catalogActive && item.low) : (item.replenishmentEnabled && item.low);
      if (!matchesLow) return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!item.name.toLowerCase().includes(q) && !item.unit.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const forecastProducts = (data?.products ?? []).filter(p => !lowOnly || (p.active && p.low));

  return (
    <main className={styles.workspace}>
      <header className={styles.workspaceHead}>
        <div>
          <h1 className={styles.title}>Inventaris</h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
            Manajemen Rantai Pasok · Kelola bahan mentah, setengah jadi, dan barang jadi
          </p>
        </div>
        <div className={styles.actions}>
          <Link href="/toko/pembelian" className={styles.ghostBtn}>
            <ClipboardList size={16} aria-hidden />
            Pembelian
          </Link>
          <button type="button" className={styles.ghostBtn} disabled={busy || !activeItems.length} onClick={() => openAdjust()}>
            <ArrowRightLeft size={16} aria-hidden />
            Penyesuaian Stok
          </button>
          <button type="button" className={styles.primaryBtn} disabled={busy} onClick={openCreate}>
            <Plus size={16} aria-hidden />
            Tambah Barang
          </button>
        </div>
      </header>

      {error && <p role="alert" className={styles.notice}>{error}</p>}
      {note && <p role="status" className={styles.notice}>{note}</p>}
      {!data && !error && <p role="status">Memuat inventaris…</p>}

      {data && (
        <div className={styles.stack}>
          <div className={styles.statGrid}>
            <div className={styles.statCard}>
              <span className={styles.scLabel}>Total Barang Aktif</span>
              <span className={styles.scValue}>{activeItems.length}</span>
              <span className={styles.scNote}>{rawCount} mentah · {semiCount} setengah jadi · {finishedCount} jadi</span>
            </div>
            <Link href="/toko?tab=produk" className={styles.statCard}>
              <span className={styles.scLabel}>Barang Jadi di Katalog</span>
              <span className={styles.scValue}>{activeItems.filter(i => i.inCatalog && i.catalogActive).length}</span>
              <span className={styles.scNote}>Dari {finishedCount} barang jadi</span>
            </Link>
            <button
              type="button"
              className={styles.statCard}
              style={{ textAlign: 'left' }}
              data-tone={lowCount > 0 ? 'warn' : undefined}
              onClick={() => setLowOnly(v => !v)}
            >
              <span className={styles.scLabel}>Stok Menipis</span>
              <span className={styles.scValue}>{lowCount}</span>
              <span className={styles.scNote}>{lowOnly ? 'Filter menipis aktif' : lowCount ? 'Klik untuk menyaring' : 'Stok aman'}</span>
            </button>
            <Link href="/toko/pembelian?tab=replenishment" className={styles.statCard} data-tone={replNeedCount > 0 ? 'warn' : undefined}>
              <span className={styles.scLabel}>Perlu Replenishment</span>
              <span className={styles.scValue}>{replNeedCount}</span>
              <span className={styles.scNote}>{replNeedCount ? 'Buat PO di Pembelian' : 'Semua aturan aman'}</span>
            </Link>
          </div>

          <section className={styles.tableWrap} aria-label="Daftar inventaris">
            <div className={styles.tableHead}>
              <div className={styles.cardHead}>
                <h2>Master Barang Inventaris</h2>
                <div className={styles.pillRow}>
                  <button type="button" className={styles.pill} data-active={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>
                    Semua ({allItems.filter(i => showArchived || !i.archived).length})
                  </button>
                  {INVENTORY_ITEM_TYPES.map(type => (
                    <button
                      key={type}
                      type="button"
                      className={styles.pill}
                      data-active={typeFilter === type}
                      onClick={() => setTypeFilter(type)}
                    >
                      {INVENTORY_TYPE_SHORT[type]}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.filters}>
                <label>
                  Cari barang
                  <input
                    type="search"
                    placeholder="Nama barang atau satuan…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </label>
                <label className={styles.check}>
                  <input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)} />
                  Hanya stok menipis
                </label>
                <label className={styles.check}>
                  <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
                  Tampilkan arsip
                </label>
              </div>
            </div>

            {filteredItems.length > 0 ? (
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Barang</th>
                      <th>Stok</th>
                      <th>Harga Satuan (Beli)</th>
                      <th>Harga Jual</th>
                      <th>Batas Min.</th>
                      <th><span aria-hidden>Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map(item => (
                      <tr key={`${item.refKind}:${item.id}`}>
                        <td>
                          <div className={styles.cell}>
                            {item.imageUrl ? (
                              <Image className={styles.thumb} src={item.imageUrl} width={40} height={40} unoptimized alt="" />
                            ) : (
                              <span className={styles.thumb}><ImageIcon size={18} aria-hidden /></span>
                            )}
                            <div>
                              <strong>{item.name}</strong>
                              <div className={styles.badgeRow}>
                                <span className={styles.tag} data-tone={item.itemType === 'finished_goods' ? 'aqua' : undefined}>
                                  {INVENTORY_TYPE_SHORT[item.itemType]}
                                </span>
                                {item.inCatalog && (
                                  <span className={styles.tag} data-tone={item.catalogActive ? undefined : 'off'}>
                                    {item.catalogActive ? 'Tampil di Katalog' : 'Nonaktif di Katalog'}
                                  </span>
                                )}
                                {!item.inCatalog && item.itemType === 'finished_goods' && !item.archived && (
                                  <span className={styles.tag} data-tone="off">Belum di Katalog</span>
                                )}
                                {item.archived && <span className={styles.tag} data-tone="off">Diarsipkan</span>}
                                {item.replenishmentEnabled && (
                                  <span className={styles.tag} data-tone={item.low ? 'warn' : undefined}>
                                    Replenishment{item.low ? ' · Menipis' : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td data-label="Stok" className={styles.num}>
                          {decimal(item.stock)} {item.unit}
                          {item.reserved > 0 && <p>{decimal(item.reserved)} dicadangkan</p>}
                        </td>
                        <td data-label="Harga Satuan" className={styles.num}>
                          {item.unitCost !== null ? money(item.unitCost) : '–'}
                        </td>
                        <td data-label="Harga Jual" className={styles.num}>
                          {item.sellingPrice !== null ? money(item.sellingPrice) : '–'}
                        </td>
                        <td data-label="Batas Min." className={styles.num}>
                          {item.minStock > 0 || item.replenishmentEnabled ? `${decimal(item.minStock)} ${item.unit}` : '–'}
                          {item.replenishmentEnabled && <p>Pesan {decimal(item.reorderQty)} {item.unit}</p>}
                        </td>
                        <td>
                          <div className={styles.actions}>
                            <button type="button" className={styles.iconBtn} title="Edit barang" aria-label={`Edit ${item.name}`} onClick={() => openEdit(item)}>
                              <Pencil size={15} aria-hidden />
                            </button>
                            {!item.archived && (
                              <button type="button" className={styles.iconBtn} title="Sesuaikan stok" aria-label={`Sesuaikan stok ${item.name}`} onClick={() => openAdjust(item)}>
                                <ArrowRightLeft size={15} aria-hidden />
                              </button>
                            )}
                            {!item.inCatalog && item.itemType === 'finished_goods' && !item.archived && (
                              <Link href={`/toko?tab=produk&publish=${encodeURIComponent(item.id)}`} className={styles.ghostBtn} style={{ minHeight: 38, padding: '6px 12px', fontSize: 12 }}>
                                <Store size={14} aria-hidden />
                                Tampilkan
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.empty}>
                {allItems.length
                  ? 'Tidak ada barang yang sesuai filter.'
                  : 'Belum ada barang di inventaris. Klik Tambah Barang untuk memulai.'}
              </p>
            )}
          </section>

          <section className={styles.tableWrap} aria-label="Estimasi kebutuhan 14 hari">
            <div className={styles.tableHead}>
              <div className={styles.cardHead}>
                <h2>Estimasi Kebutuhan Penjualan (14 Hari)</h2>
                <label className={styles.period}>
                  Target hari stok
                  <select value={days} onChange={event => setDays(Number(event.target.value))}>
                    {[3, 7, 14, 21, 30].map(value => (
                      <option key={value} value={value}>{value} hari</option>
                    ))}
                  </select>
                </label>
              </div>
              <p>
                Dasar estimasi: penjualan selesai {day(data.salesWindow.start)} – {day(data.salesWindow.end - 1)} (14 hari kalender terakhir, WIB, tanpa hari ini).
                Rata-rata = terjual ÷ hari histori. Target = rata-rata × {data.targetDays} hari. Tambah = target − stok tersedia. Angka ini perkiraan tambahan untuk membantu keputusan pembelian.
              </p>
            </div>
            {forecastProducts.length > 0 ? (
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
                    </tr>
                  </thead>
                  <tbody>
                    {forecastProducts.map(product => (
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.empty}>Belum ada produk katalog untuk estimasi penjualan.</p>
            )}
          </section>

          <section className={styles.tableWrap} aria-label="Mutasi stok terbaru">
            <div className={styles.tableHead}>
              <h2>Mutasi Stok Terbaru</h2>
            </div>
            {data.movements.length > 0 ? (
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Barang</th>
                      <th>Jenis</th>
                      <th>Perubahan</th>
                      <th>Cadangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.movements.map(item => (
                      <tr key={item.id}>
                        <td>
                          <div>
                            <strong>{item.name}</strong>
                            <p>{new Date(item.createdAt).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' })}</p>
                            {item.reason && <p>{item.reason}</p>}
                            {item.source_id && (item.action.startsWith('order_') ? (
                              <Link className={styles.link} href={`/toko/penjualan?id=${encodeURIComponent(item.source_id)}`}>
                                Pesanan #{item.source_id.slice(0, 8)}
                              </Link>
                            ) : (
                              <Link className={styles.link} href="/toko/pembelian">
                                Pembelian #{item.source_id.slice(0, 8)}
                              </Link>
                            ))}
                          </div>
                        </td>
                        <td data-label="Jenis">
                          <span className={styles.tag}>{movementLabels[item.action] ?? item.action.replaceAll('_', ' ')}</span>
                        </td>
                        <td data-label="Perubahan" className={styles.num}>{item.delta > 0 ? `+${item.delta}` : item.delta}</td>
                        <td data-label="Cadangan" className={styles.num}>{item.reservedDelta || '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.empty}>Belum ada mutasi stok.</p>
            )}
          </section>
        </div>
      )}

      {/* Modal Tambah / Edit Barang */}
      {itemModal && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="item-modal-title"
          onClick={e => { if (e.target === e.currentTarget && !busy) setItemModal(null); }}
        >
          <form className={styles.modalCard} onSubmit={submitItem}>
            <div className={styles.modalHead}>
              <h2 id="item-modal-title">{itemModal.mode === 'create' ? 'Tambah Barang Inventaris' : 'Edit Barang Inventaris'}</h2>
              <button type="button" className={styles.iconBtn} disabled={busy} aria-label="Tutup" onClick={() => setItemModal(null)}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.columns}>
                <label>
                  Nama barang *
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={itemModal.name}
                    onChange={e => setItemModal(c => (c ? { ...c, name: e.target.value } : c))}
                    placeholder="Contoh: Tepung Terigu, Adonan Kue, Kopi Botol"
                  />
                </label>
                <label>
                  Kategori barang *
                  <select
                    required
                    disabled={itemModal.inCatalog}
                    value={itemModal.itemType}
                    onChange={e => setItemModal(c => (c ? { ...c, itemType: e.target.value as InventoryItemType } : c))}
                  >
                    {INVENTORY_ITEM_TYPES.map(type => (
                      <option key={type} value={type}>{INVENTORY_TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Satuan *
                  <input
                    required
                    minLength={1}
                    maxLength={30}
                    list="unit-suggestions"
                    value={itemModal.unit}
                    onChange={e => setItemModal(c => (c ? { ...c, unit: e.target.value } : c))}
                    placeholder="kg, gram, liter, lembar, pcs…"
                  />
                  <datalist id="unit-suggestions">
                    {UNIT_SUGGESTIONS.map(u => <option key={u} value={u} />)}
                  </datalist>
                </label>
                {itemModal.mode === 'create' ? (
                  <label>
                    Jumlah awal (opsional)
                    <input
                      type="number"
                      min={0}
                      step="0.001"
                      value={itemModal.stock}
                      onChange={e => setItemModal(c => (c ? { ...c, stock: e.target.value } : c))}
                      placeholder="0"
                    />
                  </label>
                ) : (
                  <label>
                    Stok saat ini
                    <input disabled value={`${itemModal.stock} ${itemModal.unit} (ubah lewat Penyesuaian / Pembelian)`} />
                  </label>
                )}
                <label>
                  Harga satuan / beli (opsional, Rp)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={itemModal.unitCost}
                    onChange={e => setItemModal(c => (c ? { ...c, unitCost: e.target.value } : c))}
                    placeholder="Otomatis dipakai saat Pembelian"
                  />
                </label>
                <label>
                  Harga jual ({itemModal.inCatalog ? 'wajib untuk katalog' : 'opsional'}, Rp)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required={itemModal.inCatalog}
                    value={itemModal.sellingPrice}
                    onChange={e => setItemModal(c => (c ? { ...c, sellingPrice: e.target.value } : c))}
                    placeholder="Contoh: 15000"
                  />
                </label>
              </div>

              <label>
                Gambar barang (opsional)
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={e => void uploadItemImage(e.target.files?.[0])}
                />
                {itemModal.imageUrl && (
                  <div className={styles.actions} style={{ alignItems: 'center' }}>
                    <Image className={styles.preview} src={itemModal.imageUrl} width={120} height={120} unoptimized alt="Pratinjau barang" />
                    <button type="button" className={styles.ghostBtn} onClick={() => setItemModal(c => (c ? { ...c, imageUrl: '' } : c))}>
                      Hapus gambar
                    </button>
                  </div>
                )}
              </label>

              {itemModal.mode === 'edit' && !itemModal.inCatalog && (
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={itemModal.archived}
                    onChange={e => setItemModal(c => (c ? { ...c, archived: e.target.checked } : c))}
                  />
                  Arsipkan barang ini (sembunyikan dari pilihan pembelian & penyesuaian)
                </label>
              )}

              {itemModal.mode === 'create' && itemModal.itemType === 'finished_goods' && (
                <p className={styles.hintBox}>
                  Barang Jadi yang baru ditambahkan belum langsung tampil ke pembeli. Untuk menampilkannya di katalog toko, pilih dari menu <strong>Produk</strong> setelah disimpan.
                </p>
              )}
            </div>
            <div className={styles.modalFoot}>
              <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setItemModal(null)}>
                Batal
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                {busy ? 'Menyimpan…' : 'Simpan Barang'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Penyesuaian Stok */}
      {adjustModal && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-modal-title"
          onClick={e => { if (e.target === e.currentTarget && !busy) setAdjustModal(null); }}
        >
          <form className={styles.modalCard} onSubmit={submitAdjust}>
            <div className={styles.modalHead}>
              <h2 id="adjust-modal-title">Penyesuaian Stok Manual</h2>
              <button type="button" className={styles.iconBtn} disabled={busy} aria-label="Tutup" onClick={() => setAdjustModal(null)}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className={styles.modalBody}>
              <label>
                Pilih barang *
                <select
                  required
                  value={adjustModal.targetKey}
                  onChange={e => setAdjustModal(c => (c ? { ...c, targetKey: e.target.value } : c))}
                >
                  <option value="">Pilih barang inventaris</option>
                  {activeItems.map(item => (
                    <option key={`${item.refKind}:${item.id}`} value={`${item.refKind}:${item.id}`}>
                      {item.name} ({INVENTORY_TYPE_SHORT[item.itemType]} · stok {decimal(item.stock)} {item.unit})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Perubahan jumlah *
                <input
                  type="number"
                  required
                  step={adjustModal.targetKey.startsWith('produk:') ? '1' : '0.001'}
                  value={adjustModal.quantity}
                  onChange={e => setAdjustModal(c => (c ? { ...c, quantity: e.target.value } : c))}
                  placeholder="Angka positif untuk masuk, negatif untuk keluar (mis. -2)"
                />
              </label>
              <label>
                Alasan penyesuaian * (5–300 karakter)
                <textarea
                  required
                  minLength={5}
                  maxLength={300}
                  value={adjustModal.reason}
                  onChange={e => setAdjustModal(c => (c ? { ...c, reason: e.target.value } : c))}
                  placeholder="Contoh: Hasil stok opname, bahan rusak, dipakai produksi"
                />
              </label>
            </div>
            <div className={styles.modalFoot}>
              <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setAdjustModal(null)}>
                Batal
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                {busy ? 'Menyimpan…' : 'Simpan Penyesuaian'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
};

export default function InventoryPage() {
  return (
    <Suspense fallback={<p>Memuat inventaris…</p>}>
      <InventoryWorkspace />
    </Suspense>
  );
}
