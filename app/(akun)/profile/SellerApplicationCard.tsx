'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import {
  getMyApplication,
  normalizePhone,
  PHONE_PATTERN,
  submitApplication,
} from '@/lib/firestore/seller-applications';
import { AREAS } from '@/lib/marketplace/areas';
import type { SellerApplication } from '@/lib/firestore/types';
import styles from './seller.module.css';

const formatDate = (d: Date | null) =>
  d ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(d) : '-';

const SellerApplicationCard = () => {
  const { user, role } = useAuth();
  const [app, setApp] = useState<SellerApplication | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState('');
  const [logo, setLogo] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!user) return;
    getMyApplication(user.uid)
      .then((a) => {
        setApp(a);
        if (a) {
          setName(a.business_name);
          setPhone(a.business_phone);
          setAddress(a.business_address);
          setArea(a.area_name);
          setLogo(a.business_logo_url);
        }
      })
      .catch((err) => console.error('[SellerApplicationCard]', err))
      .finally(() => setLoaded(true));
  }, [user]);

  if (!user || !loaded || role === 'superadmin') return null;

  const handleLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Logo harus berupa gambar PNG, JPG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran logo maksimal 5 MB.');
      return;
    }
    try {
      setCompressing(true);
      setLogo(await compressToWebPBase64(file, 400, 0.7));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses logo.');
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanPhone = normalizePhone(phone);
    if (name.trim().length < 3) return setError('Nama usaha minimal 3 karakter.');
    if (!PHONE_PATTERN.test(cleanPhone)) return setError('Nomor WhatsApp harus diawali 08 atau 62, 10–15 digit.');
    if (address.trim().length < 10) return setError('Alamat usaha minimal 10 karakter.');
    if (!AREAS.includes(area)) return setError('Pilih area usaha.');
    if (!logo) return setError('Logo usaha wajib diunggah.');

    setSending(true);
    try {
      const input = {
        business_name: name.trim(),
        business_phone: cleanPhone,
        business_address: address.trim(),
        area_name: area,
        business_logo_url: logo,
      };
      await submitApplication(user.uid, input, app?.status === 'ditolak');
      setApp({
        ...(app ?? { uid: user.uid, decision_note: null, can_reapply: false, business_id: null, decidedAt: null, decidedBy: null }),
        ...input,
        status: 'menunggu',
        submittedAt: new Date(),
      });
      setFormOpen(false);
    } catch (err) {
      console.error('[submitApplication]', err);
      setError('Gagal mengirim pengajuan. Periksa kembali data lalu coba lagi.');
    } finally {
      setSending(false);
    }
  };

  // ---------- Tampilan status ----------
  let body: React.ReactNode;
  const isSeller = role === 'seller' || app?.status === 'disetujui';

  if (isSeller) {
    body = (
      <>
        <span className={`${styles.badge} ${styles.badgeOk}`}>Disetujui</span>
        <p className={styles.text}>Toko Anda sudah aktif. Kelola toko dari menu Toko Saya.</p>
        <Link href="/toko" className={styles.primaryBtn}>Buka Toko Saya</Link>
      </>
    );
  } else if (app?.status === 'menunggu' && !formOpen) {
    body = (
      <>
        <span className={`${styles.badge} ${styles.badgeWait}`}>Menunggu persetujuan</span>
        <p className={styles.text}>
          Pengajuan <strong>{app.business_name}</strong> dikirim {formatDate(app.submittedAt)}. Superadmin akan meninjaunya.
        </p>
      </>
    );
  } else if (app?.status === 'ditolak' && !formOpen) {
    body = (
      <>
        <span className={`${styles.badge} ${styles.badgeNo}`}>Ditolak</span>
        <p className={styles.text}>Alasan: {app.decision_note ?? '-'}</p>
        {app.can_reapply ? (
          <button type="button" className={styles.primaryBtn} onClick={() => setFormOpen(true)}>Perbaiki & Ajukan Ulang</button>
        ) : (
          <p className={styles.muted}>Pengajuan ini tidak dapat diajukan ulang.</p>
        )}
      </>
    );
  } else if (!formOpen) {
    body = (
      <>
        <p className={styles.text}>Punya usaha di Banjarsari? Ajukan toko Anda agar bisa berjualan di PALUGADA.</p>
        <button type="button" className={styles.primaryBtn} onClick={() => setFormOpen(true)}>Ajukan Sekarang</button>
      </>
    );
  } else {
    body = (
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.logoRow}>
          <button type="button" className={styles.logoBox} onClick={() => fileRef.current?.click()} aria-label="Unggah logo usaha">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="Logo usaha" className={styles.logoImg} />
            ) : (
              <span className={styles.logoPlaceholder}>Logo</span>
            )}
          </button>
          <div>
            <span className={styles.label}>Logo usaha *</span>
            <p className={styles.muted}>{compressing ? 'Memproses gambar…' : 'PNG/JPG/WebP, maks 5 MB.'}</p>
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogo} hidden />
        </div>

        <label className={styles.field}>
          <span className={styles.label}>Nama usaha *</span>
          <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Nomor WhatsApp usaha *</span>
          <input className={styles.input} type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="081234567890" required />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Alamat usaha *</span>
          <textarea className={styles.textarea} rows={3} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} required />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Area usaha *</span>
          <select className={styles.input} value={area} onChange={(e) => setArea(e.target.value)} required>
            <option value="">Pilih area</option>
            {AREAS.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>

        {error && <div role="alert" className={styles.error}>{error}</div>}

        <div className={styles.actions}>
          <button type="button" className={styles.ghostBtn} onClick={() => { setFormOpen(false); setError(''); }} disabled={sending}>Batal</button>
          <button type="submit" className={styles.primaryBtn} disabled={sending || compressing}>
            {sending ? 'Mengirim…' : 'Kirim Pengajuan'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="seller-card-title">
      <h2 id="seller-card-title" className={styles.title}>Mulai Berjualan</h2>
      {body}
    </section>
  );
};

export default SellerApplicationCard;
