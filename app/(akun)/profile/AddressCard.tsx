'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { marketplaceRequest } from '@/lib/marketplace/client';
import type { DeliveryAddress } from '@/lib/marketplace/contracts';
import styles from './seller.module.css';

// Alamat pengantaran tersimpan. Sama dengan yang dipakai di keranjang (maks. 10).

const empty: Partial<DeliveryAddress> = { label: '', recipient: '', phone: '', address: '' };

export default function AddressCard() {
  const { user, role } = useAuth();
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<Partial<DeliveryAddress> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const allowed = Boolean(user) && (role === 'pelanggan' || role === 'seller');

  useEffect(() => {
    if (!allowed) return;
    marketplaceRequest<{ addresses: DeliveryAddress[] }>('addresses')
      .then((r) => setAddresses(r.addresses))
      .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat alamat.'))
      .finally(() => setLoaded(true));
  }, [allowed]);

  if (!allowed || !loaded) return null;

  const run = async (task: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try { await task(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan alamat.'); }
    finally { setBusy(false); }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    void run(async () => {
      const saved = await marketplaceRequest<DeliveryAddress>('addresses', 'POST', {
        ...(form.id ? { id: form.id } : {}),
        label: form.label ?? '', recipient: form.recipient ?? '',
        phone: (form.phone ?? '').replace(/[\s-]/g, '').replace(/^\+/, ''), address: form.address ?? '',
      });
      setAddresses((list) => form.id ? list.map((a) => (a.id === saved.id ? saved : a)) : [...list, saved]);
      setForm(null);
    });
  };

  const remove = (address: DeliveryAddress) => {
    if (!window.confirm(`Hapus alamat "${address.label}"?`)) return;
    void run(async () => {
      await marketplaceRequest(`addresses?id=${encodeURIComponent(address.id)}`, 'DELETE');
      setAddresses((list) => list.filter((a) => a.id !== address.id));
    });
  };

  return (
    <section className={styles.card} aria-labelledby="address-card-title">
      <h2 id="address-card-title" className={styles.title}>Alamat pengantaran</h2>
      {addresses.length === 0 && !form && <p className={styles.muted}>Belum ada alamat tersimpan.</p>}
      {addresses.map((a) => (
        <div key={a.id} className={styles.form}>
          <p className={styles.text}><strong>{a.label}</strong><br />{a.recipient} · {a.phone}<br />{a.address}</p>
          <div className={styles.actions}>
            <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => remove(a)}>Hapus</button>
            <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setForm(a)}>Ubah</button>
          </div>
        </div>
      ))}

      {form ? (
        <form className={styles.form} onSubmit={save} noValidate>
          <label className={styles.field}>
            <span className={styles.label}>Label alamat *</span>
            <input className={styles.input} maxLength={40} placeholder="Rumah, kantor" value={form.label ?? ''} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Nama penerima *</span>
            <input className={styles.input} maxLength={100} autoComplete="name" value={form.recipient ?? ''} onChange={(e) => setForm({ ...form, recipient: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Nomor telepon *</span>
            <input className={styles.input} type="tel" inputMode="numeric" maxLength={16} autoComplete="tel" placeholder="081234567890" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Alamat lengkap *</span>
            <textarea className={styles.textarea} rows={3} maxLength={500} autoComplete="street-address" value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </label>
          {error && <div role="alert" className={styles.error}>{error}</div>}
          <div className={styles.actions}>
            <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => { setForm(null); setError(''); }}>Batal</button>
            <button type="submit" className={styles.primaryBtn} disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan alamat'}</button>
          </div>
        </form>
      ) : (
        <>
          {error && <div role="alert" className={styles.error}>{error}</div>}
          {addresses.length < 10 && (
            <button type="button" className={styles.primaryBtn} disabled={busy} onClick={() => setForm(empty)}>Tambah alamat</button>
          )}
        </>
      )}
    </section>
  );
}
