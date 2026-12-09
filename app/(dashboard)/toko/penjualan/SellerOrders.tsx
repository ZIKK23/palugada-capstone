'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money, type Order } from '@/lib/marketplace/contracts';
import { jakartaDate } from '@/lib/marketplace/dates';
import { closedStatuses, date, fulfillmentLabels, historyLabels, paymentLabels, type OrderDetail } from '@/lib/marketplace/order-labels';
import styles from '../toko.module.css';

const actionLabels: Record<string,string> = {
  terima_qris:'Validasi QRIS',
  tolak_qris:'Tolak bukti', catat_tunai:'Catat pembayaran tunai', proses:'Mulai proses', siap:'Tandai siap',
  antar:'Mulai antar', selesai:'Selesaikan', batal:'Batalkan', refund:'Catat pengembalian dana', kedaluwarsa:'Tutup pesanan kedaluwarsa',
};
const confirmations: Record<string,string> = {
  terima_qris:'Pastikan dana QRIS sudah masuk. Validasi pembayaran ini?',
  catat_tunai:'Catat pembayaran tunai sebagai lunas?',
  selesai:'Selesaikan pesanan ini? Status tidak bisa diubah lagi.',
  batal:'Batalkan pesanan ini? Pembatalan tidak bisa diurungkan.',
  refund:'Catat bahwa dana sudah dikembalikan ke pembeli?',
};

function actionsFor(order: Order) {
  const actions: string[] = [];
  const fulfillment = order.fulfillmentStatus;
  const payment = order.paymentStatus;
  const expired = order.paymentDeadlineAt !== null && Date.now() >= order.paymentDeadlineAt
    && ['menunggu','ditolak'].includes(payment) && fulfillment === 'menunggu';
  if (expired) actions.push('kedaluwarsa');
  if (fulfillment === 'dibatalkan' && payment === 'refund_pending') return ['refund'];
  if (closedStatuses.includes(fulfillment)) return actions;
  if (payment === 'bukti_dikirim') actions.push('terima_qris','tolak_qris');
  if (fulfillment === 'menunggu' && (order.paymentMethod === 'tunai' || payment === 'lunas')) actions.push('proses');
  if (fulfillment === 'diproses') actions.push('siap');
  if (fulfillment === 'siap' && order.fulfillmentMethod === 'antar') actions.push('antar');
  if (['siap','dalam_pengantaran'].includes(fulfillment) && payment === 'menunggu' && order.paymentMethod === 'tunai') actions.push('catat_tunai');
  if (payment === 'lunas' && fulfillment === (order.fulfillmentMethod === 'antar' ? 'dalam_pengantaran' : 'siap')) actions.push('selesai');
  actions.push('batal');
  return actions;
}

const needsReason = ['batal','refund','tolak_qris'];
const tone = (status: string) => status === 'menunggu' || status === 'bukti_dikirim' || status === 'refund_pending' ? 'act'
  : status === 'dibatalkan' || status === 'kedaluwarsa' || status === 'dikembalikan' ? 'off' : status === 'ditolak' ? 'warn' : undefined;

const MAX_ORDERS_DISPLAY = 10;

interface SellerOrdersProps {
  selectedId?: string;
  initialStatus?: string;
  onUpdated?: () => void;
}

