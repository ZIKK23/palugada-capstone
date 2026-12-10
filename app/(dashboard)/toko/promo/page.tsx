'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, Pencil, Plus, Search, Tag } from 'lucide-react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import type { Promotion } from '@/lib/marketplace/promotions';
import CrudModal from '../CrudModal';
import styles from '../toko.module.css';

interface Data {
  promotions: Promotion[];
  products: { id: string; name: string }[];
}
interface Form {
  id?: string;
  name: string;
  type: Promotion['type'];
  amount: number;
  starts: string;
  ends: string;
  active: boolean;
  productIds: string[];
}
type StatusFilter = 'all' | 'active' | 'inactive';

const initial: Form = { name: '', type: 'fixed', amount: 0, starts: '', ends: '', active: true, productIds: [] };
const localDateTime = (time: number) => new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const period = (time: number) => new Date(time).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

// Sama dengan aturan potongan di lib/marketplace/promotions.ts: berlaku bila aktif dan startsAt <= sekarang < endsAt.
type PromoStatus = 'berlaku' | 'terjadwal' | 'berakhir' | 'nonaktif';
const promoStatus = (promo: Promotion, now: number): PromoStatus =>
  !promo.active ? 'nonaktif' : promo.endsAt <= now ? 'berakhir' : promo.startsAt > now ? 'terjadwal' : 'berlaku';
const STATUS_LABEL: Record<PromoStatus, string> = {
  berlaku: 'Berlaku',
  terjadwal: 'Terjadwal',
  berakhir: 'Berakhir',
  nonaktif: 'Nonaktif',
};
// "Aktif" = masih bisa dipakai pembeli sekarang atau nanti; promo yang sudah berakhir ikut Nonaktif.
const isActiveStatus = (status: PromoStatus) => status === 'berlaku' || status === 'terjadwal';

