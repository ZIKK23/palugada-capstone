'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { notifyAccount, sendEmailVerification } from '@/lib/account/client';
import { getMyOwnerInvites, respondOwnerInvite, type OwnerInvite } from '@/lib/account/owner-invites';
import styles from './seller.module.css';

// Fase 8a: undangan dari superadmin untuk mengelola toko lama.

const formatDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '-';

export default function OwnerInviteCard() {
  const { user, role } = useAuth();
  const [invites, setInvites] = useState<OwnerInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState<string | null>(null);
  const [verifySent, setVerifySent] = useState(false);

  const load = useCallback(() => {
    getMyOwnerInvites()
      .then((r) => {
        setInvites(r.invites);
        // Claims seller sempat tertinggal dan baru dipulihkan server: perbarui sesi.
        if (r.claims_synced) notifyAccount();
      })
      .catch((err) => console.error('[OwnerInviteCard]', err));
  }, []);

  useEffect(() => {
    if (user && (role === 'pelanggan' || role === 'seller')) load();
  }, [user, role, load]);

  if (accepted) {
    return (
      <section className={styles.card} aria-labelledby="owner-invite-title">
        <h2 id="owner-invite-title" className={styles.title}>Undangan mengelola toko</h2>
        <span className={`${styles.badge} ${styles.badgeOk}`}>Diterima</span>
        <p className={styles.text}>Anda sekarang pengelola <strong>{accepted}</strong>.</p>
        <Link href="/toko" className={styles.primaryBtn}>Buka Toko Saya</Link>
      </section>
    );
  }

  if (!user || role !== 'pelanggan') return null;

  // Penetapan penjual oleh superadmin hanya untuk email yang terverifikasi.
  if (invites.length === 0) {
    if (user.emailVerified !== false || !user.email) return null;
    return (
      <section className={styles.card} aria-labelledby="verify-email-title">
        <h2 id="verify-email-title" className={styles.title}>Verifikasi email</h2>
        <p className={styles.text}>
          Email <strong>{user.email}</strong> belum diverifikasi. Verifikasi diperlukan bila superadmin akan menetapkan akun ini sebagai penjual toko.
        </p>
        {verifySent
          ? <p className={styles.muted}>Tautan verifikasi sudah dikirim. Buka email lalu muat ulang halaman ini.</p>
          : <button type="button" className={styles.ghostBtn} disabled={busy !== null} onClick={async () => {
              setError('');
              setBusy('verify');
              try { await sendEmailVerification(); setVerifySent(true); }
              catch { setError('Gagal mengirim email verifikasi. Coba lagi nanti.'); }
              finally { setBusy(null); }
            }}>{busy === 'verify' ? 'Mengirim…' : 'Kirim email verifikasi'}</button>}
        {error && <div role="alert" className={styles.error}>{error}</div>}
      </section>
    );
  }

  const respond = async (invite: OwnerInvite, action: 'accept' | 'reject') => {
    if (action === 'reject' && !window.confirm(`Tolak undangan mengelola ${invite.business_name}?`)) return;
    setError('');
    setBusy(invite.business_id);
    try {
      await respondOwnerInvite(invite.business_id, action);
      if (action === 'accept') {
        setAccepted(invite.business_name);
        notifyAccount();
      } else {
        setInvites((list) => list.filter((i) => i.business_id !== invite.business_id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses undangan.');
      load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={styles.card} aria-labelledby="owner-invite-title">
      <h2 id="owner-invite-title" className={styles.title}>Undangan mengelola toko</h2>
      {invites.map((invite) => (
        <div key={invite.business_id} className={styles.form}>
          <span className={`${styles.badge} ${styles.badgeWait}`}>Menunggu jawaban Anda</span>
          <p className={styles.text}>
            Superadmin menetapkan akun ini sebagai penjual <strong>{invite.business_name}</strong>.
            Setelah diterima, Anda mengelola toko ini dari menu Toko Saya. Satu akun hanya bisa mengelola satu toko.
          </p>
          <p className={styles.muted}>Berlaku sampai {formatDate(invite.expires_at)}.</p>
          <div className={styles.actions}>
            <button type="button" className={styles.ghostBtn} onClick={() => respond(invite, 'reject')} disabled={busy !== null}>
              Tolak
            </button>
            <button type="button" className={styles.primaryBtn} onClick={() => respond(invite, 'accept')} disabled={busy !== null}>
              {busy === invite.business_id ? 'Memproses…' : 'Terima'}
            </button>
          </div>
        </div>
      ))}
      {error && <div role="alert" className={styles.error}>{error}</div>}
    </section>
  );
}
