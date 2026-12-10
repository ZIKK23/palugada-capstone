'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Boxes,
  Check,
  ClipboardList,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import { jakartaDate } from '@/lib/marketplace/dates';
import {
  INVENTORY_ITEM_TYPES,
  INVENTORY_TYPE_LABELS,
  INVENTORY_TYPE_SHORT,
  UNIT_SUGGESTIONS,
  type InventoryItem,
  type InventoryItemType,
  type InventoryOverviewData,
  type PurchaseOrder,
  type ReplenishmentItem,
} from '@/lib/marketplace/inventory';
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

interface PoDraftLine {
  uid: string;
  mode: 'existing' | 'new';
  itemKey: string; // `${refKind}:${id}`
  name: string;
  itemType: InventoryItemType;
  unit: string;
  quantity: string;
  unitCost: string;
}

const createEmptyLine = (): PoDraftLine => ({
  uid: crypto.randomUUID(),
  mode: 'existing',
  itemKey: '',
  name: '',
  itemType: 'raw_material',
  unit: 'pcs',
  quantity: '1',
  unitCost: '',
});

interface ReplOverride {
  selected: boolean;
  vendorId: string;
  quantity: string;
  unitCost: string;
}

interface ReplRuleModal {
  item: InventoryItem;
  enabled: boolean;
  minStock: string;
  reorderQty: string;
  defaultVendorId: string;
}

