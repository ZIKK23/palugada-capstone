'use client';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronLeft, MapPin, PackageOpen, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money, type Order } from '@/lib/marketplace/contracts';
import CategoryIcon from './CategoryIcon';
import { closedStatuses, date, fulfillmentLabels, historyLabels, paymentLabels, type OrderDetail } from '@/lib/marketplace/order-labels';
import styles from './checkout.module.css';
import store from './storefront.module.css';

const needsPayment = (order: Order) => order.paymentMethod === 'qris' && order.fulfillmentStatus === 'menunggu' && ['menunggu','ditolak'].includes(order.paymentStatus);
const isExpired = (order: Order) => needsPayment(order) && order.paymentDeadlineAt !== null && Date.now() >= order.paymentDeadlineAt;
const tabs: { label: string; match: (order: Order) => boolean }[] = [
  { label:'Semua', match:() => true },
  { label:'Perlu dibayar', match:needsPayment },
  { label:'Diproses', match:order => !needsPayment(order) && ['menunggu','diproses'].includes(order.fulfillmentStatus) },
  { label:'Siap dan diantar', match:order => ['siap','dalam_pengantaran'].includes(order.fulfillmentStatus) },
  { label:'Selesai', match:order => order.fulfillmentStatus === 'selesai' },
  { label:'Dibatalkan', match:order => ['dibatalkan','kedaluwarsa'].includes(order.fulfillmentStatus) },
];

const OrderStatus = ({ order }: { order: Order }) => <span className={styles.status}
  data-tone={needsPayment(order) ? 'act' : ['dibatalkan','kedaluwarsa'].includes(order.fulfillmentStatus) ? 'off' : 'on'}>
  {needsPayment(order) ? 'Perlu dibayar' : fulfillmentLabels[order.fulfillmentStatus]}
</span>;

const OrderItems = ({ items }: { items: Order['items'] }) => <>{items.map(item => <div className={styles.item} key={item.productId}>
  <span className={styles.thumb}><CategoryIcon category={item.name} size={28}/></span>
  <div className={styles.itemInfo}><Link href={`/produk/${encodeURIComponent(item.productId)}`}>{item.name}</Link><p>{money(item.price)} × {item.quantity}</p></div>
  <strong>{money(item.price * item.quantity)}</strong>
</div>)}</>;

const Progress = ({ order }: { order: Order }) => {
  if (['dibatalkan','kedaluwarsa'].includes(order.fulfillmentStatus)) return null;
  const steps = [['menunggu','Dibuat'],['diproses','Diproses'],['siap','Siap'],...(order.fulfillmentMethod === 'antar' ? [['dalam_pengantaran','Diantar']] : []),['selesai','Selesai']];
  const current = steps.findIndex(([status]) => status === order.fulfillmentStatus);
  return <ol className={styles.progress} aria-label="Perkembangan pesanan">
    {steps.map(([status,label],index) => <li key={status} data-done={index < current || order.fulfillmentStatus === 'selesai'} aria-current={index === current ? 'step' : undefined}>{label}</li>)}
  </ol>;
};

const OrderList = ({ orders }: { orders: Order[] }) => {
  const [tab,setTab] = useState(0);
  const shown = orders.filter(tabs[tab].match);
  return <div className={styles.tabsWrap}>
    <div className={styles.tabs} role="tablist" aria-label="Status pesanan">
      {tabs.map(({label,match},index) => {
        const count = index ? orders.filter(match).length : 0;
        return <button key={label} type="button" role="tab" id={`pesanan-${index}`} aria-controls="daftar-pesanan" aria-selected={tab === index} onClick={() => setTab(index)}>{label}{count > 0 && ` (${count})`}</button>;
      })}
    </div>
    <div className={styles.orders} id="daftar-pesanan" role="tabpanel" aria-labelledby={`pesanan-${tab}`}>
      {shown.map(order => <article className={styles.order} key={order.id}>
        <header><h2><Store size={18} aria-hidden/>{order.businessName}</h2><OrderStatus order={order}/></header>
        <OrderItems items={order.items.slice(0,2)}/>
        <footer>
          <span>{date(order.createdAt)}{order.items.length > 2 && `, ${order.items.length - 2} produk lainnya`}</span>
          <div><span>{paymentLabels[order.paymentStatus]}</span><strong>{money(order.total)}</strong>
            <Link className={`${needsPayment(order) && !isExpired(order) ? store.primary : store.outline} ${styles.open}`} href={`/pesanan?id=${encodeURIComponent(order.id)}`} aria-label={`Rincian pesanan ${order.businessName} ${order.id.slice(0,8)}`}>
              {needsPayment(order) && !isExpired(order) ? 'Bayar sekarang' : 'Lihat rincian'}</Link></div>
        </footer>
      </article>)}
      {!shown.length && <div className={store.empty}><PackageOpen size={40} aria-hidden/><p>{tab ? 'Tidak ada pesanan dengan status ini.' : 'Anda belum punya pesanan.'}</p>
        {!tab && <Link className={store.primary} href="/katalog?type=product">Mulai belanja</Link>}</div>}
    </div>
  </div>;
};