const SellerOrders = ({ selectedId, initialStatus, onUpdated }: SellerOrdersProps) => {
  const { user } = useAuth();
  const panel = useRef<HTMLElement>(null);
  const [orders,setOrders] = useState<Order[]>([]);
  const [selected,setSelected] = useState(selectedId ?? '');
  const [detail,setDetail] = useState<OrderDetail | null>(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [loadedUrl,setLoadedUrl] = useState('');
  const [filter,setFilter] = useState(initialStatus && (initialStatus === 'aktif' || initialStatus in fulfillmentLabels) ? initialStatus : '');
  const [search,setSearch] = useState('');
  const [start,setStart] = useState('');
  const [end,setEnd] = useState('');
  const [reason,setReason] = useState('');
  const [page,setPage] = useState(1);
  const [revision,setRevision] = useState(0);
  const detailUrl = `seller-orders?id=${encodeURIComponent(selected)}`;
  // Status terbuka diambil lengkap dari server; selain itu 50 pesanan terbaru.
  const complete = Boolean(filter) && !closedStatuses.includes(filter);
  const listUrl = complete ? `seller-orders?status=${filter}` : 'seller-orders';
  const loaded = Boolean(loadedUrl);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const fail = (error: Error) => { if (active) setError(error.message); };
    marketplaceRequest<{orders: Order[]}>(listUrl)
      .then(list => { if (active) { setOrders(list.orders); setLoadedUrl(listUrl); } }).catch(fail);
    if (selected) marketplaceRequest<OrderDetail>(detailUrl)
      .then(order => { if (active) setDetail(order); }).catch(fail);
    return () => { active = false; };
  },[user,listUrl,selected,detailUrl,revision]);

  const shown = detail?.order.id === selected ? detail : null;
  const shownId = shown?.order.id;
  useEffect(() => { if (shownId) panel.current?.scrollIntoView({ block: 'nearest' }); },[shownId]);
  const filtered = orders.filter(order => {
    const date = jakartaDate(order.createdAt);
    const term = search.trim().toLowerCase();
    return (!filter || (filter==='aktif' ? !closedStatuses.includes(order.fulfillmentStatus) : order.fulfillmentStatus===filter)) && (!start || date>=start) && (!end || date<=end)
      && (!term || [order.id,order.buyerName,order.address?.recipient,...order.items.map(item=>item.name)].some(text=>text?.toLowerCase().includes(term)));
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / MAX_ORDERS_DISPLAY));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * MAX_ORDERS_DISPLAY;
  const visibleOrders = filtered.slice(startIndex, startIndex + MAX_ORDERS_DISPLAY);
  async function perform(action: string) {
    const question = confirmations[action];
    if (question && !window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      await marketplaceRequest(detailUrl,'PATCH',{ action, reason });
      setReason('');
      setRevision(value => value + 1);
      onUpdated?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Status gagal diperbarui.');
    } finally { setBusy(false); }
  }
  const actions = shown ? actionsFor(shown.order) : [];

  return <>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {!loaded && !error && <p role="status">Memuat pesanan…</p>}
    <div className={shown ? styles.split : styles.stack}>
      {loaded && <section className={styles.tableWrap} aria-label="Daftar pesanan">
        <div className={styles.tableHead}><div className={styles.filters}>
          <label>Status pemenuhan<select value={filter} onChange={event => { setError(''); setFilter(event.target.value); setPage(1); }}>
            <option value="">Semua status</option><option value="aktif">Semua yang aktif</option>{Object.entries(fulfillmentLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>
          <label>{complete ? 'Cari di semua pesanan dengan status ini' : 'Cari di 50 pesanan terbaru'}<input value={search} placeholder="Nomor, pembeli, atau produk" onChange={event=>{ setSearch(event.target.value); setPage(1); }}/></label>
          <label>Mulai (WIB)<input type="date" value={start} onChange={event=>{ setStart(event.target.value); setPage(1); }}/></label>
          <label>Sampai (WIB)<input type="date" value={end} onChange={event=>{ setEnd(event.target.value); setPage(1); }}/></label>
        </div></div>
        {visibleOrders.length > 0 && <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Pesanan</th><th>Status</th><th>Total</th><th><span aria-hidden>Aksi</span></th></tr></thead>
          <tbody>{visibleOrders.map(order => <tr key={order.id} data-selected={order.id === selected}>
            <td><div><strong>{order.buyerName} · #{order.id.slice(0,8)}</strong><p>{date(order.createdAt)}</p></div></td>
            <td data-label="Status"><span className={styles.actions}><span className={styles.tag} data-tone={tone(order.fulfillmentStatus)}>{fulfillmentLabels[order.fulfillmentStatus]}</span><span className={styles.tag} data-tone={order.paymentStatus === 'menunggu' ? 'off' : tone(order.paymentStatus)}>{paymentLabels[order.paymentStatus]}</span></span></td>
            <td data-label="Total" className={styles.num}>{money(order.total)}</td>
            <td><button type="button" className={styles.ghostBtn} aria-label={`Detail pesanan #${order.id.slice(0,8)}`} onClick={() => { setError(''); setSelected(order.id); setReason(''); }}>Detail</button></td>
          </tr>)}</tbody>
        </table></div>}
        {filtered.length > MAX_ORDERS_DISPLAY && (
          <div className={styles.tableFoot}>
            <span>Menampilkan {startIndex + 1}–{Math.min(startIndex + MAX_ORDERS_DISPLAY, filtered.length)} dari {filtered.length} pesanan</span>
            <div className={styles.pager}>
              <button type="button" className={styles.pagerBtn} disabled={currentPage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                <ChevronLeft size={14} aria-hidden />
                Sebelumnya
              </button>
              <span className={styles.pagerInfo}>{currentPage} / {totalPages}</span>
              <button type="button" className={styles.pagerBtn} disabled={currentPage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
                Berikutnya
                <ChevronRight size={14} aria-hidden />
              </button>
            </div>
          </div>
        )}
        {!filtered.length && (loadedUrl === listUrl ? <p className={styles.empty}>Tidak ada pesanan.</p> : !error && <p role="status" className={styles.empty}>Memuat pesanan…</p>)}
      </section>}
      {shown && <section className={styles.panel} key={shown.order.id} ref={panel} aria-label={`Pesanan #${shown.order.id.slice(0,8)}`}>
        <div className={styles.cardHead}><h2>Pesanan #{shown.order.id.slice(0,8)}</h2><span className={styles.tag} data-tone={tone(shown.order.fulfillmentStatus)}>{fulfillmentLabels[shown.order.fulfillmentStatus]} · {paymentLabels[shown.order.paymentStatus]}</span></div>
        <p>Pembeli {shown.order.buyerName}</p>
        {shown.order.demo && <p>Pesanan demo. Gunakan gambar uji untuk bukti QRIS.</p>}
        <div className={styles.lines}>
          {shown.order.items.map(item => <div key={item.productId}><span>{item.name} × {item.quantity}</span><span>{money(item.price * item.quantity)}</span></div>)}
          {Boolean(shown.order.discount) && <div><span>Promo {shown.order.promotion?.name}</span><span>−{money(shown.order.discount ?? 0)}</span></div>}
          <div><span>Ongkir</span><span>{money(shown.order.deliveryFee)}</span></div>
          <div><span>Total</span><span>{money(shown.order.total)}</span></div>
        </div>
        {shown.order.fulfillmentMethod === 'antar' && shown.order.address
          ? <p>Antar ke {shown.order.address.recipient} · {shown.order.address.phone} · {shown.order.address.address}</p>
          : <p>Ambil di {shown.order.pickupAddress}</p>}
        {shown.order.paymentDeadlineAt && !['lunas','dikembalikan','refund_pending'].includes(shown.order.paymentStatus) &&
          <p>Tenggat pembayaran {date(shown.order.paymentDeadlineAt)} WIB</p>}
        {shown.proof && <Image src={shown.proof} width={240} height={240} alt="Bukti pembayaran" unoptimized style={{maxWidth:'100%',objectFit:'contain'}}/>}
        {actions.some(action => needsReason.includes(action))
          && <label>Alasan untuk penolakan, pembatalan, atau refund<textarea value={reason} maxLength={500} onChange={event => setReason(event.target.value)}/></label>}
        {actions.length > 0 && <div className={styles.actions}>{actions.map(action => <button type="button" key={action} className={needsReason.includes(action) ? styles.ghostBtn : styles.primaryBtn}
          disabled={busy || (needsReason.includes(action) && reason.trim().length < 5)}
          onClick={() => void perform(action)}>{actionLabels[action]}</button>)}</div>}
        <h3>Riwayat</h3>
        <ul className={styles.history}>{shown.history.map(item => <li key={item.id}>{date(item.createdAt)} · {historyLabels[item.action] ?? item.action}{item.reason ? ` · ${item.reason}` : ''}</li>)}</ul>
      </section>}
    </div>
  </>;
};

export default SellerOrders;