const PurchasingWorkspace = () => {
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<'po' | 'replenishment'>(
    searchParams.get('tab') === 'replenishment' ? 'replenishment' : 'po',
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'menunggu' | 'diterima' | 'dibatalkan'>('all');
  const [ruleSearch, setRuleSearch] = useState('');
  const [ruleTypeFilter, setRuleTypeFilter] = useState<'all' | InventoryItemType>('all');
  const [days, setDays] = useState(7);
  const [data, setData] = useState<InventoryOverviewData | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  // Modal buat PO multi-item
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poVendorId, setPoVendorId] = useState('');
  const [poDate, setPoDate] = useState('');
  const [poRef, setPoRef] = useState('');
  const [poLines, setPoLines] = useState<PoDraftLine[]>([]);

  // Modal konfirmasi terima / batal PO
  const [receiveTarget, setReceiveTarget] = useState<PurchaseOrder | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PurchaseOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Modal pengaturan aturan replenishment per barang
  const [ruleModal, setRuleModal] = useState<ReplRuleModal | null>(null);

  // Pilihan & override rekomendasi replenishment
  const [replEdits, setReplEdits] = useState<Record<string, ReplOverride>>({});

  const pending = useRef<{ key: string; body: string } | null>(null);
  const autoOpenedPo = useRef(false);
  // Dibaca sekali saat halaman dibuka: parameter ini dihapus dari alamat setelah form PO terbuka.
  const [{ wantNewPo, prefillProductId, prefillQtyParam }] = useState(() => ({
    wantNewPo: searchParams.get('newPo') === '1',
    prefillProductId: searchParams.get('productId') ?? '',
    prefillQtyParam: searchParams.get('qty') ?? '',
  }));

  useEffect(() => {
    let active = true;
    marketplaceRequest<InventoryOverviewData>(`seller-inventory?days=${days}`)
      .then(result => {
        if (!active) return;
        setData(result);
        setError('');
        setReplEdits(prev => {
          const next: Record<string, ReplOverride> = {};
          for (const rec of result.replenishment) {
            const k = `${rec.refKind}:${rec.id}`;
            next[k] = prev[k] ?? {
              selected: false,
              vendorId: rec.defaultVendorId ?? (result.vendors[0]?.id ?? ''),
              quantity: String(rec.reorderQty),
              unitCost: rec.unitCost !== null ? String(rec.unitCost) : '',
            };
          }
          return next;
        });
        if (wantNewPo && !autoOpenedPo.current && result.vendors.length > 0) {
          autoOpenedPo.current = true;
          const matched = prefillProductId
            ? result.items.find(item => !item.archived && item.refKind === 'produk' && item.id === prefillProductId)
            : undefined;
          const parsedQty = Number(prefillQtyParam);
          const safeQty = Number.isFinite(parsedQty) && parsedQty > 0 ? String(Math.ceil(parsedQty)) : '1';
          setTab('po');
          setPoVendorId(matched?.defaultVendorId ?? result.vendors[0].id);
          setPoDate(jakartaDate(result.salesWindow.end));
          setPoRef(matched ? 'Estimasi kebutuhan penjualan 14 hari' : '');
          setPoLines([
            matched
              ? {
                  ...createEmptyLine(),
                  itemKey: `produk:${matched.id}`,
                  unit: matched.unit,
                  quantity: safeQty,
                  unitCost: matched.unitCost !== null ? String(matched.unitCost) : '',
                }
              : createEmptyLine(),
          ]);
          setPoModalOpen(true);
          // Supaya muat ulang atau tombol Kembali tidak membuka form PO yang sama lagi.
          const url = new URL(window.location.href);
          ['newPo', 'productId', 'qty'].forEach(key => url.searchParams.delete(key));
          window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
        }
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat data pembelian.');
      });
    return () => { active = false; };
  }, [days, revision, wantNewPo, prefillProductId, prefillQtyParam]);

  useEffect(() => {
    const anyModal = poModalOpen || Boolean(receiveTarget) || Boolean(cancelTarget) || Boolean(ruleModal);
    if (!anyModal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setPoModalOpen(false);
        setReceiveTarget(null);
        setCancelTarget(null);
        setRuleModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [poModalOpen, receiveTarget, cancelTarget, ruleModal, busy]);

  async function mutate(payload: Record<string, unknown>, message: string, onSuccess?: () => void) {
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
      setNote(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Perubahan gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  const activeItems = (data?.items ?? []).filter(item => !item.archived);
  const itemByKey = new Map(activeItems.map(item => [`${item.refKind}:${item.id}`, item]));
  const todayJakarta = data ? jakartaDate(data.salesWindow.end) : '';

  function openNewPo() {
    setError('');
    setPoVendorId(data?.vendors[0]?.id ?? '');
    setPoDate(todayJakarta);
    setPoRef('');
    setPoLines([createEmptyLine()]);
    setPoModalOpen(true);
  }

  function updatePoLine(uid: string, patch: Partial<PoDraftLine>) {
    setPoLines(lines => lines.map(line => (line.uid === uid ? { ...line, ...patch } : line)));
  }

  function handleSelectExistingItem(uid: string, key: string) {
    const picked = itemByKey.get(key);
    updatePoLine(uid, {
      itemKey: key,
      unit: picked?.unit ?? 'pcs',
      unitCost: picked?.unitCost !== null && picked?.unitCost !== undefined ? String(picked.unitCost) : '',
    });
  }

  function submitPo(event: FormEvent) {
    event.preventDefault();
    if (!poVendorId || !poLines.length) return;
    const payloadItems = poLines.map(line => {
      if (line.mode === 'new') {
        return {
          mode: 'new',
          name: line.name,
          itemType: line.itemType,
          unit: line.unit,
          quantity: Number(line.quantity),
          unitCost: Number(line.unitCost),
        };
      }
      const [itemKind, itemId] = line.itemKey.split(':');
      return {
        mode: 'existing',
        itemKind,
        itemId,
        quantity: Number(line.quantity),
        unitCost: Number(line.unitCost),
      };
    });

    void mutate(
      {
        action: 'purchase',
        vendorId: poVendorId,
        purchasedAt: poDate,
        reference: poRef,
        source: 'manual',
        items: payloadItems,
      },
      'Purchase Order berhasil dibuat (status Menunggu).',
      () => setPoModalOpen(false),
    );
  }

  function confirmReceive() {
    if (!receiveTarget) return;
    void mutate(
      { action: 'receive', id: receiveTarget.id },
      'Barang diterima: stok bertambah dan kas keluar tercatat di Keuangan.',
      () => setReceiveTarget(null),
    );
  }

  function submitCancel(event: FormEvent) {
    event.preventDefault();
    if (!cancelTarget) return;
    void mutate(
      { action: 'cancel_purchase', id: cancelTarget.id, reason: cancelReason },
      'Purchase Order dibatalkan.',
      () => {
        setCancelTarget(null);
        setCancelReason('');
      },
    );
  }

  function openRuleModal(item: InventoryItem) {
    setError('');
    setRuleModal({
      item,
      enabled: item.replenishmentEnabled,
      minStock: String(item.minStock),
      reorderQty: String(item.reorderQty > 0 ? item.reorderQty : 1),
      defaultVendorId: item.defaultVendorId ?? '',
    });
  }

  function submitRule(event: FormEvent) {
    event.preventDefault();
    if (!ruleModal) return;
    void mutate(
      {
        action: 'set_replenishment',
        kind: ruleModal.item.refKind,
        id: ruleModal.item.id,
        enabled: ruleModal.enabled,
        minStock: Number(ruleModal.minStock || 0),
        reorderQty: Number(ruleModal.reorderQty || 0),
        defaultVendorId: ruleModal.defaultVendorId || null,
      },
      `Aturan replenishment untuk ${ruleModal.item.name} disimpan.`,
      () => setRuleModal(null),
    );
  }

  function createReplenishmentPos(records: ReplenishmentItem[]) {
    if (!records.length) return;
    const reqItems = [];
    for (const rec of records) {
      const k = `${rec.refKind}:${rec.id}`;
      const edit = replEdits[k];
      const vendorId = edit?.vendorId || rec.defaultVendorId || '';
      const quantity = Number(edit?.quantity ?? rec.reorderQty);
      const unitCost = Number(edit?.unitCost ?? rec.unitCost ?? 0);
      if (!vendorId) {
        setError(`Pilih vendor untuk "${rec.name}" sebelum membuat PO.`);
        return;
      }
      if (!Number.isFinite(unitCost) || unitCost <= 0) {
        setError(`Isi harga satuan (Rp) untuk "${rec.name}" sebelum membuat PO.`);
        return;
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        setError(`Jumlah pesan untuk "${rec.name}" harus lebih dari 0.`);
        return;
      }
      reqItems.push({
        itemKind: rec.refKind,
        itemId: rec.id,
        vendorId,
        quantity,
        unitCost,
      });
    }
    void mutate(
      {
        action: 'create_replenishment_pos',
        purchasedAt: todayJakarta,
        reference: 'Replenishment stok',
        items: reqItems,
      },
      `${reqItems.length} item replenishment berhasil dibuat menjadi Purchase Order (Menunggu).`,
      () => setTab('po'),
    );
  }

  const poTotal = poLines.reduce((sum, line) => {
    const qty = Number(line.quantity);
    const cost = Number(line.unitCost);
    return sum + (Number.isFinite(qty) && Number.isFinite(cost) && qty > 0 && cost > 0 ? Math.round(qty * cost) : 0);
  }, 0);

  const purchases = data?.purchases ?? [];
  const filteredPurchases = purchases.filter(po => statusFilter === 'all' || po.status === statusFilter);
  const waitingPoCount = purchases.filter(po => po.status === 'menunggu').length;
  const replenishmentList = data?.replenishment ?? [];
  const selectedRepl = replenishmentList.filter(rec => replEdits[`${rec.refKind}:${rec.id}`]?.selected);

  const filteredRuleItems = activeItems.filter(item => {
    if (ruleTypeFilter !== 'all' && item.itemType !== ruleTypeFilter) return false;
    if (ruleSearch.trim() && !item.name.toLowerCase().includes(ruleSearch.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <main className={styles.workspace}>
      <header className={styles.workspaceHead}>
        <div>
          <h1 className={styles.title}>Pembelian</h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
            Manajemen Rantai Pasok · Purchase Order barang masuk & replenishment otomatis
          </p>
        </div>
        <div className={styles.actions}>
          <Link href="/toko/inventaris" className={styles.ghostBtn}>
            <Boxes size={16} aria-hidden />
            Inventaris
          </Link>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={busy || !data?.vendors.length}
            onClick={openNewPo}
          >
            <Plus size={16} aria-hidden />
            Buat Purchase Order
          </button>
        </div>
      </header>

      {error && <p role="alert" className={styles.notice}>{error}</p>}
      {note && <p role="status" className={styles.notice}>{note}</p>}
      {!data && !error && <p role="status">Memuat modul pembelian…</p>}

      {data && !data.vendors.length && (
        <p className={styles.notice}>
          Belum ada vendor aktif di Kontak.{' '}
          <Link className={styles.link} href="/toko/kontak">Tambahkan vendor di menu Kontak</Link>
        </p>
      )}

      {data && (
        <div className={styles.stack}>
          <div className={styles.tabs} role="tablist" aria-label="Submenu pembelian">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'po'}
              className={styles.tabBtn}
              data-active={tab === 'po'}
              onClick={() => setTab('po')}
            >
              <ClipboardList size={15} aria-hidden />
              Purchase Order ({purchases.length})
              {waitingPoCount > 0 && <span className={styles.tag} data-tone="act">{waitingPoCount} menunggu</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'replenishment'}
              className={styles.tabBtn}
              data-active={tab === 'replenishment'}
              onClick={() => setTab('replenishment')}
            >
              <RefreshCw size={15} aria-hidden />
              Replenishment
              {replenishmentList.length > 0 && <span className={styles.tag} data-tone="warn">{replenishmentList.length} perlu dipesan</span>}
            </button>
          </div>

          {tab === 'po' && (
            <section className={styles.tableWrap} aria-label="Riwayat purchase order">
              <div className={styles.tableHead}>
                <div className={styles.cardHead}>
                  <h2>Daftar Purchase Order (Barang Masuk)</h2>
                  <div className={styles.pillRow}>
                    {(['all', 'menunggu', 'diterima', 'dibatalkan'] as const).map(st => (
                      <button
                        key={st}
                        type="button"
                        className={styles.pill}
                        data-active={statusFilter === st}
                        onClick={() => setStatusFilter(st)}
                      >
                        {st === 'all' ? 'Semua' : st.charAt(0).toUpperCase() + st.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                <p>
                  Pembelian menggunakan alur 2 tahap: buat PO (<strong>menunggu</strong>), lalu klik <strong>Terima Barang</strong> saat barang datang agar stok bertambah dan kas keluar tercatat di Keuangan.
                </p>
              </div>

              {filteredPurchases.length > 0 ? (
                <div className={styles.tableScroll}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Purchase Order</th>
                        <th>Vendor</th>
                        <th>Rincian Barang</th>
                        <th>Total</th>
                        <th>Status</th>
                        <th><span aria-hidden>Aksi</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPurchases.map(po => (
                        <tr key={po.id}>
                          <td>
                            <div>
                              <strong>PO #{po.id.slice(0, 8)}</strong>
                              <div className={styles.badgeRow}>
                                {po.source === 'replenishment' && (
                                  <span className={styles.tag} data-tone="aqua">Replenishment</span>
                                )}
                                <span className={styles.tag}>{po.items.length} baris</span>
                              </div>
                              {po.purchasedAt !== undefined && (
                                <p>
                                  Tanggal {day(po.purchasedAt)}
                                  {po.receivedAt ? ` · Diterima ${day(po.receivedAt)}` : ''}
                                </p>
                              )}
                              {po.reference && <p>Ref. {po.reference}</p>}
                              {po.cancelReason && <p>Batal: {po.cancelReason}</p>}
                            </div>
                          </td>
                          <td data-label="Vendor"><strong>{po.vendorName}</strong></td>
                          <td data-label="Rincian Barang">
                            <div className={styles.subList}>
                              {po.items.map((line, idx) => (
                                <span key={`${po.id}-${idx}`}>
                                  {line.itemName} · {decimal(line.quantity)} {line.unit} × {money(line.unitCost)}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td data-label="Total" className={styles.num}>{money(po.total)}</td>
                          <td data-label="Status">
                            <span
                              className={styles.tag}
                              data-tone={po.status === 'menunggu' ? 'act' : po.status === 'dibatalkan' ? 'off' : undefined}
                            >
                              {po.status}
                            </span>
                          </td>
                          <td>
                            {po.status === 'menunggu' && (
                              <div className={styles.actions}>
                                <button
                                  type="button"
                                  className={styles.primaryBtn}
                                  style={{ minHeight: 38, padding: '6px 14px', fontSize: 13 }}
                                  disabled={busy}
                                  onClick={() => setReceiveTarget(po)}
                                >
                                  <Check size={14} aria-hidden />
                                  Terima Barang
                                </button>
                                <button
                                  type="button"
                                  className={styles.dangerBtn}
                                  style={{ minHeight: 38, padding: '6px 12px' }}
                                  disabled={busy}
                                  onClick={() => { setCancelReason(''); setCancelTarget(po); }}
                                >
                                  Batalkan
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={styles.empty}>
                  {purchases.length ? 'Tidak ada PO pada status ini.' : 'Belum ada Purchase Order. Klik Buat Purchase Order untuk mencatat barang masuk.'}
                </p>
              )}
            </section>
          )}

          {tab === 'replenishment' && (
            <div className={styles.stack}>
              <section className={styles.tableWrap} aria-label="Rekomendasi replenishment">
                <div className={styles.tableHead}>
                  <div className={styles.cardHead}>
                    <h2>Rekomendasi Replenishment (Stok ≤ Batas Minimum)</h2>
                    <div className={styles.actions}>
                      <label className={styles.period}>
                        Estimasi 14 hari ×
                        <select value={days} onChange={e => setDays(Number(e.target.value))}>
                          {[3, 7, 14, 21, 30].map(v => <option key={v} value={v}>{v} hari</option>)}
                        </select>
                      </label>
                      {selectedRepl.length > 0 && (
                        <button
                          type="button"
                          className={styles.primaryBtn}
                          disabled={busy}
                          onClick={() => createReplenishmentPos(selectedRepl)}
                        >
                          <Plus size={15} aria-hidden />
                          Buat PO Terpilih ({selectedRepl.length})
                        </button>
                      )}
                    </div>
                  </div>
                  <p>
                    Menampilkan barang yang aturan replenishment-nya aktif dan stok menyentuh batas minimum. Barang dengan vendor sama otomatis digabung menjadi satu PO multi-item.
                  </p>
                </div>

                {replenishmentList.length > 0 ? (
                  <div className={styles.tableScroll}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Pilih</th>
                          <th>Barang & Info Penjualan</th>
                          <th>Stok / Min.</th>
                          <th>Jumlah Pesan</th>
                          <th>Harga Satuan (Rp)</th>
                          <th>Vendor</th>
                          <th><span aria-hidden>Aksi</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {replenishmentList.map(rec => {
                          const k = `${rec.refKind}:${rec.id}`;
                          const edit = replEdits[k] ?? {
                            selected: false,
                            vendorId: rec.defaultVendorId ?? '',
                            quantity: String(rec.reorderQty),
                            unitCost: rec.unitCost !== null ? String(rec.unitCost) : '',
                          };
                          return (
                            <tr key={k}>
                              <td data-label="Pilih">
                                <input
                                  type="checkbox"
                                  aria-label={`Pilih ${rec.name}`}
                                  checked={edit.selected}
                                  onChange={e =>
                                    setReplEdits(prev => ({ ...prev, [k]: { ...edit, selected: e.target.checked } }))
                                  }
                                />
                              </td>
                              <td>
                                <div>
                                  <strong>{rec.name}</strong>
                                  <div className={styles.badgeRow}>
                                    <span className={styles.tag}>{INVENTORY_TYPE_SHORT[rec.itemType]}</span>
                                    {rec.pendingOrderedQty > 0 && (
                                      <span className={styles.tag} data-tone="act">
                                        +{decimal(rec.pendingOrderedQty)} {rec.unit} di PO menunggu
                                      </span>
                                    )}
                                  </div>
                                  {rec.forecast && (
                                    <p>
                                      Info 14 hari: terjual {rec.forecast.sold} {rec.unit} (rata-rata {decimal(rec.forecast.average)}/hari · saran {days} hari: +{rec.forecast.recommendation} {rec.unit})
                                    </p>
                                  )}
                                </div>
                              </td>
                              <td data-label="Stok / Min." className={styles.num}>
                                {decimal(rec.stock)} / {decimal(rec.minStock)} {rec.unit}
                              </td>
                              <td data-label="Jumlah Pesan">
                                <input
                                  type="number"
                                  className={styles.inlineInput}
                                  style={{ width: 92 }}
                                  min={rec.refKind === 'produk' ? 1 : 0.001}
                                  step={rec.refKind === 'produk' ? 1 : 0.001}
                                  value={edit.quantity}
                                  onChange={e =>
                                    setReplEdits(prev => ({ ...prev, [k]: { ...edit, quantity: e.target.value } }))
                                  }
                                />
                              </td>
                              <td data-label="Harga Satuan">
                                <input
                                  type="number"
                                  className={styles.inlineInput}
                                  style={{ width: 118 }}
                                  min={1}
                                  step={1}
                                  placeholder="Rp"
                                  value={edit.unitCost}
                                  onChange={e =>
                                    setReplEdits(prev => ({ ...prev, [k]: { ...edit, unitCost: e.target.value } }))
                                  }
                                />
                              </td>
                              <td data-label="Vendor">
                                <select
                                  className={styles.inlineInput}
                                  style={{ minWidth: 140 }}
                                  value={edit.vendorId}
                                  onChange={e =>
                                    setReplEdits(prev => ({ ...prev, [k]: { ...edit, vendorId: e.target.value } }))
                                  }
                                >
                                  <option value="">Pilih vendor</option>
                                  {data.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                                </select>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className={styles.primaryBtn}
                                  style={{ minHeight: 36, padding: '6px 14px', fontSize: 12 }}
                                  disabled={busy}
                                  onClick={() => createReplenishmentPos([rec])}
                                >
                                  Buat PO
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className={styles.empty}>
                    Tidak ada barang yang memerlukan replenishment saat ini. Pastikan aturan replenishment sudah diaktifkan pada tabel pengaturan di bawah.
                  </p>
                )}
              </section>

              <section className={styles.tableWrap} aria-label="Pengaturan aturan replenishment">
                <div className={styles.tableHead}>
                  <div className={styles.cardHead}>
                    <h2>Aturan Replenishment per Barang</h2>
                    <div className={styles.pillRow}>
                      <button type="button" className={styles.pill} data-active={ruleTypeFilter === 'all'} onClick={() => setRuleTypeFilter('all')}>
                        Semua
                      </button>
                      {INVENTORY_ITEM_TYPES.map(type => (
                        <button
                          key={type}
                          type="button"
                          className={styles.pill}
                          data-active={ruleTypeFilter === type}
                          onClick={() => setRuleTypeFilter(type)}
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
                        placeholder="Nama barang…"
                        value={ruleSearch}
                        onChange={e => setRuleSearch(e.target.value)}
                      />
                    </label>
                  </div>
                </div>

                {filteredRuleItems.length > 0 ? (
                  <div className={styles.tableScroll}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Barang</th>
                          <th>Stok Saat Ini</th>
                          <th>Status Aturan</th>
                          <th>Batas Min.</th>
                          <th>Jumlah Pesan Tetap</th>
                          <th>Vendor Default</th>
                          <th><span aria-hidden>Aksi</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRuleItems.map(item => (
                          <tr key={`${item.refKind}:${item.id}`}>
                            <td>
                              <strong>{item.name}</strong>
                              <div className={styles.badgeRow}>
                                <span className={styles.tag}>{INVENTORY_TYPE_SHORT[item.itemType]}</span>
                              </div>
                            </td>
                            <td data-label="Stok" className={styles.num}>{decimal(item.stock)} {item.unit}</td>
                            <td data-label="Status">
                              <span className={styles.tag} data-tone={item.replenishmentEnabled ? 'aqua' : 'off'}>
                                {item.replenishmentEnabled ? 'Aktif' : 'Belum diatur'}
                              </span>
                            </td>
                            <td data-label="Batas Min." className={styles.num}>
                              {item.replenishmentEnabled || item.minStock > 0 ? `${decimal(item.minStock)} ${item.unit}` : '–'}
                            </td>
                            <td data-label="Jumlah Pesan" className={styles.num}>
                              {item.reorderQty > 0 ? `${decimal(item.reorderQty)} ${item.unit}` : '–'}
                            </td>
                            <td data-label="Vendor Default">{item.defaultVendorName ?? '–'}</td>
                            <td>
                              <button
                                type="button"
                                className={styles.ghostBtn}
                                style={{ minHeight: 36, padding: '6px 12px', fontSize: 12 }}
                                disabled={busy}
                                onClick={() => openRuleModal(item)}
                              >
                                <SlidersHorizontal size={14} aria-hidden />
                                Atur
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className={styles.empty}>Belum ada barang aktif di inventaris.</p>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* Modal Buat Purchase Order Multi-Item */}
      {poModalOpen && data && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="po-modal-title"
          onClick={e => { if (e.target === e.currentTarget && !busy) setPoModalOpen(false); }}
        >
          <form className={`${styles.modalCard} ${styles.modalCardWide}`} onSubmit={submitPo}>
            <div className={styles.modalHead}>
              <h2 id="po-modal-title">Buat Purchase Order (Barang Masuk)</h2>
              <button type="button" className={styles.iconBtn} disabled={busy} aria-label="Tutup" onClick={() => setPoModalOpen(false)}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.poGrid}>
                <label>
                  Vendor *
                  <select required value={poVendorId} onChange={e => setPoVendorId(e.target.value)}>
                    <option value="">Pilih vendor</option>
                    {data.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </label>
                <label>
                  Tanggal pembelian (WIB) *
                  <input
                    type="date"
                    required
                    min="2020-01-01"
                    max={todayJakarta}
                    value={poDate}
                    onChange={e => setPoDate(e.target.value)}
                  />
                </label>
                <label>
                  Nomor nota / referensi (opsional)
                  <input
                    maxLength={200}
                    value={poRef}
                    onChange={e => setPoRef(e.target.value)}
                    placeholder="Contoh: INV-2026-01"
                  />
                </label>
              </div>

              <div className={styles.cardHead}>
                <h3>Daftar Barang ({poLines.length} baris)</h3>
                <button
                  type="button"
                  className={styles.ghostBtn}
                  style={{ minHeight: 36, padding: '6px 12px', fontSize: 13 }}
                  onClick={() => setPoLines(lines => [...lines, createEmptyLine()])}
                >
                  <Plus size={14} aria-hidden />
                  Tambah Baris Barang
                </button>
              </div>

              <datalist id="po-unit-suggestions">
                {UNIT_SUGGESTIONS.map(u => <option key={u} value={u} />)}
              </datalist>

              {poLines.map((line, index) => {
                const picked = line.mode === 'existing' ? itemByKey.get(line.itemKey) : undefined;
                const lineQty = Number(line.quantity);
                const lineCost = Number(line.unitCost);
                const lineSubtotal = Number.isFinite(lineQty) && Number.isFinite(lineCost) && lineQty > 0 && lineCost > 0
                  ? Math.round(lineQty * lineCost)
                  : 0;

                return (
                  <div key={line.uid} className={styles.poLineCard}>
                    <div className={styles.poLineHead}>
                      <div className={styles.pillRow}>
                        <strong style={{ fontSize: 13 }}>Barang #{index + 1}</strong>
                        <button
                          type="button"
                          className={styles.pill}
                          data-active={line.mode === 'existing'}
                          onClick={() => updatePoLine(line.uid, { mode: 'existing', itemKey: '', unitCost: '' })}
                        >
                          Dari Inventaris
                        </button>
                        <button
                          type="button"
                          className={styles.pill}
                          data-active={line.mode === 'new'}
                          onClick={() => updatePoLine(line.uid, { mode: 'new', itemKey: '', unit: 'pcs', unitCost: '' })}
                        >
                          + Barang Baru
                        </button>
                      </div>
                      {poLines.length > 1 && (
                        <button
                          type="button"
                          className={styles.iconBtn}
                          data-tone="danger"
                          aria-label={`Hapus baris ${index + 1}`}
                          onClick={() => setPoLines(lines => lines.filter(l => l.uid !== line.uid))}
                        >
                          <Trash2 size={15} aria-hidden />
                        </button>
                      )}
                    </div>

                    {line.mode === 'existing' ? (
                      <div className={styles.poGrid}>
                        <label style={{ gridColumn: 'span 2' }}>
                          Barang inventaris *
                          <select
                            required
                            value={line.itemKey}
                            onChange={e => handleSelectExistingItem(line.uid, e.target.value)}
                          >
                            <option value="">Pilih barang</option>
                            {activeItems.map(item => (
                              <option key={`${item.refKind}:${item.id}`} value={`${item.refKind}:${item.id}`}>
                                {item.name} ({INVENTORY_TYPE_SHORT[item.itemType]} · stok {decimal(item.stock)} {item.unit})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Satuan
                          <input disabled value={picked?.unit ?? line.unit} />
                        </label>
                        <label>
                          Jumlah *
                          <input
                            type="number"
                            required
                            min={picked?.refKind === 'produk' ? 1 : 0.001}
                            step={picked?.refKind === 'produk' ? 1 : 0.001}
                            value={line.quantity}
                            onChange={e => updatePoLine(line.uid, { quantity: e.target.value })}
                          />
                        </label>
                        <label>
                          Harga satuan (Rp) *
                          <input
                            type="number"
                            required
                            min={1}
                            step={1}
                            value={line.unitCost}
                            onChange={e => updatePoLine(line.uid, { unitCost: e.target.value })}
                            placeholder="Otomatis dari inventaris jika ada"
                          />
                        </label>
                        <label>
                          Subtotal
                          <input disabled value={money(lineSubtotal)} />
                        </label>
                      </div>
                    ) : (
                      <div className={styles.poGrid}>
                        <label>
                          Nama barang baru *
                          <input
                            required
                            minLength={2}
                            maxLength={100}
                            value={line.name}
                            onChange={e => updatePoLine(line.uid, { name: e.target.value })}
                            placeholder="Otomatis masuk Inventaris"
                          />
                        </label>
                        <label>
                          Kategori barang *
                          <select
                            required
                            value={line.itemType}
                            onChange={e => updatePoLine(line.uid, { itemType: e.target.value as InventoryItemType })}
                          >
                            {INVENTORY_ITEM_TYPES.map(t => (
                              <option key={t} value={t}>{INVENTORY_TYPE_LABELS[t]}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Satuan *
                          <input
                            required
                            minLength={1}
                            maxLength={30}
                            list="po-unit-suggestions"
                            value={line.unit}
                            onChange={e => updatePoLine(line.uid, { unit: e.target.value })}
                            placeholder="kg, lembar, pcs…"
                          />
                        </label>
                        <label>
                          Jumlah *
                          <input
                            type="number"
                            required
                            min={0.001}
                            step={0.001}
                            value={line.quantity}
                            onChange={e => updatePoLine(line.uid, { quantity: e.target.value })}
                          />
                        </label>
                        <label>
                          Harga satuan (Rp) *
                          <input
                            type="number"
                            required
                            min={1}
                            step={1}
                            value={line.unitCost}
                            onChange={e => updatePoLine(line.uid, { unitCost: e.target.value })}
                          />
                        </label>
                        <label>
                          Subtotal
                          <input disabled value={money(lineSubtotal)} />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}

              <div className={styles.hintBox} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span>Total Purchase Order (dicatat sebagai kas keluar saat barang diterima)</span>
                <strong style={{ fontSize: 18, fontFamily: 'var(--font-heading)' }}>{money(poTotal)}</strong>
              </div>
            </div>
            <div className={styles.modalFoot}>
              <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setPoModalOpen(false)}>
                Batal
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                {busy ? 'Menyimpan…' : 'Simpan Purchase Order'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Terima Barang */}
      {receiveTarget && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="receive-modal-title"
          onClick={e => { if (e.target === e.currentTarget && !busy) setReceiveTarget(null); }}
        >
          <div className={styles.modalCard}>
            <div className={styles.modalHead}>
              <h2 id="receive-modal-title">Konfirmasi Terima Barang</h2>
              <button type="button" className={styles.iconBtn} disabled={busy} aria-label="Tutup" onClick={() => setReceiveTarget(null)}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className={styles.modalBody}>
              <p>
                Terima seluruh barang pada <strong>PO #{receiveTarget.id.slice(0, 8)}</strong> dari vendor <strong>{receiveTarget.vendorName}</strong>?
              </p>
              <div className={styles.subList}>
                {receiveTarget.items.map((line, i) => (
                  <span key={i}>
                    {line.itemName} · +{decimal(line.quantity)} {line.unit} ({money(line.subtotal)})
                  </span>
                ))}
              </div>
              <p className={styles.hintBox}>
                Stok semua barang di atas akan bertambah dan pengeluaran sebesar <strong>{money(receiveTarget.total)}</strong> akan dicatat otomatis di buku besar Keuangan.
              </p>
            </div>
            <div className={styles.modalFoot}>
              <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setReceiveTarget(null)}>
                Batal
              </button>
              <button type="button" className={styles.primaryBtn} disabled={busy} onClick={confirmReceive}>
                {busy ? 'Memproses…' : 'Ya, Terima Barang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Batalkan PO */}
      {cancelTarget && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-modal-title"
          onClick={e => { if (e.target === e.currentTarget && !busy) setCancelTarget(null); }}
        >
          <form className={styles.modalCard} onSubmit={submitCancel}>
            <div className={styles.modalHead}>
              <h2 id="cancel-modal-title">Batalkan Purchase Order</h2>
              <button type="button" className={styles.iconBtn} disabled={busy} aria-label="Tutup" onClick={() => setCancelTarget(null)}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className={styles.modalBody}>
              <p>
                Batalkan <strong>PO #{cancelTarget.id.slice(0, 8)}</strong> ({cancelTarget.vendorName}, {money(cancelTarget.total)})? Stok dan Keuangan tidak berubah.
              </p>
              <label>
                Alasan pembatalan * (5–300 karakter)
                <textarea
                  required
                  minLength={5}
                  maxLength={300}
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  placeholder="Contoh: Vendor kehabisan stok, salah jumlah pesanan"
                />
              </label>
            </div>
            <div className={styles.modalFoot}>
              <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setCancelTarget(null)}>
                Tutup
              </button>
              <button type="submit" className={styles.dangerBtn} disabled={busy}>
                {busy ? 'Memproses…' : 'Batalkan PO'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Aturan Replenishment per Barang */}
      {ruleModal && data && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="rule-modal-title"
          onClick={e => { if (e.target === e.currentTarget && !busy) setRuleModal(null); }}
        >
          <form className={styles.modalCard} onSubmit={submitRule}>
            <div className={styles.modalHead}>
              <h2 id="rule-modal-title">Aturan Replenishment · {ruleModal.item.name}</h2>
              <button type="button" className={styles.iconBtn} disabled={busy} aria-label="Tutup" onClick={() => setRuleModal(null)}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className={styles.modalBody}>
              <p>
                Kategori: <strong>{INVENTORY_TYPE_LABELS[ruleModal.item.itemType]}</strong> · Stok saat ini: <strong>{decimal(ruleModal.item.stock)} {ruleModal.item.unit}</strong>
              </p>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={ruleModal.enabled}
                  onChange={e => setRuleModal(c => (c ? { ...c, enabled: e.target.checked } : c))}
                />
                Aktifkan replenishment untuk barang ini
              </label>
              <div className={styles.columns}>
                <label>
                  Batas minimum ({ruleModal.item.unit}) *
                  <input
                    type="number"
                    required
                    min={0}
                    step={ruleModal.item.refKind === 'produk' ? 1 : 0.001}
                    value={ruleModal.minStock}
                    onChange={e => setRuleModal(c => (c ? { ...c, minStock: e.target.value } : c))}
                  />
                </label>
                <label>
                  Jumlah pesan tetap ({ruleModal.item.unit}) {ruleModal.enabled ? '*' : ''}
                  <input
                    type="number"
                    required={ruleModal.enabled}
                    min={ruleModal.enabled ? (ruleModal.item.refKind === 'produk' ? 1 : 0.001) : 0}
                    step={ruleModal.item.refKind === 'produk' ? 1 : 0.001}
                    value={ruleModal.reorderQty}
                    onChange={e => setRuleModal(c => (c ? { ...c, reorderQty: e.target.value } : c))}
                  />
                </label>
              </div>
              <label>
                Vendor default (opsional)
                <select
                  value={ruleModal.defaultVendorId}
                  onChange={e => setRuleModal(c => (c ? { ...c, defaultVendorId: e.target.value } : c))}
                >
                  <option value="">Belum ditentukan (pilih saat membuat PO)</option>
                  {data.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </label>
              {ruleModal.item.forecast && (
                <p className={styles.hintBox}>
                  Info penjualan 14 hari: terjual <strong>{ruleModal.item.forecast.sold} {ruleModal.item.unit}</strong> (rata-rata <strong>{decimal(ruleModal.item.forecast.average)} {ruleModal.item.unit}/hari</strong>).
                </p>
              )}
            </div>
            <div className={styles.modalFoot}>
              <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setRuleModal(null)}>
                Batal
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                {busy ? 'Menyimpan…' : 'Simpan Aturan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
};

export default function PembelianPage() {
  return (
    <Suspense fallback={<p>Memuat pembelian…</p>}>
      <PurchasingWorkspace />
    </Suspense>
  );
}