const BuyerOrders = ({ selectedId }: { selectedId?: string }) => {
  const { user } = useAuth();
  const [orders,setOrders] = useState<Order[] | null>(null);
  const [detail,setDetail] = useState<OrderDetail | null>(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [revision,setRevision] = useState(0);
  const url = selectedId ? `orders?id=${encodeURIComponent(selectedId)}` : 'orders';

  useEffect(() => {
    if (!user) return;
    let active = true;
    marketplaceRequest<OrderDetail & { orders: Order[] }>(url).then(result => {
      if (!active) return;
      if (selectedId) setDetail(result); else setOrders(result.orders);
    }).catch((error: Error) => { if (active) setError(error.message); });
    return () => { active = false; };
  },[user,url,selectedId,revision]);

  async function perform(action: string, file?: File) {
    setBusy(true);
    setError('');
    try {
      let proof: string | undefined;
      if (file) {
        if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Gunakan gambar PNG, JPEG, atau WebP maksimal 5 MB.');
        proof = await compressToWebPBase64(file,1000,.65);
      }
      await marketplaceRequest(url,'PATCH',{ action, reason:'', proof });
      setRevision(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Status gagal diperbarui.');
    } finally { setBusy(false); }
  }

  const alert = error && <p role="alert" className={styles.error}>{error}</p>;
  if (!selectedId) return <>{alert}{orders ? <OrderList orders={orders}/> : !error && <p role="status">Memuat pesanan…</p>}</>;
  if (!detail) return <>{alert}{!error && <p role="status">Memuat pesanan…</p>}</>;
  const { order, history, proof, qrisImage } = detail;
  const payable = needsPayment(order) && !isExpired(order);
  const open = !['dibatalkan','kedaluwarsa'].includes(order.fulfillmentStatus);
  return <>
    {alert}
    <div className={styles.layout}>
      <div className={styles.column}>
        <section className={styles.shop}>
          <div className={styles.address}><p><strong>Pesanan #{order.id.slice(0,8)}</strong><br/>{date(order.createdAt)} WIB</p><OrderStatus order={order}/></div>
          {order.demo && <p className={store.notice}>Pesanan demo. Gunakan gambar uji untuk bukti QRIS.</p>}
          <Progress order={order}/>
        </section>
        <section className={styles.shop}>
          <h2><Store size={20} aria-hidden/><Link href={`/bisnis/${encodeURIComponent(order.businessId)}`}>{order.businessName}</Link></h2>
          <OrderItems items={order.items}/>
          <dl className={styles.sums}>
            <div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
            {Boolean(order.discount) && <div><dt>Promo {order.promotion?.name}</dt><dd>−{money(order.discount ?? 0)}</dd></div>}
            <div><dt>Ongkir</dt><dd>{money(order.deliveryFee)}</dd></div>
            <div><dt>Total</dt><dd><strong>{money(order.total)}</strong></dd></div>
          </dl>
        </section>
        <section className={styles.shop}>
          <h2><MapPin size={20} aria-hidden/>{order.fulfillmentMethod === 'antar' && order.address ? 'Diantar ke' : 'Ambil di toko'}</h2>
          {order.fulfillmentMethod === 'antar' && order.address
            ? <p><strong>{order.address.recipient}</strong><br/>{order.address.phone}<br/>{order.address.address}</p> : <p>{order.pickupAddress}</p>}
        </section>
      </div>
      <div className={styles.column}>
        <section className={styles.shop}>
          <h2>Pembayaran {order.paymentMethod === 'qris' ? 'QRIS' : 'tunai'}</h2>
          <p><span className={styles.status} data-tone={payable ? 'act' : open ? 'on' : 'off'}>{paymentLabels[order.paymentStatus]}</span></p>
          {order.paymentMethod === 'tunai' && order.paymentStatus === 'menunggu' && open && <p>{order.demo ? `Simulasi pembayaran tunai ${money(order.total)}.`
            : `Siapkan ${money(order.total)} dan bayar ${order.fulfillmentMethod === 'ambil' ? 'saat mengambil pesanan di toko' : 'saat pesanan diterima'}.`}</p>}
          {order.paymentDeadlineAt && !['lunas','dikembalikan','refund_pending'].includes(order.paymentStatus) && <p>Tenggat pembayaran {date(order.paymentDeadlineAt)} WIB</p>}
          {qrisImage && payable && <>
            <p>{order.demo ? 'Gambar QRIS ini hanya untuk simulasi. Unggah gambar uji untuk mencoba verifikasi.'
              : `Bayar ${money(order.total)} ke QRIS toko, lalu unggah bukti agar penjual dapat memeriksanya.`}</p>
            <div className={styles.pay}><Image src={qrisImage} width={240} height={240} alt="QRIS toko" unoptimized/></div>
            <label className={styles.field}><span>Unggah bukti pembayaran</span><input type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={event => {
              const file = event.target.files?.[0];
              if (file) void perform('bukti',file);
              event.target.value = '';
            }}/></label>
          </>}
          {busy && <p role="status">Mengirim…</p>}
          {order.paymentStatus === 'bukti_dikirim' && <p>Bukti sudah dikirim. Penjual akan memverifikasi pembayaran.</p>}
          {proof && <Image className={styles.proof} src={proof} width={240} height={240} alt="Bukti pembayaran" unoptimized/>}
          {isExpired(order) && !closedStatuses.includes(order.fulfillmentStatus)
            && <button type="button" className={store.outline} disabled={busy} onClick={() => void perform('kedaluwarsa')}>Tutup pesanan kedaluwarsa</button>}
        </section>
        <section className={styles.shop}>
          <h2>Riwayat</h2>
          <ol className={styles.history}>{history.map(item => <li key={item.id}>
            <span>{historyLabels[item.action] ?? item.action}{item.reason && `: ${item.reason}`}</span><time>{date(item.createdAt)}</time>
          </li>)}</ol>
        </section>
      </div>
    </div>
  </>;
};

export const BackToOrders = () => <Link className={store.breadcrumb} href="/pesanan"><ChevronLeft size={18} aria-hidden/>Semua pesanan</Link>;

export default BuyerOrders;
