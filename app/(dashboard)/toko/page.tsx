'use client';
import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { ImageIcon, Pencil, Plus, Search, Store, Trash2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { accountFetch, passwordReset } from '@/lib/account/client';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import { AREAS } from '@/lib/marketplace/areas';
import { money } from '@/lib/marketplace/contracts';
import CrudModal from './CrudModal';
import ShopSummary from './ShopSummary';
import styles from './toko.module.css';

type Kind = 'produk' | 'jasa' | 'settings';
type StatusFilter = 'all' | 'active' | 'inactive';
type Value = string | number | boolean;
type Form = Record<string, Value>;
interface Item { id: string; [key: string]: unknown }
interface Category { id: string; name: string }
interface InventoryFinishedGood {
  id: string;
  name: string;
  unit: string;
  stock: number;
  unit_cost: number;
  selling_price: number;
  image_url: string;
  min_stock: number;
}

const defaults: Record<Kind, Form> = {
  produk: { product_name: '', product_description: '', product_price: 0, category_id: '', unit: 'pcs', thumbnail_url: '', is_active: true, stock_available: 0, min_stock: 0, cost_price: 0 },
  jasa: { service_name: '', service_description: '', minimum_price: 0, maximum_price: 0, price_type: 'CONTACT_PROVIDER', availability_type: 'ALWAYS_AVAILABLE', is_negotiable: false, category_id: '', thumbnail_url: '', is_active: true },
  settings: { business_name: '', business_phone: '', business_address: '', area_name: '', email: '', business_logo_url: '', payment_cash: true, payment_qris: false, qris_image_url: '', fulfillment_pickup: true, fulfillment_delivery: false, delivery_fee: 0 },
};

const labels: Record<string, string> = {
  product_name: 'Nama produk',
  product_description: 'Deskripsi produk',
  product_price: 'Harga jual (Rp)',
  category_id: 'Kategori',
  unit: 'Satuan',
  thumbnail_url: 'Foto',
  is_active: 'Tampilkan di katalog',
  stock_available: 'Stok awal',
  min_stock: 'Batas stok minimum',
  cost_price: 'Harga modal (Rp)',
  service_name: 'Nama jasa',
  service_description: 'Deskripsi jasa',
  minimum_price: 'Harga / minimum (Rp)',
  maximum_price: 'Harga maksimum (Rp)',
  price_type: 'Tipe harga',
  availability_type: 'Ketersediaan',
  is_negotiable: 'Dapat dinegosiasikan',
  business_name: 'Nama usaha',
  business_phone: 'WhatsApp usaha',
  business_address: 'Alamat usaha',
  area_name: 'Area usaha',
  email: 'Email usaha',
  business_logo_url: 'Logo usaha',
  payment_cash: 'Pembayaran tunai',
  payment_qris: 'Pembayaran QRIS',
  qris_image_url: 'Gambar QRIS',
  fulfillment_pickup: 'Ambil di toko',
  fulfillment_delivery: 'Diantar',
  delivery_fee: 'Ongkir tetap (Rp)',
};

const choices: Record<string, Record<string, string>> = {
  price_type: { CONTACT_PROVIDER: 'Hubungi penyedia', FIXED: 'Tetap', STARTING_FROM: 'Mulai dari', RANGE: 'Rentang' },
  availability_type: { ALWAYS_AVAILABLE: 'Selalu tersedia', BY_SCHEDULE: 'Sesuai jadwal', BY_REQUEST: 'Sesuai permintaan', TEMPORARILY_UNAVAILABLE: 'Sementara tidak tersedia' },
};

const titles: Record<Kind, string> = { produk: 'Produk', jasa: 'Jasa', settings: 'Setting Toko' };

function formatServicePrice(item: Item): string {
  const type = String(item.price_type ?? 'CONTACT_PROVIDER');
  const min = Number(item.minimum_price ?? 0);
  const max = Number(item.maximum_price ?? 0);
  if (type === 'FIXED' && min > 0) return money(min);
  if (type === 'STARTING_FROM' && min > 0) return `Mulai ${money(min)}`;
  if (type === 'RANGE' && (min > 0 || max > 0)) return `${money(min)} – ${money(max)}`;
  return choices.price_type[type] ?? 'Hubungi penyedia';
}

async function api(kind: Kind, method = 'GET', body?: Record<string, unknown>) {
  const response = await accountFetch(`/api/seller/${kind}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Permintaan gagal.');
  return result;
}

interface WorkspaceProps {
  kind: Kind;
  publishId?: string | null;
}

const Workspace = ({ kind, publishId }: WorkspaceProps) => {
  const [form, setForm] = useState<Form>({ ...defaults[kind] });
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventoryGoods, setInventoryGoods] = useState<InventoryFinishedGood[]>([]);
  const [publishingFrom, setPublishingFrom] = useState<InventoryFinishedGood | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const autoPublished = useRef<string | null>(null);

  const resetForm = () => {
    setLoading(true);
    setError('');
    setModalError('');
    setEditing(null);
    setPublishingFrom(null);
    setModalOpen(false);
    setForm({ ...defaults[kind] });
  };

  useEffect(() => {
    let active = true;
    api(kind)
      .then(data => {
        if (!active) return;
        if (kind === 'settings') {
          const next = { ...defaults.settings };
          for (const key of Object.keys(next)) if (data.business[key] != null) next[key] = data.business[key];
          if (!AREAS.includes(String(next.area_name))) next.area_name = '';
          setForm(next);
        } else {
          setItems(data.items);
          setCategories(data.categories);
          const goods: InventoryFinishedGood[] = Array.isArray(data.inventoryFinishedGoods) ? data.inventoryFinishedGoods : [];
          setInventoryGoods(goods);
          if (kind === 'produk' && publishId && autoPublished.current !== publishId) {
            const match = goods.find(g => g.id === publishId);
            if (match) {
              autoPublished.current = publishId;
              setEditing(null);
              setPublishingFrom(match);
              setModalError('');
              setForm({
                ...defaults.produk,
                product_name: match.name,
                product_price: match.selling_price,
                cost_price: match.unit_cost,
                unit: match.unit,
                thumbnail_url: match.image_url,
                stock_available: match.stock,
                min_stock: Math.round(match.min_stock),
                is_active: true,
              });
              setModalOpen(true);
            }
          }
        }
      })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, reload, publishId]);

  const change = (key: string, value: Value) => setForm(current => ({ ...current, [key]: value }));

  const categoryMap = useMemo(
    () => new Map(categories.map(category => [category.id, category.name])),
    [categories],
  );

  function closeModal() {
    if (busy) return;
    setModalOpen(false);
    setModalError('');
    setEditing(null);
    setPublishingFrom(null);
    setForm({ ...defaults[kind] });
  }

  function add() {
    setEditing(null);
    setPublishingFrom(null);
    setModalError('');
    setMessage('');
    setForm({ ...defaults[kind] });
    setModalOpen(true);
  }

  function edit(item: Item) {
    const next = { ...defaults[kind] };
    for (const key of Object.keys(next)) if (item[key] != null) next[key] = item[key] as Value;
    setForm(next);
    setEditing(item.id);
    setPublishingFrom(null);
    setModalError('');
    setMessage('');
    setModalOpen(true);
  }

  function startPublish(good: InventoryFinishedGood) {
    setEditing(null);
    setPublishingFrom(good);
    setMessage('');
    setModalError('');
    setForm({
      ...defaults.produk,
      product_name: good.name,
      product_price: good.selling_price,
      cost_price: good.unit_cost,
      unit: good.unit,
      thumbnail_url: good.image_url,
      stock_available: good.stock,
      min_stock: Math.round(good.min_stock),
      is_active: true,
    });
    setModalOpen(true);
  }

  async function upload(key: string, file?: File) {
    if (!file) return;
    setBusy(true);
    if (kind === 'settings') setError('');
    else setModalError('');
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('Pilih PNG/JPEG/WebP maksimal 5 MB.');
      }
      let value: string;
      if (key === 'qris_image_url') {
        if (file.size > 280000) throw new Error('QRIS maksimal 280 KB; gambar disimpan utuh agar tetap terbaca.');
        value = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(new Error('Gambar gagal dibaca.'));
          r.readAsDataURL(file);
        });
      } else {
        value = await compressToWebPBase64(file, 800, 0.6);
      }
      if (value.length > 400000) throw new Error('Gambar terlalu besar setelah kompresi.');
      change(key, value);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal memproses gambar.';
      if (kind === 'settings') setError(msg);
      else setModalError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    if (kind === 'settings') setError('');
    else setModalError('');
    setMessage('');
    try {
      const body: Record<string, unknown> = { ...form };
      if (editing) {
        body.id = editing;
        delete body.stock_available;
      } else if (publishingFrom) {
        body.from_material_id = publishingFrom.id;
        delete body.stock_available;
      }
      await api(kind, kind === 'settings' || editing ? 'PATCH' : 'POST', body);
      setMessage(publishingFrom ? 'Barang jadi dari Inventaris berhasil ditampilkan di katalog.' : 'Perubahan berhasil disimpan.');
      resetForm();
      setReload(n => n + 1);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal menyimpan.';
      if (kind === 'settings') setError(msg);
      else setModalError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    setError('');
    try {
      await passwordReset();
      setMessage('Tautan reset password dikirim ke email akun Anda.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengirim tautan.');
    }
  }

  const nameKey = kind === 'produk' ? 'product_name' : 'service_name';
  // admin_lock: superadmin menonaktifkan item ini; seller tidak bisa mengaktifkannya lagi.
  const lockOf = (item: Item) => item.admin_lock as { reason: string; at: number } | null | undefined;
  const editingLock = editing ? lockOf(items.find(i => i.id === editing) ?? { id: '' }) : null;

  const counts = useMemo(() => {
    const activeCount = items.filter(item => Boolean(item.is_active) && !lockOf(item)).length;
    return {
      all: items.length,
      active: activeCount,
      inactive: items.length - activeCount,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items.filter(item => {
      const isItemActive = Boolean(item.is_active) && !lockOf(item);
      if (statusFilter === 'active' && !isItemActive) return false;
      if (statusFilter === 'inactive' && isItemActive) return false;
      if (!keyword) return true;
      const itemName = String(item[nameKey] ?? '').toLowerCase();
      const catName = (categoryMap.get(String(item.category_id ?? '')) ?? '').toLowerCase();
      return itemName.includes(keyword) || catName.includes(keyword);
    });
  }, [items, search, statusFilter, nameKey, categoryMap]);

  const modalTitle = publishingFrom
    ? 'Tampilkan ke Katalog'
    : `${editing ? 'Edit' : 'Tambah'} ${titles[kind]}`;

  const modalSubtitle = publishingFrom
    ? `Dari Inventaris · ${publishingFrom.name}`
    : editing
      ? String(form[nameKey] ?? '')
      : kind === 'produk'
        ? 'Lengkapi detail produk yang akan tampil ke pembeli.'
        : 'Lengkapi detail jasa agar mudah ditemukan warga.';

  const priceType = String(form.price_type ?? 'CONTACT_PROVIDER');

  return (
    <>
      <header className={styles.workspaceHead}>
        <div className={styles.headMeta}>
          <h1 className={styles.title}>{titles[kind]}</h1>
          {kind !== 'settings' && !loading && (
            <span className={styles.countBadge}>{items.length} {kind}</span>
          )}
        </div>
        {kind !== 'settings' && !loading && (
          <button type="button" className={styles.primaryBtn} disabled={busy} onClick={add}>
            <Plus size={16} aria-hidden />
            Tambah {titles[kind]}
          </button>
        )}
      </header>
      {error && (
        <p role="alert" className={styles.notice}>
          {error}{' '}
          <button type="button" className={styles.ghostBtn} onClick={() => { resetForm(); setReload(n => n + 1); }}>
            Muat ulang
          </button>
        </p>
      )}
      {message && <p role="status" className={styles.notice}>{message}</p>}

      {loading ? (
        <p role="status">Memuat toko…</p>
      ) : kind === 'settings' ? (
        <form className={styles.panel} onSubmit={save}>
          <h2>Data toko</h2>
          <fieldset className={`${styles.fields} ${styles.fieldsWide}`} disabled={busy}>
            {Object.entries(form).map(([key, value]) => {
              if (key === 'qris_image_url' && !form.payment_qris) return null;
              if (key === 'delivery_fee' && !form.fulfillment_delivery) return null;
              if (typeof value === 'boolean') {
                return (
                  <label key={key} className={styles.check}>
                    <input type="checkbox" checked={value} onChange={e => change(key, e.target.checked)} />
                    {labels[key]}
                  </label>
                );
              }
              if (['business_logo_url', 'qris_image_url'].includes(key)) {
                return (
                  <label key={key}>
                    {labels[key]}
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => void upload(key, e.target.files?.[0])} />
                    {value && <Image className={styles.preview} src={String(value)} width={160} height={160} unoptimized alt={labels[key]} />}
                    <button type="button" className={styles.ghostBtn} onClick={() => change(key, '')}>Hapus gambar</button>
                  </label>
                );
              }
              if (key === 'area_name') {
                return (
                  <label key={key}>
                    {labels[key]}
                    <select required value={String(value)} onChange={e => change(key, e.target.value)}>
                      <option value="">Pilih area</option>
                      {AREAS.map(area => <option key={area}>{area}</option>)}
                    </select>
                  </label>
                );
              }
              if (key === 'business_address') {
                return (
                  <label key={key}>
                    {labels[key]}
                    <textarea maxLength={500} value={String(value)} onChange={e => change(key, e.target.value)} />
                  </label>
                );
              }
              return (
                <label key={key}>
                  {labels[key]}
                  <input
                    type={typeof value === 'number' ? 'number' : key === 'email' ? 'email' : 'text'}
                    min={typeof value === 'number' ? 0 : undefined}
                    step={key === 'delivery_fee' ? 1 : 'any'}
                    value={String(value)}
                    onChange={e => change(key, typeof value === 'number' ? Number(e.target.value) : e.target.value)}
                  />
                </label>
              );
            })}
            <div className={styles.actions}>
              <button className={styles.primaryBtn} type="submit">{busy ? 'Memproses…' : 'Simpan'}</button>
            </div>
          </fieldset>
          <button type="button" className={styles.ghostBtn} onClick={() => void resetPassword()}>
            Kirim tautan reset password akun
          </button>
        </form>
      ) : (
        <div className={styles.stack}>
          {kind === 'produk' && inventoryGoods.length > 0 && (
            <section className={styles.tableWrap} data-cards="true" aria-label="Barang jadi dari inventaris">
              <div className={styles.tableHead}>
                <div className={styles.cardHead}>
                  <h2>Barang Jadi dari Inventaris ({inventoryGoods.length})</h2>
                  <Link className={styles.link} href="/toko/inventaris">Kelola di Inventaris</Link>
                </div>
                <p>
                  Pilih Barang Jadi (Finished Goods) yang ingin ditampilkan ke pembeli di katalog. Yang tidak dipilih tetap tersimpan internal di Inventaris.
                </p>
              </div>
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Barang Jadi</th>
                      <th>Stok Inventaris</th>
                      <th>Harga Jual</th>
                      <th><span aria-hidden>Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventoryGoods.map(good => (
                      <tr key={good.id} data-selected={publishingFrom?.id === good.id}>
                        <td>
                          <div className={styles.cell}>
                            {good.image_url ? (
                              <Image className={styles.thumb} src={good.image_url} width={40} height={40} unoptimized alt="" />
                            ) : (
                              <span className={styles.thumb}><ImageIcon size={18} aria-hidden /></span>
                            )}
                            <div>
                              <strong>{good.name}</strong>
                              <p>Harga modal: {good.unit_cost > 0 ? money(good.unit_cost) : 'Belum diisi'}</p>
                            </div>
                          </div>
                        </td>
                        <td data-label="Stok" className={styles.num}>{good.stock} {good.unit}</td>
                        <td data-label="Harga Jual" className={styles.num}>{good.selling_price > 0 ? money(good.selling_price) : 'Belum diisi'}</td>
                        <td>
                          <div className={styles.actions}>
                            <button
                              type="button"
                              className={styles.ghostBtn}
                              disabled={busy}
                              onClick={() => startPublish(good)}
                            >
                              <Store size={14} aria-hidden />
                              Tampilkan di Katalog
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className={styles.tableWrap} data-cards="true" aria-label={`Daftar ${kind}`}>
            <div className={styles.tableHead}>
              <div className={styles.toolbar}>
                <div className={styles.searchWrap}>
                  <Search size={16} className={styles.searchIcon} aria-hidden />
                  <input
                    type="search"
                    className={styles.searchInput}
                    placeholder={`Cari nama atau kategori ${kind}…`}
                    aria-label={`Cari ${kind}`}
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                  />
                </div>
                <div className={styles.pillRow} role="group" aria-label={`Filter status ${kind}`}>
                  <button
                    type="button"
                    className={styles.pill}
                    data-active={statusFilter === 'all'}
                    onClick={() => setStatusFilter('all')}
                  >
                    Semua ({counts.all})
                  </button>
                  <button
                    type="button"
                    className={styles.pill}
                    data-active={statusFilter === 'active'}
                    onClick={() => setStatusFilter('active')}
                  >
                    Aktif ({counts.active})
                  </button>
                  <button
                    type="button"
                    className={styles.pill}
                    data-active={statusFilter === 'inactive'}
                    onClick={() => setStatusFilter('inactive')}
                  >
                    Nonaktif ({counts.inactive})
                  </button>
                </div>
              </div>
            </div>

            {!items.length ? (
              <p className={styles.empty}>
                Belum ada {kind}. Klik tombol <strong>Tambah {titles[kind]}</strong> di atas untuk mulai menambahkan.
              </p>
            ) : !filteredItems.length ? (
              <p className={styles.empty}>Tidak ada {kind} yang cocok dengan pencarian atau filter.</p>
            ) : (
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{titles[kind]}</th>
                      <th>Harga</th>
                      {kind === 'produk' ? <th>Stok</th> : <th>Ketersediaan</th>}
                      <th>Status</th>
                      <th><span aria-hidden>Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map(item => {
                      const catName = categoryMap.get(String(item.category_id ?? '')) ?? '';
                      const stockAvail = Number(item.stock_available ?? 0);
                      const minStock = Number(item.min_stock ?? 0);
                      const isLow = kind === 'produk' && Boolean(item.is_active) && stockAvail <= minStock;
                      const lock = lockOf(item);
                      return (
                        <tr key={item.id} data-selected={editing === item.id}>
                          <td>
                            <div className={styles.cell}>
                              {item.thumbnail_url ? (
                                <Image className={styles.thumb} src={String(item.thumbnail_url)} width={40} height={40} unoptimized alt="" />
                              ) : (
                                <span className={styles.thumb}><ImageIcon size={18} aria-hidden /></span>
                              )}
                              <div>
                                <strong>{String(item[nameKey])}</strong>
                                <div className={styles.metaStack}>
                                  {catName && <span className={styles.metaInline}>{catName}</span>}
                                  {kind === 'jasa' && Boolean(item.is_negotiable) && (
                                    <span className={styles.tag} data-tone="aqua">Nego</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td data-label="Harga" className={styles.num}>
                            <div>
                              <span className={styles.priceText}>
                                {kind === 'produk'
                                  ? money(Number(item.product_price ?? 0))
                                  : formatServicePrice(item)}
                              </span>
                              {kind === 'produk' && Number(item.cost_price ?? 0) > 0 && (
                                <p>Modal {money(Number(item.cost_price ?? 0))}</p>
                              )}
                            </div>
                          </td>
                          {kind === 'produk' ? (
                            <td data-label="Stok" className={styles.num}>
                              <div>
                                <span>{stockAvail} {String(item.unit || 'pcs')}</span>
                                {isLow && (
                                  <div className={styles.badgeRow}>
                                    <span className={styles.tag} data-tone="warn">Menipis</span>
                                  </div>
                                )}
                              </div>
                            </td>
                          ) : (
                            <td data-label="Ketersediaan">
                              <span className={styles.metaInline}>
                                {choices.availability_type[String(item.availability_type)] ?? '-'}
                              </span>
                            </td>
                          )}
                          <td data-label="Status">
                            {lock ? (
                              <div>
                                <span className={styles.tag} data-tone="off" title={lock.reason}>Dinonaktifkan superadmin</span>
                                <p>{lock.reason}</p>
                              </div>
                            ) : (
                              <span className={styles.tag} data-tone={item.is_active ? undefined : 'off'}>
                                {item.is_active ? 'Aktif' : 'Nonaktif'}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className={styles.actions}>
                              <button
                                type="button"
                                className={styles.ghostBtn}
                                disabled={busy}
                                aria-label={`Edit ${String(item[nameKey])}`}
                                onClick={() => edit(item)}
                              >
                                <Pencil size={14} aria-hidden />
                                Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <CrudModal
            open={modalOpen}
            title={modalTitle}
            subtitle={modalSubtitle}
            busy={busy}
            error={modalError}
            onClose={closeModal}
            onSubmit={save}
            footer={
              <>
                <button type="button" className={styles.ghostBtn} disabled={busy} onClick={closeModal}>
                  Batal
                </button>
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  {busy ? 'Menyimpan…' : editing ? 'Simpan Perubahan' : `Simpan ${titles[kind]}`}
                </button>
              </>
            }
          >
            {publishingFrom && (
              <p className={styles.hintBox}>
                Mengambil stok dari Inventaris ({publishingFrom.stock} {publishingFrom.unit}). Lengkapi kategori katalog dan deskripsi, lalu klik Simpan.
              </p>
            )}
            <fieldset className={styles.fields} disabled={busy}>
              {kind === 'produk' ? (
                <>
                  <div className={styles.formSection}>
                    <span className={styles.formSectionTitle}>Informasi Produk</span>
                    <label>
                      {labels.product_name} *
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={150}
                        placeholder="Contoh: Kopi Arabika 250g"
                        value={String(form.product_name ?? '')}
                        onChange={e => change('product_name', e.target.value)}
                      />
                    </label>
                    <div className={styles.columns}>
                      <label>
                        {labels.category_id} *
                        <select
                          required
                          value={String(form.category_id ?? '')}
                          onChange={e => change('category_id', e.target.value)}
                        >
                          <option value="">Pilih kategori</option>
                          {categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                      <label>
                        {labels.unit} *
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={30}
                          placeholder="pcs, bungkus, kg…"
                          value={String(form.unit ?? 'pcs')}
                          onChange={e => change('unit', e.target.value)}
                        />
                      </label>
                    </div>
                    <label>
                      {labels.product_description}
                      <textarea
                        maxLength={3000}
                        placeholder="Jelaskan keunggulan, berat, atau cara penyajian produk…"
                        value={String(form.product_description ?? '')}
                        onChange={e => change('product_description', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className={styles.formSection}>
                    <span className={styles.formSectionTitle}>Harga &amp; Stok</span>
                    <div className={styles.columns}>
                      <label>
                        {labels.product_price} *
                        <input
                          type="number"
                          min={0}
                          step={1}
                          required
                          value={Number(form.product_price ?? 0)}
                          onChange={e => change('product_price', Number(e.target.value))}
                        />
                      </label>
                      <label>
                        {labels.cost_price}
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={Number(form.cost_price ?? 0)}
                          onChange={e => change('cost_price', Number(e.target.value))}
                        />
                      </label>
                    </div>
                    {editing || publishingFrom ? (
                      <>
                        <p className={styles.hintBox}>
                          Stok tersedia saat ini: <strong>{Number(form.stock_available ?? 0)} {String(form.unit || 'pcs')}</strong>. Penyesuaian stok dilakukan melalui modul Inventaris / Pembelian.
                        </p>
                        <label>
                          {labels.min_stock}
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={Number(form.min_stock ?? 0)}
                            onChange={e => change('min_stock', Number(e.target.value))}
                          />
                        </label>
                      </>
                    ) : (
                      <div className={styles.columns}>
                        <label>
                          {labels.stock_available}
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={Number(form.stock_available ?? 0)}
                            onChange={e => change('stock_available', Number(e.target.value))}
                          />
                        </label>
                        <label>
                          {labels.min_stock}
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={Number(form.min_stock ?? 0)}
                            onChange={e => change('min_stock', Number(e.target.value))}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.formSection}>
                    <span className={styles.formSectionTitle}>Informasi Jasa</span>
                    <label>
                      {labels.service_name} *
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={150}
                        placeholder="Contoh: Servis AC Rumah"
                        value={String(form.service_name ?? '')}
                        onChange={e => change('service_name', e.target.value)}
                      />
                    </label>
                    <div className={styles.columns}>
                      <label>
                        {labels.category_id} *
                        <select
                          required
                          value={String(form.category_id ?? '')}
                          onChange={e => change('category_id', e.target.value)}
                        >
                          <option value="">Pilih kategori</option>
                          {categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                      <label>
                        {labels.availability_type} *
                        <select
                          required
                          value={String(form.availability_type ?? 'ALWAYS_AVAILABLE')}
                          onChange={e => change('availability_type', e.target.value)}
                        >
                          {Object.entries(choices.availability_type).map(([v, label]) => (
                            <option value={v} key={v}>{label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      {labels.service_description}
                      <textarea
                        maxLength={3000}
                        placeholder="Jelaskan cakupan layanan, estimasi pengerjaan, atau area layanan…"
                        value={String(form.service_description ?? '')}
                        onChange={e => change('service_description', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className={styles.formSection}>
                    <span className={styles.formSectionTitle}>Pengaturan Harga</span>
                    <div className={styles.columns}>
                      <label>
                        {labels.price_type} *
                        <select
                          required
                          value={priceType}
                          onChange={e => change('price_type', e.target.value)}
                        >
                          {Object.entries(choices.price_type).map(([v, label]) => (
                            <option value={v} key={v}>{label}</option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.check} style={{ alignSelf: 'end' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(form.is_negotiable)}
                          onChange={e => change('is_negotiable', e.target.checked)}
                        />
                        {labels.is_negotiable}
                      </label>
                    </div>
                    {priceType !== 'CONTACT_PROVIDER' && (
                      <div className={priceType === 'RANGE' ? styles.columns : styles.fields}>
                        <label>
                          {priceType === 'FIXED'
                            ? 'Harga tetap (Rp)'
                            : priceType === 'STARTING_FROM'
                              ? 'Harga mulai dari (Rp)'
                              : 'Harga minimum (Rp)'}
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={Number(form.minimum_price ?? 0)}
                            onChange={e => change('minimum_price', Number(e.target.value))}
                          />
                        </label>
                        {priceType === 'RANGE' && (
                          <label>
                            {labels.maximum_price}
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={Number(form.maximum_price ?? 0)}
                              onChange={e => change('maximum_price', Number(e.target.value))}
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className={styles.formSection}>
                <span className={styles.formSectionTitle}>Foto &amp; Status</span>
                <div className={styles.uploadBox}>
                  {form.thumbnail_url ? (
                    <Image
                      className={styles.uploadPreview}
                      src={String(form.thumbnail_url)}
                      width={88}
                      height={88}
                      unoptimized
                      alt={labels.thumbnail_url}
                    />
                  ) : (
                    <span className={styles.uploadPlaceholder}>
                      <ImageIcon size={24} aria-hidden />
                    </span>
                  )}
                  <div className={styles.uploadControls}>
                    <label>
                      {labels.thumbnail_url}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={e => void upload('thumbnail_url', e.target.files?.[0])}
                      />
                    </label>
                    <span className={styles.uploadHint}>Format PNG/JPEG/WebP maks. 5 MB (otomatis dikompres).</span>
                    {Boolean(form.thumbnail_url) && (
                      <div>
                        <button
                          type="button"
                          className={styles.ghostBtn}
                          onClick={() => change('thumbnail_url', '')}
                        >
                          <Trash2 size={14} aria-hidden />
                          Hapus foto
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {editingLock ? (
                  <label className={styles.check}>
                    <input type="checkbox" checked={false} disabled />
                    {labels.is_active} — dinonaktifkan superadmin: {editingLock.reason}
                  </label>
                ) : (
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_active)}
                      onChange={e => change('is_active', e.target.checked)}
                    />
                    {labels.is_active}
                  </label>
                )}
              </div>
            </fieldset>
          </CrudModal>
        </div>
      )}
    </>
  );
};

const ShopPage = () => {
  const params = useSearchParams();
  const tab = params.get('tab');
  const publishId = params.get('publish');
  // key membuat form tiap menu mulai bersih, termasuk saat simpan masih berjalan.
  return (
    <main className={styles.workspace}>
      {tab === 'produk' || tab === 'jasa' || tab === 'settings' ? (
        <Workspace key={tab} kind={tab} publishId={publishId} />
      ) : (
        <ShopSummary />
      )}
    </main>
  );
};

export default function TokoSayaPage() {
  return (
    <Suspense fallback={<p>Memuat toko…</p>}>
      <ShopPage />
    </Suspense>
  );
}
