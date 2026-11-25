'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import {
  approveApplication,
  getAllApplications,
  rejectApplication,
} from '@/lib/firestore/seller-applications';
import { getAllBisnis } from '@/lib/firestore/bisnis';
import { getUserDocument } from '@/lib/auth';
import type { Business, SellerApplication, SellerApplicationStatus } from '@/lib/firestore/types';
import styles from './pengajuan.module.css';

const STATUS_LABEL: Record<SellerApplicationStatus, string> = {
  menunggu: 'Menunggu',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
};

const formatDate = (d: Date | null) =>
  d ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(d) : '-';

export default function AdminPengajuanPage() {
  const [apps, setApps] = useState<SellerApplication[]>([]);
  const [unowned, setUnowned] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SellerApplicationStatus | ''>('menunggu');
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  // Modal detail
  const [selected, setSelected] = useState<SellerApplication | null>(null);
  const [email, setEmail] = useState<string>('');
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [linkId, setLinkId] = useState('');
  const [note, setNote] = useState('');
  const [canReapply, setCanReapply] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(
    () =>
      Promise.all([getAllApplications(), getAllBisnis()])
        .then(([a, b]) => {
          setApps(a);
          setUnowned(b.filter((x) => !x.owner_uid));
        })
        .catch((err) => {
          console.error('[pengajuan] load', err);
          setToast({ msg: 'Gagal memuat pengajuan.', ok: false });
        })
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const filtered = useMemo(() => (filter ? apps.filter((a) => a.status === filter) : apps), [apps, filter]);
  const count = (s: SellerApplicationStatus) => apps.filter((a) => a.status === s).length;

  const openDetail = (a: SellerApplication) => {
    setSelected(a);
    setDecision('approve');
    setLinkId('');
    setNote('');
    setCanReapply(true);
    setFormError('');
    setEmail('');
    getUserDocument(a.uid).then((u) => setEmail((u?.email as string) ?? '-')).catch(() => setEmail('-'));
  };

  const closeDetail = () => { if (!busy) setSelected(null); };

  const submitDecision = async () => {
    if (!selected) return;
    setFormError('');
    if (decision === 'reject' && note.trim().length < 5) {
      setFormError('Alasan penolakan wajib diisi (minimal 5 karakter).');
      return;
    }
    setBusy(true);
    try {
      if (decision === 'approve') {
        await approveApplication(selected.uid, linkId || null);
        setToast({ msg: `Pengajuan ${selected.business_name} disetujui.`, ok: true });
      } else {
        await rejectApplication(selected.uid, note.trim(), canReapply);
        setToast({ msg: `Pengajuan ${selected.business_name} ditolak.`, ok: true });
      }
      setSelected(null);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan keputusan.');
    } finally {
      setBusy(false);
    }
  };

  const linkedName = (id: string | null) => {
    if (!id) return '-';
    return unowned.find((b) => b.business_id === id)?.business_name ?? id;
  };

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Pengajuan Seller</h1>
          <p className={styles.pageSub}>Tinjau pengajuan toko dari pengguna, lalu setujui atau tolak dengan alasan</p>
        </div>
      </div>

      <div className={styles.statsRow}>
        {(['menunggu', 'disetujui', 'ditolak'] as SellerApplicationStatus[]).map((s) => (
          <div key={s} className={styles.statCard}>
            <span className={styles.statLabel}>{STATUS_LABEL[s]}</span>
            <span className={styles.statValue}>{count(s)}</span>
            <span className={styles.statSub}>pengajuan</span>
          </div>
        ))}
      </div>

      <div className={styles.toolbar}>
        <select
          id="pengajuan-filter-status"
          className={styles.filterSelect}
          value={filter}
          onChange={(e) => setFilter(e.target.value as SellerApplicationStatus | '')}
        >
          <option value="">Semua Status</option>
          <option value="menunggu">Menunggu</option>
          <option value="disetujui">Disetujui</option>
          <option value="ditolak">Ditolak</option>
        </select>
        <span className={styles.count}>{filtered.length} pengajuan</span>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Usaha</th>
              <th>WhatsApp</th>
              <th>Status</th>
              <th>Diajukan</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>{Array.from({ length: 5 }).map((_, j) => <td key={j}><div className={styles.skeleton} /></td>)}</tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className={styles.emptyState}>
                    <div className={styles.emptyIcon}><UserPlus size={48} opacity={0.3} /></div>
                    <p className={styles.emptyText}>Tidak ada pengajuan</p>
                    <p className={styles.emptySub}>Pengajuan dari halaman Profil pengguna akan muncul di sini</p>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((a) => (
                <tr key={a.uid}>
                  <td>
                    <div className={styles.userCell}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.business_logo_url} alt="" className={styles.logoThumb} />
                      <div>
                        <div className={styles.userName}>{a.business_name}</div>
                        <div className={styles.userId}>{a.business_address.slice(0, 40)}{a.business_address.length > 40 ? '…' : ''}</div>
                      </div>
                    </div>
                  </td>
                  <td><span className={styles.date}>{a.business_phone}</span></td>
                  <td>
                    <span className={`${styles.badge} ${a.status === 'menunggu' ? styles.badgeWait : a.status === 'disetujui' ? styles.badgeOk : styles.badgeNo}`}>
                      {STATUS_LABEL[a.status]}
                    </span>
                  </td>
                  <td><span className={styles.date}>{formatDate(a.submittedAt)}</span></td>
                  <td>
                    <button id={`pengajuan-detail-${a.uid}`} className={styles.btnView} onClick={() => openDetail(a)}>
                      {a.status === 'menunggu' ? 'Tinjau' : 'Detail'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className={styles.modalOverlay} onClick={closeDetail}>
          <div className={`${styles.modal} ${styles.modalWide}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="pengajuan-modal-title">
            <div className={styles.detailHead}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={selected.business_logo_url} alt="Logo usaha" className={styles.logoLarge} />
              <div>
                <h2 id="pengajuan-modal-title" className={styles.modalTitle}>{selected.business_name}</h2>
                <span className={`${styles.badge} ${selected.status === 'menunggu' ? styles.badgeWait : selected.status === 'disetujui' ? styles.badgeOk : styles.badgeNo}`}>
                  {STATUS_LABEL[selected.status]}
                </span>
              </div>
            </div>

            <dl className={styles.detailGrid}>
              <dt>Email pemohon</dt><dd>{email || 'Memuat…'}</dd>
              <dt>WhatsApp</dt><dd>{selected.business_phone}</dd>
              <dt>Alamat</dt><dd>{selected.business_address}</dd>
              <dt>Area</dt><dd>{selected.area_name || '—'}</dd>
              <dt>Diajukan</dt><dd>{formatDate(selected.submittedAt)}</dd>
              {selected.status !== 'menunggu' && (
                <>
                  <dt>Diputuskan</dt><dd>{formatDate(selected.decidedAt)}</dd>
                  {selected.status === 'ditolak' && (
                    <>
                      <dt>Alasan</dt><dd>{selected.decision_note ?? '-'}</dd>
                      <dt>Ajukan ulang</dt><dd>{selected.can_reapply ? 'Boleh' : 'Tidak boleh'}</dd>
                    </>
                  )}
                  {selected.status === 'disetujui' && (<><dt>ID toko</dt><dd>{selected.business_id ?? '-'}</dd></>)}
                </>
              )}
            </dl>

            {selected.status === 'menunggu' && (
              <>
                <div className={styles.section}>
                  <span className={styles.sectionTitle}>Keputusan</span>
                  <label className={styles.radioRow}>
                    <input type="radio" name="decision" checked={decision === 'approve'} onChange={() => setDecision('approve')} /> Setujui
                  </label>
                  <label className={styles.radioRow}>
                    <input type="radio" name="decision" checked={decision === 'reject'} onChange={() => setDecision('reject')} /> Tolak
                  </label>
                </div>

                {decision === 'approve' ? (
                  <div className={styles.section}>
                    <label className={styles.sectionTitle} htmlFor="pengajuan-link">Toko</label>
                    <select id="pengajuan-link" className={styles.fieldInput} value={linkId} onChange={(e) => setLinkId(e.target.value)}>
                      <option value="">Buat toko baru dari data pengajuan (langsung aktif)</option>
                      {unowned.map((b) => (
                        <option key={b.business_id} value={b.business_id}>
                          Tautkan ke UMKM lama: {b.business_name}{b.is_active ? '' : ' (nonaktif)'}
                        </option>
                      ))}
                    </select>
                    <span className={styles.hint}>
                      {linkId
                        ? `Akun ini menjadi pemilik "${linkedName(linkId)}". Data UMKM lama tidak diubah.`
                        : 'Hanya UMKM yang belum punya pemilik yang bisa ditautkan.'}
                    </span>
                  </div>
                ) : (
                  <div className={styles.section}>
                    <label className={styles.sectionTitle} htmlFor="pengajuan-note">Alasan penolakan *</label>
                    <textarea id="pengajuan-note" className={styles.fieldInput} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                    <label className={styles.radioRow}>
                      <input type="checkbox" checked={canReapply} onChange={(e) => setCanReapply(e.target.checked)} /> Boleh mengajukan ulang
                    </label>
                  </div>
                )}

                {formError && <div className={`${styles.section}`}><div className={styles.errorBox} role="alert">{formError}</div></div>}
              </>
            )}

            <div className={styles.modalActions} style={{ marginTop: 24 }}>
              <button className={styles.btnCancel} onClick={closeDetail} disabled={busy}>
                {selected.status === 'menunggu' ? 'Batal' : 'Tutup'}
              </button>
              {selected.status === 'menunggu' && (
                <button
                  className={decision === 'approve' ? styles.btnApprove : styles.btnConfirmDelete}
                  onClick={submitDecision}
                  disabled={busy}
                >
                  {busy ? 'Menyimpan…' : decision === 'approve' ? 'Setujui' : 'Tolak Pengajuan'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`${styles.toast} ${toast.ok ? styles.toastOk : styles.toastErr}`}>{toast.msg}</div>
      )}
    </div>
  );
}