export default function SellerPromos() {
  const [data, setData] = useState<Data | null>(null);
  // Waktu saat data dimuat, dipakai untuk label status promo.
  const [loadedAt, setLoadedAt] = useState(0);
  const [form, setForm] = useState<Form>(initial);
  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    marketplaceRequest<Data>('seller-promos')
      .then(result => { if (active) { setData(result); setLoadedAt(Date.now()); } })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Gagal memuat promo.'); });
    return () => { active = false; };
  }, []);

  function openCreate() {
    setForm(initial);
    setModalError('');
    setSaved('');
    setModalOpen(true);
  }

  function openEdit(promo: Promotion) {
    setForm({
      ...promo,
      starts: localDateTime(promo.startsAt),
      ends: localDateTime(promo.endsAt),
    });
    setModalError('');
    setSaved('');
    setModalOpen(true);
  }

  function closeModal() {
    if (busy) return;
    setModalOpen(false);
    setModalError('');
    setForm(initial);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setModalError('');
    setSaved('');
    try {
      const { starts, ends, ...payload } = form;
      await marketplaceRequest('seller-promos', 'POST', {
        ...payload,
        startsAt: new Date(starts).getTime(),
        endsAt: new Date(ends).getTime(),
      });
      setData(await marketplaceRequest<Data>('seller-promos'));
      setLoadedAt(Date.now());
      setForm(initial);
      setModalOpen(false);
      setSaved(form.id ? 'Perubahan promo berhasil disimpan.' : 'Promo baru berhasil ditambahkan.');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Promo gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  const productMap = useMemo(
    () => new Map((data?.products ?? []).map(product => [product.id, product.name])),
    [data],
  );

  const statuses = useMemo(
    () => new Map((data?.promotions ?? []).map(promo => [promo.id, promoStatus(promo, loadedAt)])),
    [data, loadedAt],
  );

  const counts = useMemo(() => {
    const list = data?.promotions ?? [];
    const activeCount = list.filter(promo => isActiveStatus(statuses.get(promo.id) ?? 'nonaktif')).length;
    return { all: list.length, active: activeCount, inactive: list.length - activeCount };
  }, [data, statuses]);

  const filteredPromos = useMemo(() => {
    const list = data?.promotions ?? [];
    const keyword = search.trim().toLowerCase();
    return list.filter(promo => {
      const isActive = isActiveStatus(statuses.get(promo.id) ?? 'nonaktif');
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'inactive' && isActive) return false;
      if (!keyword) return true;
      const prodNames = promo.productIds.map(id => productMap.get(id) ?? '').join(' ').toLowerCase();
      return promo.name.toLowerCase().includes(keyword) || prodNames.includes(keyword);
    });
  }, [data, search, statusFilter, productMap, statuses]);

  const allSelected = Boolean(data?.products.length) && form.productIds.length === (data?.products.length ?? 0);

  function toggleAllProducts() {
    if (!data) return;
    setForm(current => ({
      ...current,
      productIds: allSelected ? [] : data.products.map(product => product.id),
    }));
  }

  return (
    <main className={styles.workspace}>
      <header className={styles.workspaceHead}>
        <div className={styles.headMeta}>
          <h1 className={styles.title}>Promo Toko</h1>
          {data && <span className={styles.countBadge}>{data.promotions.length} promo</span>}
        </div>
        {data && (
          <button type="button" className={styles.primaryBtn} disabled={busy} onClick={openCreate}>
            <Plus size={16} aria-hidden />
            Tambah Promo
          </button>
        )}
      </header>
      {error && <p role="alert" className={styles.notice}>{error}</p>}
      {saved && <p role="status" className={styles.notice}>{saved}</p>}

      <section className={styles.tableWrap} data-cards="true" aria-label="Daftar promo">
        {data && (
          <div className={styles.tableHead}>
            <div className={styles.toolbar}>
              <div className={styles.searchWrap}>
                <Search size={16} className={styles.searchIcon} aria-hidden />
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder="Cari nama promo atau produk…"
                  aria-label="Cari promo"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />
              </div>
              <div className={styles.pillRow} role="group" aria-label="Filter status promo">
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
        )}

        {!data && !error && <p role="status" className={styles.empty}>Memuat promo…</p>}
        {data && data.promotions.length === 0 && (
          <p className={styles.empty}>
            Belum ada promo. Klik tombol <strong>Tambah Promo</strong> di atas untuk membuat potongan harga.
          </p>
        )}
        {data && data.promotions.length > 0 && filteredPromos.length === 0 && (
          <p className={styles.empty}>Tidak ada promo yang cocok dengan pencarian atau filter.</p>
        )}
        {data && filteredPromos.length > 0 && (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Promo</th>
                  <th>Potongan</th>
                  <th>Status</th>
                  <th><span aria-hidden>Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {filteredPromos.map(promo => {
                  const affected = promo.productIds
                    .map(id => productMap.get(id))
                    .filter((item): item is string => Boolean(item));
                  return (
                    <tr key={promo.id} data-selected={modalOpen && promo.id === form.id}>
                      <td>
                        <div>
                          <strong>{promo.name}</strong>
                          <div className={styles.metaStack}>
                            <span className={styles.metaInline}>
                              <Calendar size={13} aria-hidden />
                              {period(promo.startsAt)} – {period(promo.endsAt)}
                            </span>
                          </div>
                          {affected.length > 0 && (
                            <div className={styles.metaStack}>
                              <span className={styles.metaInline}>
                                <Tag size={13} aria-hidden />
                                {affected.join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td data-label="Potongan" className={styles.num}>
                        <span className={styles.priceText}>
                          {promo.type === 'percent' ? `${promo.amount}%` : money(promo.amount)}
                        </span>
                      </td>
                      <td data-label="Status">
                        {(() => {
                          const status = statuses.get(promo.id) ?? 'nonaktif';
                          const tone = status === 'berlaku' ? undefined : status === 'terjadwal' ? 'aqua' : 'off';
                          return <span className={styles.tag} data-tone={tone}>{STATUS_LABEL[status]}</span>;
                        })()}
                      </td>
                      <td>
                        <div className={styles.actions}>
                          <button
                            type="button"
                            className={styles.ghostBtn}
                            disabled={busy}
                            aria-label={`Edit ${promo.name}`}
                            onClick={() => openEdit(promo)}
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

      {data && (
        <CrudModal
          open={modalOpen}
          title={form.id ? 'Edit Promo' : 'Tambah Promo'}
          subtitle={form.id ? form.name : 'Atur potongan harga untuk produk pilihan di toko Anda.'}
          busy={busy}
          error={modalError}
          onClose={closeModal}
          onSubmit={event => void submit(event)}
          footer={
            <>
              <button type="button" className={styles.ghostBtn} disabled={busy} onClick={closeModal}>
                Batal
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={busy || !form.productIds.length}>
                {busy ? 'Menyimpan…' : form.id ? 'Simpan Perubahan' : 'Simpan Promo'}
              </button>
            </>
          }
        >
          <fieldset disabled={busy} className={styles.fields}>
            <div className={styles.formSection}>
              <span className={styles.formSectionTitle}>Detail Potongan</span>
              <label>
                Nama promo *
                <input
                  value={form.name}
                  required
                  minLength={3}
                  maxLength={100}
                  placeholder="Contoh: Diskon Akhir Pekan"
                  onChange={event => setForm({ ...form, name: event.target.value })}
                />
              </label>
              <div className={styles.columns}>
                <label>
                  Jenis potongan *
                  <select
                    value={form.type}
                    onChange={event => setForm({ ...form, type: event.target.value as Promotion['type'] })}
                  >
                    <option value="fixed">Nominal (Rp)</option>
                    <option value="percent">Persentase (%)</option>
                  </select>
                </label>
                <label>
                  Nilai potongan *
                  <input
                    type="number"
                    min={1}
                    max={form.type === 'percent' ? 100 : 1e12}
                    value={form.amount}
                    required
                    onChange={event => setForm({ ...form, amount: Number(event.target.value) })}
                  />
                </label>
              </div>
            </div>

            <div className={styles.formSection}>
              <span className={styles.formSectionTitle}>Periode &amp; Status</span>
              <div className={styles.columns}>
                <label>
                  Mulai *
                  <input
                    type="datetime-local"
                    required
                    value={form.starts}
                    onChange={event => setForm({ ...form, starts: event.target.value })}
                  />
                </label>
                <label>
                  Berakhir *
                  <input
                    type="datetime-local"
                    required
                    value={form.ends}
                    onChange={event => setForm({ ...form, ends: event.target.value })}
                  />
                </label>
              </div>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={event => setForm({ ...form, active: event.target.checked })}
                />
                Aktifkan promo selama periode ini
              </label>
            </div>

            <div className={styles.formSection}>
              <span className={styles.formSectionTitle}>Produk Promo *</span>
              {data.products.length === 0 ? (
                <p className={styles.hintBox}>Belum ada produk aktif di toko Anda untuk diberi promo.</p>
              ) : (
                <div className={styles.checkListBox}>
                  <div className={styles.checkListHead}>
                    <span>{form.productIds.length} dari {data.products.length} produk dipilih</span>
                    <button type="button" className={styles.textBtn} onClick={toggleAllProducts}>
                      {allSelected ? 'Kosongkan' : 'Pilih semua'}
                    </button>
                  </div>
                  <div className={styles.checkListScroll}>
                    {data.products.map(product => (
                      <label className={styles.checkListItem} key={product.id}>
                        <input
                          type="checkbox"
                          checked={form.productIds.includes(product.id)}
                          onChange={event =>
                            setForm({
                              ...form,
                              productIds: event.target.checked
                                ? [...form.productIds, product.id]
                                : form.productIds.filter(id => id !== product.id),
                            })
                          }
                        />
                        <span>{product.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {!form.productIds.length && data.products.length > 0 && (
                <p className={styles.uploadHint}>Pilih minimal satu produk agar promo dapat disimpan.</p>
              )}
            </div>
          </fieldset>
        </CrudModal>
      )}
    </main>
  );
}
