'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MapPin, Plus, ShoppingCart, Store, TicketPercent, Trash2 } from 'lucide-react';
import CategoryIcon from '@/components/marketplace/CategoryIcon';
import Choice from '@/components/marketplace/Choice';
import Stepper from '@/components/marketplace/Stepper';
import styles from '@/components/marketplace/checkout.module.css';
import store from '@/components/marketplace/storefront.module.css';
import { useAuth } from '@/context/AuthContext';
import type { CheckoutGroup, CheckoutPreview, CheckoutSelection, DeliveryAddress } from '@/lib/marketplace/contracts';
import { money } from '@/lib/marketplace/contracts';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { notifyCart } from '@/lib/marketplace/storefront';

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
  const [formOpen, setFormOpen] = useState(false);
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
  async function refresh() {
    setCart(await marketplaceRequest<Cart>('cart'));
    notifyCart();
  }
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
      setFormOpen(false);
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
    notifyCart();
    router.push(result.orderIds.length === 1 ? `/pesanan?id=${encodeURIComponent(result.orderIds[0])}` : '/pesanan');
  });

  const steps = (active: number) => <ol className={styles.steps} aria-label="Langkah belanja">
    {['Keranjang','Tinjau','Pesanan'].map((label,index) => <li key={label} aria-current={index === active ? 'step' : undefined} data-done={index < active}>{label}</li>)}
  </ol>;
  const itemRow = (item: CheckoutGroup['items'][number], controls?: boolean) => <div key={item.productId} className={styles.item}>
    <span className={styles.thumb}><CategoryIcon category={item.name} size={28}/></span>
    <div className={styles.itemInfo}>
      {controls ? <Link href={`/produk/${encodeURIComponent(item.productId)}`}>{item.name}</Link> : <span>{item.name}</span>}
      <p>{money(item.price)}{!controls && ` × ${item.quantity}`}</p>
    </div>
    {controls && <div className={styles.itemControls}>
      <Stepper readOnly value={item.quantity} max={99} label={item.name} disabled={busy} onChange={quantity => void updateUnits(item.productId,quantity)}/>
      <button type="button" disabled={busy} aria-label={`Hapus ${item.name} dari keranjang`} onClick={() => void updateUnits(item.productId,0)}><Trash2 size={20} aria-hidden/></button>
    </div>}
    <strong>{money(item.price * item.quantity)}</strong>
  </div>;

  if (loading) return <main className={store.page}><p role="status">Memuat keranjang…</p></main>;
  if (!user || role === 'superadmin') return <main className={store.page}><h1 className={store.catalogTitle}>Keranjang</h1>
    <div className={store.empty}><ShoppingCart size={40} aria-hidden/><p>Masuk dengan akun pembeli untuk melihat keranjang.</p><Link className={store.primary} href="/login">Masuk</Link></div></main>;
  if (preview) return <main className={`${store.page} ${styles.hasBar}`}>
    {steps(1)}
    <h1 className={store.catalogTitle} ref={heading} tabIndex={-1}>Tinjau pesanan</h1>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.layout}>
      <div className={styles.column}>{preview.quote.shops.map(shop=><section className={styles.shop} key={shop.businessId}>
        <h2><Store size={20} aria-hidden/>{shop.businessName}</h2>
        {shop.demo && <p className={store.notice}>Pesanan demo untuk mencoba alur belanja.</p>}
        {shop.items.map(item => itemRow(item))}
        <dl className={styles.facts}>
          <div><dt>Pembayaran</dt><dd>{shop.payment==='qris'?'QRIS, unggah bukti setelah pesanan dibuat':'Tunai saat barang diterima'}</dd></div>
          <div><dt>{shop.fulfillment==='ambil'?'Ambil di toko':'Diantar ke'}</dt><dd>{shop.address ? `${shop.address.recipient}, ${shop.address.address}` : shop.pickupAddress}</dd></div>
        </dl>
        <dl className={styles.sums}>
          <div><dt>Subtotal</dt><dd>{money(shop.subtotal)}</dd></div>
          <div><dt>Ongkir</dt><dd>{money(shop.deliveryFee)}</dd></div>
          {shop.discount>0 && <div><dt>Potongan promo</dt><dd>−{money(shop.discount)}</dd></div>}
          <div><dt>Total toko</dt><dd><strong>{money(shop.total)}</strong></dd></div>
        </dl>
      </section>)}</div>
      <aside className={styles.bar}>
        <p><span>Total pembayaran</span><strong>{money(preview.quote.total)}</strong></p>
        <button type="button" className={store.primary} disabled={busy} onClick={()=>void confirm()}>{busy?'Memproses…':'Buat pesanan'}</button>
        <button type="button" className={store.outline} disabled={busy} onClick={()=>void perform(async()=>{setPreview(null); await refresh();})}>Ubah</button>
      </aside>
    </div>
  </main>;

  const empty = current && !groups.length && !current.unavailable.length;
  return <main className={`${store.page} ${groups.length ? styles.hasBar : ''}`}>
    {groups.length > 0 && steps(0)}
    <h1 className={store.catalogTitle}>Keranjang</h1>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!current && !error && <p role="status">Memuat keranjang…</p>}
    {empty && <div className={store.empty}><ShoppingCart size={40} aria-hidden/><p>Keranjang Anda masih kosong.</p><Link className={store.primary} href="/katalog?type=product">Lihat produk</Link></div>}
    <div className={styles.layout}>
      <div className={styles.column}>
        {current?.unavailable.map(item => <section className={styles.shop} key={item.productId}>
          <p>{item.name} tidak dapat dipesan saat ini.</p>
          <button type="button" className={store.outline} disabled={busy} onClick={() => void updateUnits(item.productId,0)}>Hapus dari keranjang</button>
        </section>)}
        {groups.map(group => {
          const option = options[group.businessId];
          const addresses = current?.addresses ?? [];
          return <section key={group.businessId} className={styles.shop}>
            <h2><Store size={20} aria-hidden/><Link href={`/bisnis/${encodeURIComponent(group.businessId)}`}>{group.businessName}</Link></h2>
            {group.demo && <p className={store.notice}>Toko demo. Pilihan pembayaran digunakan untuk simulasi.</p>}
            {group.items.map(item => itemRow(item,true))}
            {Boolean(group.promotions?.length) && <label className={styles.field}><span><TicketPercent size={18} aria-hidden/>Promo toko</span><select disabled={busy} value={option?.promotionId ?? ''} onChange={event => setSelection(group.businessId,{promotionId:event.target.value || undefined})}>
              <option value="">Tanpa promo</option>
              {group.promotions?.map(promo => <option key={promo.id} value={promo.id}>{promo.name}, hemat {money(promo.discount)}</option>)}
            </select></label>}
            <Choice legend="Pembayaran" name={`bayar-${group.businessId}`} disabled={busy} value={option?.payment}
              choices={group.paymentOptions.map(value => ({value,label:value === 'qris' ? 'QRIS' : 'Tunai',note:value === 'qris' ? 'Unggah bukti setelah pesan' : 'Bayar saat barang diterima'}))}
              onChange={value => setSelection(group.businessId,{payment:value as CheckoutSelection['payment']})}/>
            <Choice legend="Cara terima" name={`terima-${group.businessId}`} disabled={busy} value={option?.fulfillment}
              choices={group.fulfillmentOptions.map(value => ({value,label:value === 'ambil' ? 'Ambil di toko' : 'Diantar',note:value === 'ambil' ? group.pickupAddress : `Ongkir ${money(group.deliveryFee)}`}))}
              onChange={value => setSelection(group.businessId,{fulfillment:value as CheckoutSelection['fulfillment']})}/>
            {option?.fulfillment === 'antar' && (addresses.length
              ? <Choice legend="Alamat pengantaran" name={`alamat-${group.businessId}`} disabled={busy} value={option.addressId}
                choices={addresses.map(saved => ({value:saved.id,label:saved.label,note:`${saved.recipient}, ${saved.address}`}))}
                onChange={addressId => setSelection(group.businessId,{addressId})}/>
              : <p className={store.notice}>Tambahkan alamat pengantaran di bawah.</p>)}
            {(!group.paymentOptions.length || !group.fulfillmentOptions.length) && <p className={store.notice}>Toko belum menyiapkan opsi pembayaran dan pemenuhan.</p>}
            <dl className={styles.sums}>
              <div><dt>Subtotal</dt><dd>{money(group.subtotal)}</dd></div>
              {option?.fulfillment === 'antar' && <div><dt>Ongkir</dt><dd>{money(group.deliveryFee)}</dd></div>}
              {discountFor(group) > 0 && <div><dt>Potongan promo</dt><dd>−{money(discountFor(group))}</dd></div>}
            </dl>
          </section>;
        })}
        {groups.some(group => group.fulfillmentOptions.includes('antar')) && <section className={styles.shop}>
          <h2><MapPin size={20} aria-hidden/>Alamat tersimpan</h2>
          {current?.addresses.map(saved => <div className={styles.address} key={saved.id}>
            <p><strong>{saved.label}</strong><br/>{saved.address}</p>
            <div className={store.detailActions}><button type="button" className={store.outline} disabled={busy} onClick={() => { setAddress(saved); setFormOpen(true); }}>Ubah</button><button type="button" className={store.outline} disabled={busy} onClick={() => void perform(async () => {
              await marketplaceRequest(`addresses?id=${encodeURIComponent(saved.id)}`,'DELETE');
              setOptions(prev => Object.fromEntries(Object.entries(prev).map(([id, option]) => [id, option.addressId === saved.id ? { ...option, addressId: undefined } : option])));
              await refresh();
            })}>Hapus</button></div>
          </div>)}
          {!formOpen && Boolean(current?.addresses.length)
            ? <button type="button" className={store.outline} disabled={busy} onClick={() => { setAddress(emptyAddress); setFormOpen(true); }}><Plus size={18} aria-hidden/>Tambah alamat</button>
            : <form onSubmit={save} className={styles.form}>
              <label className={styles.field}><span>Label alamat</span><input required maxLength={40} placeholder="Rumah, kantor" value={address.label ?? ''} onChange={event => setAddress({...address,label:event.target.value})}/></label>
              <label className={styles.field}><span>Nama penerima</span><input required maxLength={100} autoComplete="name" value={address.recipient ?? ''} onChange={event => setAddress({...address,recipient:event.target.value})}/></label>
              <label className={styles.field}><span>Nomor telepon</span><input required type="tel" maxLength={15} autoComplete="tel" value={address.phone ?? ''} onChange={event => setAddress({...address,phone:event.target.value})}/></label>
              <label className={styles.field} data-wide><span>Alamat lengkap</span><textarea required rows={3} maxLength={500} autoComplete="street-address" value={address.address ?? ''} onChange={event => setAddress({...address,address:event.target.value})}/></label>
              <div className={store.detailActions} data-wide>
                <button className={store.primary} disabled={busy} type="submit">Simpan alamat</button>
                {Boolean(current?.addresses.length) && <button type="button" className={store.outline} onClick={() => { setAddress(emptyAddress); setFormOpen(false); }}>Batal</button>}
              </div>
            </form>}
        </section>}
      </div>
      {groups.length > 0 && <aside className={styles.bar}>
        {groups.length > 1 && <small>Setiap toko menerima satu pesanan terpisah.</small>}
        <p><span>Total</span><strong>{money(total)}</strong></p>
        <button type="button" className={store.primary} disabled={!ready || busy} onClick={() => void review()}>Tinjau pesanan</button>
        {!ready && <small role="status">{current?.unavailable.length ? 'Hapus produk yang tidak tersedia dulu.' : groups.some(group => options[group.businessId]?.fulfillment === 'antar' && !options[group.businessId]?.addressId) ? 'Pilih alamat pengantaran dulu.' : 'Pilih pembayaran dan cara terima untuk tiap toko.'}</small>}
      </aside>}
    </div>
  </main>;
}
