'use client';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import styles from '../toko.module.css';

export default function ExpensePage() {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [note,setNote] = useState('');
  const pending = useRef<{fingerprint:string;key:string}|null>(null);

  async function expense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const entry = {account:fields.get('account'),amount:Number(fields.get('amount')),description:fields.get('description')};
    const fingerprint = JSON.stringify(entry);
    if (pending.current?.fingerprint!==fingerprint) pending.current = {fingerprint,key:crypto.randomUUID()};
    setBusy(true);setError('');setNote('');
    try {
      await marketplaceRequest('seller-finances','POST',{...entry,key:pending.current.key});
      pending.current = null;
      form.reset();setNote('Pengeluaran dicatat.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Pengeluaran gagal dicatat.'); }
    finally { setBusy(false); }
  }
  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Catat Pengeluaran</h1></header>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {note && <p role="status" className={styles.notice}>{note}</p>}
    <div className={styles.stack}>
      <form className={styles.panel} onSubmit={event=>void expense(event)}><h2>Pengeluaran baru</h2>
        <div className={styles.columns}><label>Kategori<select name="account"><option value="bahan_baku">Bahan baku</option><option value="operasional">Operasional</option><option value="transportasi">Transportasi</option><option value="lainnya">Lainnya</option></select></label>
        <label>Jumlah (Rp)<input name="amount" type="number" min={1} step={1} required/></label></div>
        <label>Keterangan<textarea name="description" minLength={5} maxLength={300} required/></label>
        <button className={styles.primaryBtn} disabled={busy}>Catat pengeluaran</button>
      </form>
      <Link href="/toko/keuangan?source=manual" className={styles.link}>Lihat pengeluaran di buku besar</Link>
    </div>
  </main>;
}
