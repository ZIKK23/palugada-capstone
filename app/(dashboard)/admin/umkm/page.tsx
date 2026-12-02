'use client';

import { Archive, ArrowLeft, Building2, Check, Circle, FileUp, LoaderCircle, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import Icon from '@/components/shared/Icon';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getAllBisnis, deleteBisnis, updateBisnis } from '@/lib/firestore/bisnis';
import type { Business } from '@/lib/firestore/types';
import { cancelOwnerInvite, getOwnerOverview, type OwnerInvite } from '@/lib/account/owner-invites';
import { getAdminShops, type ShopAggregate } from '@/lib/account/admin-shops';
import { READINESS_SHORT_LABELS } from '@/lib/marketplace/admin-metrics';
import { AREAS } from '@/lib/marketplace/areas';
import { money } from '@/lib/marketplace/contracts';
import AssignOwnerModal from './AssignOwnerModal';
import styles from './umkm.module.css';

const formatDay = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(iso)) : '-';

export default function AdminUmkmPage() {
  const router = useRouter();

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [filtered, setFiltered] = useState<Business[]>([]);
  const [search, setSearch] = useState('');
  const [filterArea, setFilterArea] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Business | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [owners, setOwners] = useState<Record<string, string | null>>({});
  const [invites, setInvites] = useState<Record<string, OwnerInvite>>({});
  const [ownerError, setOwnerError] = useState(false);
  const [assignTarget, setAssignTarget] = useState<Business | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  // Angka transaksi dan kesiapan checkout dari server. Gagal → kolom menampilkan "—", tabel tetap tampil.
  const [aggregates, setAggregates] = useState<Record<string, ShopAggregate> | null>(null);
  const [aggregateError, setAggregateError] = useState(false);

  const loadAggregates = useCallback(async () => {
    try {
      const data = await getAdminShops();
      setAggregates(data.shops);
      setAggregateError(false);
    } catch (err) {
      console.error('[umkm] aggregates', err);
      setAggregateError(true);
    }
  }, []);

  const loadOwners = useCallback(async () => {
    try {
      const data = await getOwnerOverview();
      setOwners(data.owners);
      setInvites(Object.fromEntries(data.invites.map((i) => [i.business_id, i])));
      setOwnerError(false);
    } catch (err) {
      console.error('[umkm] owners', err);
      setOwnerError(true);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await getAllBisnis();
    const visible = data.filter((b) => !b.deletedAt);
    setBusinesses(visible);
    setFiltered(visible.filter((b) => b.is_active));
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    loadOwners();
    loadAggregates();
  }, [loadData, loadOwners, loadAggregates]);

  // Filter logic
  useEffect(() => {
    const base = businesses.filter((b) => showArchived ? !b.is_active : b.is_active);
    let result = base;
    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (b) =>
          b.business_name.toLowerCase().includes(q) ||
          (b.owner_name ?? '').toLowerCase().includes(q) ||
          (b.business_phone ?? '').includes(q)
      );
    }
    if (filterArea) {
      result = result.filter((b) => b.area_name === filterArea);
    }
    setFiltered(result);
    setSelected([]);
  }, [search, filterArea, businesses, showArchived]);

  // Distinct areas for filter dropdown
  // Hanya area resmi; area lama di luar daftar tidak ditawarkan sebagai saringan.
  const uniqueAreas = AREAS.filter((area) => businesses.some((b) => b.area_name === area));

  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3000);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteBisnis(deleteTarget.business_id);
      showToast(`UMKM "${deleteTarget.business_name}" berhasil dihapus secara permanen.`, true);
      setDeleteTarget(null);
      await loadData();
    } catch {
      showToast('Gagal menghapus UMKM.', false);
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (b: Business) => {
    setRestoring(b.business_id);
    try {
      await updateBisnis(b.business_id, { is_active: true });
      showToast(`UMKM "${b.business_name}" berhasil diaktifkan kembali.`, true);
      await loadData();
    } catch {
      showToast('Gagal mengaktifkan UMKM.', false);
    } finally {
      setRestoring(null);
    }
  };

  const handleCancelInvite = async (b: Business) => {
    setCancelling(b.business_id);
    try {
      await cancelOwnerInvite(b.business_id);
      showToast(`Undangan untuk "${b.business_name}" dibatalkan.`, true);
      await loadOwners();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membatalkan undangan.', false);
    } finally {
      setCancelling(null);
    }
  };

  const ownerCell = (b: Business) => {
    if (b.owner_uid) {
      return <span className={styles.ownerEmail}>{owners[b.business_id] ?? (ownerError ? 'Sudah ada pemilik' : 'Memuat…')}</span>;
    }
    const invite = invites[b.business_id];
    if (invite && invite.status === 'menunggu') {
      return (
        <>
          <span className={styles.ownerNone}>Diundang: {invite.email}</span>
          <span className={styles.hintText}>Berlaku sampai {formatDay(invite.expires_at)}</span>
          <button
            id={`btn-batal-undangan-${b.business_id}`}
            className={styles.ownerBtn}
            onClick={() => handleCancelInvite(b)}
            disabled={cancelling === b.business_id}
          >
            {cancelling === b.business_id ? 'Membatalkan…' : 'Batalkan undangan'}
          </button>
        </>
      );
    }
    return (
      <>
        <span className={styles.ownerNone}>
          Belum ada pemilik{invite?.status === 'kedaluwarsa' ? ' (undangan kedaluwarsa)' : ''}
        </span>
        <button
          id={`btn-tetapkan-penjual-${b.business_id}`}
          className={styles.ownerBtn}
          onClick={() => setAssignTarget(b)}
          disabled={ownerError}
        >
          Tetapkan penjual
        </button>
      </>
    );
  };

  const aggregateOf = (b: Business) => (aggregates ? aggregates[b.business_id] : undefined);
  const emptyMetric = (b: Business) => (
    <span className={styles.ownerNone}>{aggregateError || aggregates || !b.is_active ? '—' : 'Memuat…'}</span>
  );

  const salesCell = (b: Business) => {
    const agg = aggregateOf(b);
    if (!agg) return emptyMetric(b);
    return (
      <>
        <span className={styles.metricValue}>{agg.orders30.toLocaleString('id-ID')} pesanan</span>
        <span className={styles.hintText}>{money(agg.gmv30)}</span>
      </>
    );
  };

  const readinessCell = (b: Business) => {
    const agg = aggregateOf(b);
    if (!agg) return emptyMetric(b);
    if (agg.readiness.ready) return <span className={styles.tagKategori}><Icon icon={Circle} size={8} fill /> Siap</span>;
    return (
      <>
        <span className={styles.tagRange}>Belum siap · {agg.readiness.missing.length}</span>
        <ul className={styles.gapList}>
          {agg.readiness.missing.map((code) => (
            <li key={code}><Icon icon={X} size={12} /> {READINESS_SHORT_LABELS[code]}</li>
          ))}
        </ul>
      </>
    );
  };

  const catalogCell = (b: Business) => {
    const agg = aggregateOf(b);
    if (!agg) return emptyMetric(b);
    return (
      <span className={styles.mono} title={`${agg.activeProducts} produk aktif, ${agg.activeServices} jasa aktif`}>
        {agg.activeProducts} / {agg.activeServices}
      </span>
    );
  };

  const toggleSelect = (id: string, checked: boolean) =>
    setSelected((s) => (checked ? [...s, id] : s.filter((x) => x !== id)));

  const toggleAll = (checked: boolean) =>
    setSelected(checked ? filtered.map((b) => b.business_id) : []);

  const allChecked = filtered.length > 0 && selected.length === filtered.length;

  return (
    <div className={styles.page}>
      {/* ===== Header ===== */}
      <div className={styles.adminHeader}>
        <div>
          <h1 className={styles.title}>UMKM &amp; Penyedia Jasa</h1>
        </div>
        <div className={styles.headerActions}>
          <button
            id="btn-lihat-arsip-umkm"
            className={styles.btnSecondary}
            onClick={() => { setShowArchived((v) => !v); setSearch(''); setFilterArea(''); }}
          >
            {showArchived ? <><Icon icon={ArrowLeft} /> Kembali ke Aktif</> : <><Icon icon={Archive} /> Lihat Diarsipkan</>}
          </button>
          <button
            id="btn-import-umkm"
            className={styles.btnSecondary}
            onClick={() => router.push('/admin/umkm/import')}
          >
            <Icon icon={FileUp} /> Import UMKM
          </button>
          <button
            id="btn-import-produk"
            className={styles.btnSecondary}
            onClick={() => router.push('/admin/produk/import')}
          >
            <Icon icon={FileUp} /> Import Produk
          </button>
          <button
            id="btn-import-jasa"
            className={styles.btnSecondary}
            onClick={() => router.push('/admin/jasa/import')}
          >
            <Icon icon={FileUp} /> Import Jasa
          </button>
          <button
            id="btn-tambah-umkm"
            className={styles.btnPrimary}
            onClick={() => router.push('/admin/umkm/tambah')}
          >
            <Icon icon={Plus} /> Tambah UMKM / Usaha
          </button>
        </div>
      </div>

      {/* ===== Toolbar ===== */}
      <div className={styles.toolbar}>
        <div className={styles.searchBox}>
          <span className={styles.searchIcon}><Icon icon={Search} size={15} /></span>
          <input
            id="input-search-umkm"
            className={styles.searchInput}
            type="text"
            placeholder="Cari nama usaha, pemilik, atau telepon..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className={styles.selectFilter}
          value={filterArea}
          onChange={(e) => setFilterArea(e.target.value)}
        >
          <option value="">Semua Dusun</option>
          {uniqueAreas.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </select>

        {selected.length > 0 && (
          <div className={styles.bulkActions}>
            <span className={styles.bulkCount}>{selected.length} dipilih</span>
            <button
              className={`${styles.btnGhost} ${styles.btnDanger}`}
              onClick={() => {
                // Toko berpemilik tidak bisa dihapus; lewati.
                const target = filtered.find((b) => selected.includes(b.business_id) && !b.owner_uid);
                if (target) setDeleteTarget(target);
                else showToast('Toko yang sudah punya pemilik tidak bisa dihapus.', false);
              }}
            >
              <Icon icon={Trash2} /> Hapus
            </button>
          </div>
        )}
      </div>

      {/* ===== Table ===== */}
      {loading ? (
        <div className={styles.loadingWrap}>
          <div className={styles.spinner} />
          <p>Memuat data UMKM...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}><Icon icon={Building2} size={40} /></div>
          <p className={styles.emptyTitle}>Belum ada UMKM</p>
          <p className={styles.emptyDesc}>
            {search || filterArea
              ? 'Tidak ada hasil yang sesuai filter. Coba ubah pencarian.'
              : 'Tambahkan UMKM/Penyedia Jasa baru untuk memulai.'}
          </p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th style={{ width: 40 }}>
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={(e) => toggleAll(e.target.checked)}
                    />
                  </th>
                  <th>Nama Usaha</th>
                  <th>Pemilik</th>
                  <th>Pesanan &amp; GMV 30 hari</th>
                  <th>Kesiapan checkout</th>
                  <th title="Produk aktif / jasa aktif">Produk / Jasa aktif</th>
                  <th>Dusun / Area</th>
                  <th>No. Telepon</th>
                  <th>Status</th>
                  <th style={{ width: 80, textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b.business_id} className={styles.tableRow}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.includes(b.business_id)}
                        onChange={(e) => toggleSelect(b.business_id, e.target.checked)}
                      />
                    </td>
                    <td className={styles.tdProduk}>
                      <div className={styles.produkCell}>
                        {b.business_logo_url ? (
                          <img
                            className={styles.thumbnail}
                            src={b.business_logo_url}
                            alt={b.business_name}
                          />
                        ) : (
                          <div className={styles.thumbPlaceholder}>
                            {b.business_name[0]?.toUpperCase() ?? 'U'}
                          </div>
                        )}
                        <div>
                          <div className={styles.produkName}>
                            {showArchived ? b.business_name : (
                              <Link className={styles.nameLink} href={`/admin/umkm/${b.business_id}`}>{b.business_name}</Link>
                            )}
                          </div>
                          {b.owner_name && (
                            <div className={styles.produkDesc}>oleh {b.owner_name}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td><div className={styles.ownerCell}>{ownerCell(b)}</div></td>
                    <td><div className={styles.ownerCell}>{salesCell(b)}</div></td>
                    <td><div className={`${styles.ownerCell} ${styles.readinessCell}`}>{readinessCell(b)}</div></td>
                    <td>{catalogCell(b)}</td>
                    <td>{b.area_name ?? '—'}</td>
                    <td className={styles.mono}>{b.business_phone ?? '—'}</td>
                    <td>
                      <span className={b.is_active ? styles.tagKategori : styles.tagRange}>
                        {b.is_active ? <><Icon icon={Circle} size={8} fill /> Aktif</> : 'Nonaktif'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className={styles.actionGroup}>
                        {showArchived ? (
                          <button
                            id={`btn-restore-${b.business_id}`}
                            className={styles.kebab}
                            onClick={() => handleRestore(b)}
                            disabled={restoring === b.business_id}
                            title="Aktifkan Kembali"
                          >
                            {restoring === b.business_id ? <Icon icon={LoaderCircle} /> : <Icon icon={RotateCcw} />}
                          </button>
                        ) : (
                          <>
                            <button
                              id={`btn-edit-${b.business_id}`}
                              className={styles.kebab}
                              onClick={() => router.push(`/admin/umkm/${b.business_id}/edit`)}
                              title="Edit"
                            >
                              <Icon icon={Pencil} />
                            </button>
                            {/* Toko berpemilik tidak bisa dihapus (Rules menolak); cukup dinonaktifkan. */}
                            {!b.owner_uid && (
                              <button
                                id={`btn-hapus-${b.business_id}`}
                                className={`${styles.kebab} ${styles.kebabDanger}`}
                                onClick={() => setDeleteTarget(b)}
                                title="Hapus"
                              >
                                <Icon icon={Trash2} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Table footer */}
          <div className={styles.tableFoot}>
            <span className={styles.tableCount}>
              {showArchived
                ? `${filtered.length} UMKM diarsipkan`
                : `Menampilkan ${filtered.length} dari ${businesses.filter(b => b.is_active).length} pelaku usaha aktif`}
            </span>
          </div>
        </div>
      )}

      {/* ===== Delete Modal ===== */}
      {deleteTarget && (
        <div className={styles.modalBackdrop} onClick={() => !deleting && setDeleteTarget(null)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>Hapus UMKM?</h3>
            <p className={styles.modalDesc}>
              UMKM <strong>&ldquo;{deleteTarget.business_name}&rdquo;</strong> akan dihapus secara permanen dari database.
            </p>
            <div className={styles.modalActions}>
              <button
                id="btn-batal-hapus"
                className={styles.btnSecondary}
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Batal
              </button>
              <button
                id="btn-konfirmasi-hapus"
                className={styles.btnDangerSolid}
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? 'Memproses...' : 'Ya, Nonaktifkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {assignTarget && (
        <AssignOwnerModal
          business={assignTarget}
          onClose={() => setAssignTarget(null)}
          onDone={async (message) => {
            setAssignTarget(null);
            showToast(message, true);
            await loadOwners();
          }}
        />
      )}

      {/* ===== Toast ===== */}
      {toast && (
        <div className={`${styles.toast} ${toast.ok ? styles.toastOk : styles.toastErr}`}>
          {toast.ok ? <Icon icon={Check} /> : <Icon icon={X} />} {toast.msg}
        </div>
      )}
    </div>
  );
}
