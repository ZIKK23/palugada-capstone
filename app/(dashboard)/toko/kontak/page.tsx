'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money } from '@/lib/marketplace/contracts';
import styles from '../toko.module.css';

interface Contact { id?: string; kind: 'buyer' | 'vendor'; name: string; phone: string; archived: boolean }
interface ContactOrder {id:string; total:number; status:string; createdAt:number}
const initial: Contact = {kind:'buyer',name:'',phone:'',archived:false};

export default function SellerContacts() {
  const [contacts,setContacts] = useState<Contact[] | null>(null);
  const [form,setForm] = useState<Contact>(initial);
  const [history,setHistory] = useState<{name:string; orders:ContactOrder[]} | null>(null);
  const [showArchived,setShowArchived] = useState(false);
  const [error,setError] = useState('');
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=> {
    let active = true;
    marketplaceRequest<{contacts:Contact[]}>('seller-contacts')
      .then(data=>{if(active)setContacts(data.contacts);}).catch(error=>{if(active)setError(error.message);});
    return ()=>{active=false;};
  },[]);

  async function perform(action:()=>Promise<void>) {
    setBusy(true); setError(''); setNote('');
    try { await action(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Permintaan kontak gagal.'); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    await perform(async ()=>{
      await marketplaceRequest('seller-contacts','POST',form);
      setContacts((await marketplaceRequest<{contacts:Contact[]}>('seller-contacts')).contacts);
      setForm(initial);
      setNote('Kontak disimpan.');
    });
  }

  const visible = contacts?.filter(contact=>showArchived || !contact.archived) ?? [];
  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Kontak Toko</h1></header>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {note && <p role="status" className={styles.notice}>{note}</p>}
    <div className={styles.split}>
      <div className={styles.stack}>
      <section className={styles.tableWrap} aria-label="Daftar kontak">
        <div className={styles.tableHead}><label className={styles.check}><input type="checkbox" checked={showArchived} onChange={event=>setShowArchived(event.target.checked)}/>Tampilkan kontak diarsipkan</label></div>
        {!contacts && !error && <p role="status" className={styles.empty}>Memuat kontak…</p>}
        {contacts && !visible.length && <p className={styles.empty}>Belum ada kontak.</p>}
        {visible.length > 0 && <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Nama</th><th>Jenis</th><th><span aria-hidden>Aksi</span></th></tr></thead>
          <tbody>{visible.map(contact=><tr key={contact.id} data-selected={contact.id === form.id}>
          <td><div><strong>{contact.name}</strong><p>{contact.phone || 'Nomor belum tercatat'}</p></div></td>
          <td data-label="Jenis"><span className={styles.tag} data-tone={contact.archived ? 'off' : undefined}>{contact.kind==='buyer'?'Pembeli':'Vendor'}{contact.archived && ' · arsip'}</span></td>
          <td><div className={styles.actions}>
            <button type="button" className={styles.ghostBtn} disabled={busy} aria-label={`Edit ${contact.name}`} onClick={()=>setForm(contact)}>Edit</button>
            {contact.kind === 'buyer' && <button type="button" className={styles.ghostBtn} disabled={busy} aria-label={`Riwayat ${contact.name}`} onClick={()=>void perform(async ()=>{
              const data = await marketplaceRequest<{orders:ContactOrder[]}>(`seller-contacts?id=${encodeURIComponent(contact.id!)}`);
              setHistory({name:contact.name,orders:data.orders});
            })}>Riwayat</button>}
          </div></td>
        </tr>)}</tbody></table></div>}
      </section>
      {history && <section className={styles.panel}><h2>Pesanan {history.name}</h2>
        {history.orders.length ? history.orders.map(order=><p key={order.id}>#{order.id.slice(0,8)} · {money(order.total)} · {order.status.replaceAll('_',' ')}</p>) : <p>Belum ada pesanan.</p>}
      </section>}
      </div>
      <form className={styles.panel} onSubmit={event=>void save(event)}>
        <h2>{form.id ? 'Edit kontak' : 'Tambah kontak'}</h2>
        <fieldset className={styles.fields} disabled={busy}>
          <label>Nama<input required maxLength={100} value={form.name} onChange={event=>setForm({...form,name:event.target.value})}/></label>
          <label>Jenis<select disabled={Boolean(form.id)} value={form.kind} onChange={event=>setForm({...form,kind:event.target.value as Contact['kind']})}><option value="buyer">Pembeli</option><option value="vendor">Vendor</option></select></label>
          <label>Nomor telepon<input type="tel" required={!form.id} value={form.phone} onChange={event=>setForm({...form,phone:event.target.value})}/></label>
          <label className={styles.check}><input type="checkbox" checked={form.archived} onChange={event=>setForm({...form,archived:event.target.checked})}/>Arsipkan kontak</label>
          <button className={styles.primaryBtn} type="submit">Simpan</button>
          {form.id && <button type="button" className={styles.ghostBtn} onClick={()=>setForm(initial)}>Batal edit</button>}
        </fieldset>
      </form>
    </div>
  </main>;
}
