'use client';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { ImageIcon, Plus, Store } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { accountFetch, passwordReset } from '@/lib/account/client';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import { AREAS } from '@/lib/marketplace/areas';
import { money } from '@/lib/marketplace/contracts';
import ShopSummary from './ShopSummary';
import styles from './toko.module.css';

type Kind = 'produk' | 'jasa' | 'settings';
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
  const formRef = useRef<HTMLFormElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventoryGoods, setInventoryGoods] = useState<InventoryFinishedGood[]>([]);
  const [publishingFrom, setPublishingFrom] = useState<InventoryFinishedGood | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const autoPublished = useRef<string | null>(null);

  const resetForm = () => {
    setLoading(true);
    setError('');
    setEditing(null);
    setPublishingFrom(null);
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
            }
          }
        }
      })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, reload, publishId]);

  const change = (key: string, value: Value) => setForm(current => ({ ...current, [key]: value }));

  function edit(item: Item) {
    const next = { ...defaults[kind] };
    for (const key of Object.keys(next)) if (item[key] != null) next[key] = item[key] as Value;
    setForm(next);
    setEditing(item.id);
    setPublishingFrom(null);
    setMessage('');
    formRef.current?.scrollIntoView({ block: 'nearest' });
  }

  function startPublish(good: InventoryFinishedGood) {
    setEditing(null);
    setPublishingFrom(good);
    setMessage('');
    setError('');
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
    formRef.current?.scrollIntoView({ block: 'nearest' });
  }

  async function upload(key: string, file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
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
      setError(e instanceof Error ? e.message : 'Gagal memproses gambar.');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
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
      setError(e instanceof Error ? e.message : 'Gagal menyimpan.');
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

  function add() {
    setEditing(null);
    setPublishingFrom(null);
    setForm({ ...defaults[kind] });
    formRef.current?.scrollIntoView({ block: 'nearest' });
  }

  const name = kind === 'produk' ? 'product_name' : 'service_name';
  // admin_lock: superadmin menonaktifkan item ini; seller tidak bisa mengaktifkannya lagi.
  const lockOf = (item: Item) => item.admin_lock as { reason: string; at: number } | null | undefined;
  const editingLock = editing ? lockOf(items.find(i => i.id === editing) ?? { id: '' }) : null;

  return (
    <>
      <header className={styles.workspaceHead}>
        <h1 className={styles.title}>{titles[kind]}</h1>
        {kind !== 'settings' && !loading && (
          <button type="button" className={styles.primaryBtn} disabled={busy} onClick={add}>
            <Plus size={16} aria-hidden />
            Tambah {kind}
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
      ) : (
        <div className={styles.stack}>
          {kind === 'produk' && inventoryGoods.length > 0 && (
            <section className={styles.tableWrap} aria-label="Barang jadi dari inventaris">
              <div className={styles.tableHead}>
                <div className={styles.cardHead}>
                  <h2>Barang Jadi dari Inventaris (Belum Ditampilkan di Katalog)</h2>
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
                          <button
                            type="button"
                            className={styles.ghostBtn}
                            disabled={busy}
                            onClick={() => startPublish(good)}
                          >
                            <Store size={14} aria-hidden />
                            Tampilkan di Katalog
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <div className={kind === 'settings' ? styles.stack : styles.split}>
            {kind !== 'settings' && (
              <section className={styles.tableWrap} aria-label={`Daftar ${kind}`}>
                {!items.length ? (
                  <p className={styles.empty}>Belum ada {kind}.</p>
                ) : (
                  <div className={styles.tableScroll}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>{titles[kind]}</th>
                          {kind === 'produk' && <th>Stok</th>}
                          <th>Status</th>
                          <th><span aria-hidden>Aksi</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map(item => (
                          <tr key={item.id} data-selected={editing === item.id}>
                            <td>
                              <div className={styles.cell}>
                                {item.thumbnail_url ? (
                                  <Image className={styles.thumb} src={String(item.thumbnail_url)} width={40} height={40} unoptimized alt="" />
                                ) : (
                                  <span className={styles.thumb}><ImageIcon size={18} aria-hidden /></span>
                                )}
                                <div>
                                  <strong>{String(item[name])}</strong>
                                  <p>{kind === 'produk' ? money(Number(item.product_price ?? 0)) : choices.price_type[String(item.price_type)] ?? ''}</p>
                                </div>
                              </div>
                            </td>
                            {kind === 'produk' && (
                              <td data-label="Stok" className={styles.num}>
                                {Number(item.stock_available ?? 0)} {String(item.unit || 'pcs')}
                              </td>
                            )}
                            <td data-label="Status">
                              {lockOf(item) ? (
                                <>
                                  <span className={styles.tag} data-tone="off" title={lockOf(item)!.reason}>Dinonaktifkan superadmin</span>
                                  <p>{lockOf(item)!.reason}</p>
                                </>
                              ) : (
                                <span className={styles.tag} data-tone={item.is_active ? undefined : 'off'}>
                                  {item.is_active ? 'Aktif' : 'Nonaktif'}
                                </span>
                              )}
                            </td>
                            <td>
                              <button type="button" className={styles.ghostBtn} disabled={busy} aria-label={`Edit ${String(item[name])}`} onClick={() => edit(item)}>
                                Edit
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            <form ref={formRef} className={styles.panel} onSubmit={save}>
              <h2>
                {kind === 'settings'
                  ? 'Data toko'
                  : publishingFrom
                    ? `Tampilkan ke Katalog · ${publishingFrom.name}`
                    : `${editing ? 'Edit' : 'Tambah'} ${kind}`}
              </h2>
              {publishingFrom && (
                <p className={styles.hintBox}>
                  Mengambil stok dari Inventaris ({publishingFrom.stock} {publishingFrom.unit}). Lengkapi kategori katalog & deskripsi, lalu klik Simpan.
                </p>
              )}
              <fieldset className={`${styles.fields} ${kind === 'settings' ? styles.fieldsWide : ''}`} disabled={busy}>
                {Object.entries(form).map(([key, value]) => {
                  if (key === 'qris_image_url' && !form.payment_qris) return null;
                  if (key === 'delivery_fee' && !form.fulfillment_delivery) return null;
                  if (key === 'stock_available' && (editing || publishingFrom)) {
                    return (
                      <p key={key}>
                        Stok tersedia: {Number(value)} {String(form.unit || 'pcs')}. Penyesuaian melalui modul Inventaris / Pembelian.
                      </p>
                    );
                  }
                  if (key === 'is_active' && editingLock) {
                    return (
                      <label key={key} className={styles.check}>
                        <input type="checkbox" checked={false} disabled />
                        {labels[key]} — dinonaktifkan superadmin: {editingLock.reason}
                      </label>
                    );
                  }
                  if (typeof value === 'boolean') {
                    return (
                      <label key={key} className={styles.check}>
                        <input type="checkbox" checked={value} onChange={e => change(key, e.target.checked)} />
                        {labels[key]}
                      </label>
                    );
                  }
                  if (['thumbnail_url', 'business_logo_url', 'qris_image_url'].includes(key)) {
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
                  if (key === 'category_id' || choices[key]) {
                    return (
                      <label key={key}>
                        {labels[key]}
                        <select required value={String(value)} onChange={e => change(key, e.target.value)}>
                          {key === 'category_id' ? (
                            <>
                              <option value="">Pilih kategori</option>
                              {categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
                            </>
                          ) : (
                            Object.entries(choices[key]).map(([v, label]) => <option value={v} key={v}>{label}</option>)
                          )}
                        </select>
                      </label>
                    );
                  }
                  if (key.endsWith('description') || key === 'business_address') {
                    return (
                      <label key={key}>
                        {labels[key]}
                        <textarea maxLength={key === 'business_address' ? 500 : 3000} value={String(value)} onChange={e => change(key, e.target.value)} />
                      </label>
                    );
                  }
                  return (
                    <label key={key}>
                      {labels[key]}
                      <input
                        type={typeof value === 'number' ? 'number' : key === 'email' ? 'email' : 'text'}
                        min={typeof value === 'number' ? 0 : undefined}
                        step={['stock_available', 'min_stock', 'product_price', 'delivery_fee'].includes(key) ? 1 : 'any'}
                        value={String(value)}
                        onChange={e => change(key, typeof value === 'number' ? Number(e.target.value) : e.target.value)}
                      />
                    </label>
                  );
                })}
                <div className={styles.actions}>
                  <button className={styles.primaryBtn} type="submit">{busy ? 'Memproses…' : 'Simpan'}</button>
                  {publishingFrom && (
                    <button type="button" className={styles.ghostBtn} onClick={add}>Batal pilih inventaris</button>
                  )}
                </div>
              </fieldset>
              {kind === 'settings' && (
                <button type="button" className={styles.ghostBtn} onClick={() => void resetPassword()}>
                  Kirim tautan reset password akun
                </button>
              )}
            </form>
          </div>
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
