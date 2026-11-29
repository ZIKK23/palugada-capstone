'use client';

import { useState } from 'react';
import { createOwnerInvite, previewOwner, type OwnerPreview } from '@/lib/account/owner-invites';
import type { Business } from '@/lib/firestore/types';
import styles from './umkm.module.css';

// Fase 8a: superadmin memeriksa akun lalu mengonfirmasi undangan.
// Toko baru berpindah pemilik setelah pemilik akun menerima di Profil.

const formatDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(iso)) : '-';

const PROVIDER_LABEL: Record<string, string> = { password: 'Email dan password', 'google.com': 'Google' };
const ROLE_LABEL: Record<string, string> = { pelanggan: 'Pelanggan', seller: 'Seller', superadmin: 'Superadmin' };

export default function AssignOwnerModal({ business, onClose, onDone }: {
  business: Business;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [account, setAccount] = useState<OwnerPreview | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAccount(null);
    setConfirmName('');
    if (!email.trim()) return setError('Isi email akun calon penjual.');
    setBusy(true);
    try {
      setAccount(await previewOwner(email));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memeriksa akun.');
    } finally {
      setBusy(false);
    }
  };

  const nameMatches = confirmName.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID')
    === business.business_name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');

  const confirm = async () => {
    if (!account) return;
    setError('');
    setBusy(true);
    try {
      await createOwnerInvite(business.business_id, account.email, confirmName, account.uid);
      onDone(`Undangan dikirim ke ${account.email}. Toko berpindah setelah pemilik akun menerima.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat undangan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.modalBackdrop} onClick={() => !busy && onClose()}>
      <div
        className={`${styles.modal} ${styles.ownerModal}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-owner-title"
      >
        <h3 id="assign-owner-title" className={styles.modalTitle}>Tetapkan penjual</h3>
        <p className={styles.modalDesc}>
          Untuk <strong>{business.business_name}</strong>. Pemilik akun harus menerima undangan di halaman Profil dalam 7 hari.
          Data toko tidak diubah.
        </p>

        <form className={styles.field} onSubmit={check}>
          <label className={styles.fieldLabel} htmlFor="assign-owner-email">Email akun calon penjual</label>
          <div className={styles.fieldRow}>
            <input
              id="assign-owner-email"
              className={styles.fieldInput}
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setAccount(null); }}
              placeholder="nama@contoh.com"
              disabled={busy}
            />
            <button type="submit" className={styles.btnSecondary} disabled={busy}>
              {busy && !account ? 'Memeriksa…' : 'Periksa akun'}
            </button>
          </div>
        </form>

        {account && (
          <>
            <dl className={styles.accountBox}>
              <dt>Nama</dt><dd>{account.display_name || '-'}</dd>
              <dt>Email</dt><dd>{account.email}</dd>
              <dt>Terdaftar</dt><dd>{formatDate(account.created_at)}</dd>
              <dt>Masuk dengan</dt><dd>{account.providers.map((p) => PROVIDER_LABEL[p] ?? p).join(', ') || '-'}</dd>
              <dt>Role</dt><dd>{account.role ? ROLE_LABEL[account.role] ?? account.role : '-'}</dd>
            </dl>
            {account.eligible ? (
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="assign-owner-confirm">
                  Ketik ulang nama toko untuk mengonfirmasi
                </label>
                <input
                  id="assign-owner-confirm"
                  className={styles.fieldInput}
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  placeholder={business.business_name}
                  autoComplete="off"
                  disabled={busy}
                />
                <span className={styles.hintText}>Selama belum diterima, undangan bisa dibatalkan dari tabel UMKM.</span>
              </div>
            ) : (
              <div className={styles.problemBox} role="alert">
                Akun ini belum bisa ditetapkan: {account.problems.join(' ')}
              </div>
            )}
          </>
        )}

        {error && <div className={styles.errorText} role="alert">{error}</div>}

        <div className={styles.modalActions}>
          <button type="button" className={styles.btnSecondary} onClick={onClose} disabled={busy}>Batal</button>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={confirm}
            disabled={busy || !account?.eligible || !nameMatches}
          >
            {busy && account ? 'Mengirim…' : 'Kirim undangan'}
          </button>
        </div>
      </div>
    </div>
  );
}
