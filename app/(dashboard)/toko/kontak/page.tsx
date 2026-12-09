'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Archive, History, Pencil, Phone, Plus, Search, Truck, User } from 'lucide-react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import CrudModal from '../CrudModal';
import styles from '../toko.module.css';

interface Contact {
  id?: string;
  kind: 'buyer' | 'vendor';
  name: string;
  phone: string;
  archived: boolean;
}
interface ContactOrder {
  id: string;
  total: number;
  status: string;
  createdAt: number;
}
type KindFilter = 'all' | 'buyer' | 'vendor';

const initial: Contact = { kind: 'buyer', name: '', phone: '', archived: false };

const formatDate = (time: number) =>
  new Date(time).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

export default function SellerContacts() {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [form, setForm] = useState<Contact>(initial);
  const [modalOpen, setModalOpen] = useState(false);
  const [history, setHistory] = useState<{ name: string; orders: ContactOrder[] | null } | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    marketplaceRequest<{ contacts: Contact[] }>('seller-contacts')
      .then(data => { if (active) setContacts(data.contacts); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Gagal memuat kontak.'); });
    return () => { active = false; };
  }, []);

  function openCreate() {
    setForm(initial);
    setModalError('');
    setNote('');
    setModalOpen(true);
  }

  function openEdit(contact: Contact) {
    setForm(contact);
    setModalError('');
    setNote('');
    setModalOpen(true);
  }

  function closeModal() {
    if (busy) return;
    setModalOpen(false);
    setModalError('');
    setForm(initial);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setModalError('');
    setNote('');
    try {
      await marketplaceRequest('seller-contacts', 'POST', form);
      const latest = await marketplaceRequest<{ contacts: Contact[] }>('seller-contacts');
      setContacts(latest.contacts);
      setForm(initial);
      setModalOpen(false);
      setNote(form.id ? 'Perubahan kontak berhasil disimpan.' : 'Kontak baru berhasil ditambahkan.');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Permintaan kontak gagal.');
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(contact: Contact) {
    if (!contact.id) return;
    setHistoryError('');
    setHistory({ name: contact.name, orders: null });
    try {
      const data = await marketplaceRequest<{ orders: ContactOrder[] }>(
        `seller-contacts?id=${encodeURIComponent(contact.id)}`,
      );
      setHistory({ name: contact.name, orders: data.orders });
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Gagal memuat riwayat pesanan.');
      setHistory({ name: contact.name, orders: [] });
    }
  }

  const baseList = useMemo(
    () => (contacts ?? []).filter(contact => showArchived || !contact.archived),
    [contacts, showArchived],
  );

  const counts = useMemo(() => {
    const buyers = baseList.filter(contact => contact.kind === 'buyer').length;
    const vendors = baseList.length - buyers;
    const archivedCount = (contacts ?? []).filter(contact => contact.archived).length;
    return { all: baseList.length, buyer: buyers, vendor: vendors, archived: archivedCount };
  }, [baseList, contacts]);

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return baseList.filter(contact => {
      if (kindFilter !== 'all' && contact.kind !== kindFilter) return false;
      if (!keyword) return true;
      return contact.name.toLowerCase().includes(keyword) || contact.phone.toLowerCase().includes(keyword);
    });
  }, [baseList, kindFilter, search]);

  return (
    <main className={styles.workspace}>
      <header className={styles.workspaceHead}>
        <div className={styles.headMeta}>
          <h1 className={styles.title}>Kontak Toko</h1>
          {contacts && <span className={styles.countBadge}>{baseList.length} kontak</span>}
        </div>
        {contacts && (
          <button type="button" className={styles.primaryBtn} disabled={busy} onClick={openCreate}>
            <Plus size={16} aria-hidden />
            Tambah Kontak
          </button>
        )}
      </header>
      {error && <p role="alert" className={styles.notice}>{error}</p>}
      {note && <p role="status" className={styles.notice}>{note}</p>}

      <section className={styles.tableWrap} data-cards="true" aria-label="Daftar kontak">
        {contacts && (
          <div className={styles.tableHead}>
            <div className={styles.toolbar}>
              <div className={styles.searchWrap}>
                <Search size={16} className={styles.searchIcon} aria-hidden />
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder="Cari nama atau nomor telepon…"
                  aria-label="Cari kontak"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />
              </div>
              <div className={styles.pillRow} role="group" aria-label="Filter jenis kontak">
                <button
                  type="button"
                  className={styles.pill}
                  data-active={kindFilter === 'all'}
                  onClick={() => setKindFilter('all')}
                >
                  Semua ({counts.all})
                </button>
                <button
                  type="button"
                  className={styles.pill}
                  data-active={kindFilter === 'buyer'}
                  onClick={() => setKindFilter('buyer')}
                >
                  Pembeli ({counts.buyer})
                </button>
                <button
                  type="button"
                  className={styles.pill}
                  data-active={kindFilter === 'vendor'}
                  onClick={() => setKindFilter('vendor')}
                >
                  Vendor ({counts.vendor})
                </button>
                <button
                  type="button"
                  className={styles.pill}
                  data-active={showArchived}
                  onClick={() => setShowArchived(current => !current)}
                >
                  <Archive size={13} aria-hidden />
                  Arsip ({counts.archived})
                </button>
              </div>
            </div>
          </div>
        )}

        {!contacts && !error && <p role="status" className={styles.empty}>Memuat kontak…</p>}
        {contacts && baseList.length === 0 && (
          <p className={styles.empty}>
            Belum ada kontak. Klik tombol <strong>Tambah Kontak</strong> di atas atau tunggu pesanan masuk untuk mencatat pembeli otomatis.
          </p>
        )}
        {contacts && baseList.length > 0 && visible.length === 0 && (
          <p className={styles.empty}>Tidak ada kontak yang cocok dengan pencarian atau filter.</p>
        )}
        {visible.length > 0 && (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Kontak</th>
                  <th>Jenis</th>
                  <th><span aria-hidden>Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map(contact => (
                  <tr key={contact.id} data-selected={modalOpen && contact.id === form.id}>
                    <td>
                      <div className={styles.cell}>
                        <span className={styles.avatarIcon} data-kind={contact.kind}>
                          {contact.kind === 'buyer' ? <User size={18} aria-hidden /> : <Truck size={18} aria-hidden />}
                        </span>
                        <div>
                          <strong>{contact.name}</strong>
                          <div className={styles.metaStack}>
                            <span className={styles.metaInline}>
                              <Phone size={12} aria-hidden />
                              {contact.phone || 'Nomor belum tercatat'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Jenis">
                      <div className={styles.badgeRow}>
                        <span
                          className={styles.tag}
                          data-tone={contact.archived ? 'off' : contact.kind === 'vendor' ? 'aqua' : undefined}
                        >
                          {contact.kind === 'buyer' ? 'Pembeli' : 'Vendor'}
                        </span>
                        {contact.archived && (
                          <span className={styles.tag} data-tone="off">Arsip</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <button
                          type="button"
                          className={styles.ghostBtn}
                          disabled={busy}
                          aria-label={`Edit ${contact.name}`}
                          onClick={() => openEdit(contact)}
                        >
                          <Pencil size={14} aria-hidden />
                          Edit
                        </button>
                        {contact.kind === 'buyer' && (
                          <button
                            type="button"
                            className={styles.ghostBtn}
                            disabled={busy}
                            aria-label={`Riwayat ${contact.name}`}
                            onClick={() => void openHistory(contact)}
                          >
                            <History size={14} aria-hidden />
                            Riwayat
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CrudModal
        open={modalOpen}
        title={form.id ? 'Edit Kontak' : 'Tambah Kontak'}
        subtitle={form.id ? form.name : 'Simpan kontak pembeli atau vendor pemasok toko Anda.'}
        busy={busy}
        error={modalError}
        onClose={closeModal}
        onSubmit={event => void save(event)}
        footer={
          <>
            <button type="button" className={styles.ghostBtn} disabled={busy} onClick={closeModal}>
              Batal
            </button>
            <button type="submit" className={styles.primaryBtn} disabled={busy}>
              {busy ? 'Menyimpan…' : form.id ? 'Simpan Perubahan' : 'Simpan Kontak'}
            </button>
          </>
        }
      >
        <fieldset className={styles.fields} disabled={busy}>
          <div className={styles.formSection}>
            <span className={styles.formSectionTitle}>Identitas Kontak</span>
            <label>
              Nama *
              <input
                required
                maxLength={100}
                placeholder="Contoh: Ibu Siti / Toko Bahan Jaya"
                value={form.name}
                onChange={event => setForm({ ...form, name: event.target.value })}
              />
            </label>
            <div className={styles.columns}>
              <label>
                Jenis *
                <select
                  disabled={Boolean(form.id)}
                  value={form.kind}
                  onChange={event => setForm({ ...form, kind: event.target.value as Contact['kind'] })}
                >
                  <option value="buyer">Pembeli</option>
                  <option value="vendor">Vendor</option>
                </select>
              </label>
              <label>
                Nomor telepon {form.id ? '' : '*'}
                <input
                  type="tel"
                  required={!form.id}
                  placeholder="08xxxxxxxxxx"
                  value={form.phone}
                  onChange={event => setForm({ ...form, phone: event.target.value })}
                />
              </label>
            </div>
          </div>

          <div className={styles.formSection}>
            <span className={styles.formSectionTitle}>Status Kontak</span>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={form.archived}
                onChange={event => setForm({ ...form, archived: event.target.checked })}
              />
              Arsipkan kontak (sembunyikan dari daftar aktif)
            </label>
          </div>
        </fieldset>
      </CrudModal>

      <CrudModal
        open={Boolean(history)}
        title={history ? `Riwayat Pesanan · ${history.name}` : 'Riwayat Pesanan'}
        subtitle="Daftar pesanan yang tercatat dari pembeli ini."
        error={historyError}
        onClose={() => { setHistory(null); setHistoryError(''); }}
        footer={
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => { setHistory(null); setHistoryError(''); }}
          >
            Tutup
          </button>
        }
      >
        {history?.orders === null ? (
          <p role="status">Memuat riwayat pesanan…</p>
        ) : history?.orders.length ? (
          <div className={styles.orderList}>
            {history.orders.map(order => (
              <div key={order.id} className={styles.orderCard}>
                <div>
                  <Link className={styles.link} href={`/toko/penjualan?id=${encodeURIComponent(order.id)}`}>
                    <strong>#{order.id.slice(0, 8)}</strong>
                  </Link>
                  <p>{formatDate(order.createdAt)}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className={styles.priceText}>{money(order.total)}</div>
                  <span className={styles.tag}>{order.status.replaceAll('_', ' ')}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>Belum ada pesanan dari pembeli ini.</p>
        )}
      </CrudModal>
    </main>
  );
}
