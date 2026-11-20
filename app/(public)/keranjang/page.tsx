'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@/context/AuthContext';
import type { CheckoutGroup, CheckoutPreview, CheckoutSelection, DeliveryAddress } from '@/lib/marketplace/contracts';
import { money } from '@/lib/marketplace/contracts';
import { marketplaceRequest } from '@/lib/marketplace/client';
import styles from '../marketplace.module.css';

interface Cart {
  groups: CheckoutGroup[];
  unavailable: { productId: string; name: string }[];
  addresses: DeliveryAddress[];
}

const emptyAddress = {label:'',recipient:'',phone:'',address:''};

export default function CartPage() {
  const { user, role, loading } = useAuth();
  const router = useRouter();
  const [cart, setCart] = useState<Cart | null>(null);
  const [options, setOptions] = useState<Record<string, Partial<CheckoutSelection>>>({});
  const [address, setAddress] = useState<Partial<DeliveryAddress>>(emptyAddress);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{quote:CheckoutPreview; selections:Partial<CheckoutSelection>[]} | null>(null);
  const request = useRef<{ key: string; fingerprint: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (preview) heading.current?.focus(); }, [preview]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    marketplaceRequest<Cart>('cart').then(data => {
      if (active) setCart(data);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  },[user]);

  const current = user ? cart : null;
  const groups = current?.groups ?? [];
  const discountFor = (group: CheckoutGroup) => group.promotions?.find(promo => promo.id === options[group.businessId]?.promotionId)?.discount ?? 0;
  const total = groups.reduce((sum,group) => sum + group.subtotal
    + (options[group.businessId]?.fulfillment === 'antar' ? group.deliveryFee : 0) - discountFor(group),0);
  const ready = groups.length > 0 && !current?.unavailable.length && groups.every(group => {
    const option = options[group.businessId];
    return option?.payment && option.fulfillment && (option.fulfillment !== 'antar' || option.addressId);
  });

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Permintaan gagal.'); }
    finally { setBusy(false); }
  }
  async function refresh() { setCart(await marketplaceRequest<Cart>('cart')); }
  const setSelection = (id: string, change: Partial<CheckoutSelection>) =>
    setOptions(prev => ({ ...prev, [id]: { ...prev[id], ...change, businessId:id } }));
  const updateUnits = (productId: string, quantity: number) => perform(async () => {
    await marketplaceRequest('cart','PATCH',{ productId, quantity });
    request.current = null;
    await refresh();
  });
  const save = (event: FormEvent) => {
    event.preventDefault();
    void perform(async () => {
      await marketplaceRequest('addresses','POST',address);
      setAddress(emptyAddress);
      await refresh();
    });
  };
  const review = () => perform(async () => {
    const selections = groups.map(group => options[group.businessId]);
    const quote = await marketplaceRequest<CheckoutPreview>('checkout-preview','POST',{selections});
    setPreview({quote,selections});
  });
  const confirm = () => perform(async () => {
    if (!preview) return;
    const {quote,selections} = preview;
    const items = quote.shops.flatMap(shop=>shop.items.map(({productId,quantity,price})=>({productId,quantity,price})));
    const fingerprint = JSON.stringify({selections,total:quote.total,items});
    if (request.current?.fingerprint !== fingerprint) request.current = { key: crypto.randomUUID(), fingerprint };
    const result = await marketplaceRequest<{ orderIds: string[] }>('checkout','POST',{
      key:request.current.key,selections,items,expectedTotal:quote.total,
    });
    router.push(result.orderIds.length === 1 ? `/pesanan?id=${encodeURIComponent(result.orderIds[0])}` : '/pesanan');
  });

  if (loading) return <main className={styles.page}><p>Memuat keranjang…</p></main>;
  if (!user || role === 'superadmin') return <main className={styles.page}><h1>Keranjang</h1><Link href="/login">Masuk sebagai pembeli</Link></main>;
  if (preview) return <main className={styles.page}>
    <header>
      <p className={styles.step}>Keranjang / Tinjau pesanan</p>
      <h1 ref={heading} tabIndex={-1}>Tinjau pesanan</h1>
      <p>Periksa barang, alamat, dan pembayaran sebelum membuat pesanan.</p>
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {preview.quote.shops.map(shop=><section className={styles.panel} key={shop.businessId}>
      <h2>{shop.businessName}</h2>
      {shop.demo && <p>Pesanan demo untuk mencoba alur belanja.</p>}
      {shop.items.map(item=><div className={styles.row} key={item.productId}>
        <span>{item.name} × {item.quantity}</span><strong>{money(item.price*item.quantity)}</strong>
      </div>)}
      <div className={styles.summary}>
        <div className={styles.row}><span>Subtotal</span><span>{money(shop.subtotal)}</span></div>
        <div className={styles.row}><span>Ongkir</span><span>{money(shop.deliveryFee)}</span></div>
        {shop.discount>0 && <div className={styles.row}><span>Potongan promo</span><span>−{money(shop.discount)}</span></div>}
        <div className={styles.row}><strong>Total toko</strong><strong>{money(shop.total)}</strong></div>
      </div>
      <p><strong>Pembayaran</strong> · {shop.payment==='qris'?'QRIS, unggah bukti setelah pesanan dibuat':'Tunai saat barang diterima'}</p>
      <p><strong>{shop.fulfillment==='ambil'?'Ambil di toko':'Diantar'}</strong> · {
        shop.address ? `${shop.address.recipient}, ${shop.address.address}` : shop.pickupAddress}</p>
    </section>)}
    <footer className={styles.panel}>
      <div className={styles.row}><strong>Total pembayaran</strong><strong>{money(preview.quote.total)}</strong></div>
      <div className={styles.actions}>
        <button disabled={busy} onClick={()=>void perform(async()=>{setPreview(null); await refresh();})}>Ubah keranjang</button>
        <button className={styles.primary} disabled={busy} onClick={()=>void confirm()}>{busy?'Memproses…':'Buat pesanan'}</button>
      </div>
    </footer>
  </main>;
  return <main className={styles.page}>
    <header><p className={styles.step}>Belanja / Keranjang</p><h1>Keranjang</h1><Link href="/pesanan">Pesanan Saya</Link></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!current && !error && <p>Memuat keranjang…</p>}
    {current && !groups.length && !current.unavailable.length && <p>Keranjang kosong. <Link href="/katalog?type=product">Lihat produk</Link></p>}
    {current?.unavailable.map(item => <section className={styles.panel} key={item.productId}>
      <p>{item.name} tidak dapat dipesan saat ini.</p>
      <button disabled={busy} onClick={() => void updateUnits(item.productId,0)}>Hapus dari keranjang</button>
    </section>)}
    {groups.length > 1 && <p>Setiap toko akan menerima satu pesanan terpisah.</p>}
    {groups.map(group => <section key={group.businessId} className={styles.panel}>
      <h2>{group.businessName}</h2>
      {group.demo && <p>Toko demo. Pilihan pembayaran digunakan untuk simulasi.</p>}
      {group.items.map(item => <div key={item.productId} className={styles.row}>
        <div><Link href={`/produk/${encodeURIComponent(item.productId)}`}>{item.name}</Link><p>{money(item.price)} × {item.quantity}</p></div>
        <div className={styles.actions}>
          <button disabled={busy || item.quantity <= 1} aria-label={`Kurangi ${item.name}`} onClick={() => void updateUnits(item.productId,item.quantity - 1)}>−</button>
          <button disabled={busy || item.quantity >= 99} aria-label={`Tambah ${item.name}`} onClick={() => void updateUnits(item.productId,item.quantity + 1)}>+</button>
          <button disabled={busy} onClick={() => void updateUnits(item.productId,0)}>Hapus</button>
        </div>
      </div>)}
      <p>Subtotal {money(group.subtotal)}</p>
      {Boolean(group.promotions?.length) && <label>Promo toko<select disabled={busy} value={options[group.businessId]?.promotionId ?? ''} onChange={event => setSelection(group.businessId,{promotionId:event.target.value || undefined})}>
        <option value="">Tanpa promo</option>
        {group.promotions?.map(promo => <option key={promo.id} value={promo.id}>{promo.name} · Hemat {money(promo.discount)}</option>)}
      </select></label>}
      {discountFor(group) > 0 && <p>Potongan {money(discountFor(group))}</p>}
      <div className={styles.grid}>
        <label>Pembayaran<select disabled={busy} value={options[group.businessId]?.payment ?? ''} onChange={event => setSelection(group.businessId,{payment:event.target.value as CheckoutSelection['payment']})}>
          <option value="">Pilih pembayaran</option>{group.paymentOptions.map(option => <option key={option} value={option}>{option === 'qris' ? 'QRIS' : 'Tunai'}</option>)}
        </select></label>
        <label>Pemenuhan<select disabled={busy} value={options[group.businessId]?.fulfillment ?? ''} onChange={event => setSelection(group.businessId,{fulfillment:event.target.value as CheckoutSelection['fulfillment']})}>
          <option value="">Pilih pemenuhan</option>{group.fulfillmentOptions.map(option => <option key={option} value={option}>{option === 'ambil' ? 'Ambil di toko' : `Diantar · ${money(group.deliveryFee)}`}</option>)}
        </select></label>
      </div>
      {options[group.businessId]?.fulfillment === 'ambil' && <p>Lokasi ambil {group.pickupAddress}</p>}
      {options[group.businessId]?.fulfillment === 'antar' && <label>Alamat pengantaran<select disabled={busy} value={options[group.businessId]?.addressId ?? ''} onChange={event => setSelection(group.businessId,{addressId:event.target.value})}>
        <option value="">Pilih alamat</option>
        {current?.addresses.map(saved => <option key={saved.id} value={saved.id}>{saved.label} · {saved.address}</option>)}
      </select></label>}
      {(!group.paymentOptions.length || !group.fulfillmentOptions.length) && <p>Toko belum menyiapkan opsi pembayaran dan pemenuhan.</p>}
    </section>)}
    {groups.some(group => group.fulfillmentOptions.includes('antar')) && <section className={styles.panel}>
      <h2>Alamat tersimpan</h2>
      {current?.addresses.map(saved => <div className={styles.row} key={saved.id}>
        <p>{saved.label} · {saved.address}</p>
        <div className={styles.actions}><button disabled={busy} onClick={() => setAddress(saved)}>Edit</button><button disabled={busy} onClick={() => void perform(async () => {
          await marketplaceRequest(`addresses?id=${encodeURIComponent(saved.id)}`,'DELETE');
          setOptions(prev => Object.fromEntries(Object.entries(prev).map(([id, option]) => [id, option.addressId === saved.id ? { ...option, addressId: undefined } : option])));
          await refresh();
        })}>Hapus</button></div>
      </div>)}
      <form onSubmit={save} className={styles.grid}>
        <label>Label<input required maxLength={40} value={address.label ?? ''} onChange={event => setAddress({...address,label:event.target.value})}/></label>
        <label>Penerima<input required maxLength={100} value={address.recipient ?? ''} onChange={event => setAddress({...address,recipient:event.target.value})}/></label>
        <label>Telepon<input required type="tel" maxLength={15} value={address.phone ?? ''} onChange={event => setAddress({...address,phone:event.target.value})}/></label>
        <label>Alamat lengkap<textarea required maxLength={500} value={address.address ?? ''} onChange={event => setAddress({...address,address:event.target.value})}/></label>
        <button disabled={busy} type="submit">Simpan alamat</button>
        {address.id && <button type="button" onClick={() => setAddress(emptyAddress)}>Batal edit</button>}
      </form>
    </section>}
    {groups.length > 0 && <footer className={styles.panel}><strong>Total {money(total)}</strong>
      <button className={styles.primary} disabled={!ready || busy} onClick={() => void review()}>Tinjau pesanan</button>
    </footer>}
  </main>;
}
