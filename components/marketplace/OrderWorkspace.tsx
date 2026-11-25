'use client';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { money, type Order } from '@/lib/marketplace/contracts';
import { jakartaDate } from '@/lib/marketplace/dates';

export interface OrderDetail {
  order: Order;
  qrisImage: string | null;
  proof: string | null;
  history: { id: string; action: string; reason: string | null; createdAt: number }[];
}

export const paymentLabels = {
  menunggu: 'Belum lunas', bukti_dikirim: 'Bukti dikirim', ditolak: 'Bukti ditolak', lunas: 'Lunas',
  refund_pending: 'Menunggu pengembalian dana', dikembalikan: 'Dana dikembalikan',
};
export const fulfillmentLabels = {
  menunggu: 'Menunggu seller', diproses: 'Diproses', siap: 'Siap', dalam_pengantaran: 'Dalam pengantaran',
  selesai: 'Selesai', dibatalkan: 'Dibatalkan', kedaluwarsa: 'Kedaluwarsa',
};
const actionLabels: Record<string,string> = {
  terima_qris:'Validasi QRIS',
  tolak_qris:'Tolak bukti', catat_tunai:'Catat pembayaran tunai', proses:'Mulai proses', siap:'Tandai siap',
  antar:'Mulai antar', selesai:'Selesaikan', batal:'Batalkan', refund:'Catat pengembalian dana', kedaluwarsa:'Tutup pesanan kedaluwarsa',
};
export const historyLabels: Record<string,string> = {
  dibuat:'Pesanan dibuat', bukti:'Bukti pembayaran dikirim', terima_qris:'Pembayaran QRIS divalidasi',
  tolak_qris:'Bukti ditolak', catat_tunai:'Pembayaran tunai dicatat', proses:'Mulai diproses', siap:'Pesanan siap',
  antar:'Mulai diantar', selesai:'Pesanan selesai', batal:'Pesanan dibatalkan', refund:'Dana dikembalikan', kedaluwarsa:'Pesanan kedaluwarsa',
};
const confirmations: Record<string,string> = {
  terima_qris:'Pastikan dana QRIS sudah masuk. Validasi pembayaran ini?',
  catat_tunai:'Catat pembayaran tunai sebagai lunas?',
  selesai:'Selesaikan pesanan ini? Status tidak bisa diubah lagi.',
  batal:'Batalkan pesanan ini? Pembatalan tidak bisa diurungkan.',
  refund:'Catat bahwa dana sudah dikembalikan ke pembeli?',
};
export const date = (value: number) => new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(value);
export const closedStatuses = ['selesai','dibatalkan','kedaluwarsa'];

function actionsFor(order: Order, seller: boolean) {
  const actions: string[] = [];
  const fulfillment = order.fulfillmentStatus;
  const payment = order.paymentStatus;
  const expired = order.paymentDeadlineAt !== null && Date.now() >= order.paymentDeadlineAt
    && ['menunggu','ditolak'].includes(payment) && fulfillment === 'menunggu';
  if (expired) actions.push('kedaluwarsa');
  if (!seller) return actions;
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

export default function OrderWorkspace({ seller, selectedId, initialStatus, panel, row, actions }: {
  seller?: boolean; selectedId?: string; initialStatus?: string; panel: string; row: string; actions: string;
}) {
  const { user } = useAuth();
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
  const [revision,setRevision] = useState(0);
  const resource = seller ? 'seller-orders' : 'orders';
  const detailUrl = `${resource}?id=${encodeURIComponent(selected)}`;
  // Status terbuka diambil lengkap dari server; selain itu 50 pesanan terbaru.
  const complete = Boolean(filter) && !closedStatuses.includes(filter);
  const listUrl = complete ? `${resource}?status=${filter}` : resource;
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
  const filtered = orders.filter(order => {
    const date = jakartaDate(order.createdAt);
    const term = search.trim().toLowerCase();
    return (!filter || (filter==='aktif' ? !closedStatuses.includes(order.fulfillmentStatus) : order.fulfillmentStatus===filter)) && (!start || date>=start) && (!end || date<=end)
      && (!term || [order.id,order.buyerName,order.address?.recipient,...order.items.map(item=>item.name)].some(text=>text?.toLowerCase().includes(term)));
  });
  async function perform(action: string, file?: File) {
    const question = confirmations[action];
    if (question && !window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      let proof: string | undefined;
      if (file) {
        if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Gunakan gambar PNG, JPEG, atau WebP maksimal 5 MB.');
        proof = await compressToWebPBase64(file,1000,.65);
      }
      await marketplaceRequest(detailUrl,'PATCH',{ action, reason, proof });
      setReason('');
      setRevision(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Status gagal diperbarui.');
    } finally { setBusy(false); }
  }

  return <>
    {error && <p role="alert">{error}</p>}
    {!loaded && !error && <p role="status">Memuat pesanan…</p>}
    {loaded && <section className={panel}>
      {seller && <>
        <label>Status pemenuhan<select value={filter} onChange={event => { setError(''); setFilter(event.target.value); }}>
          <option value="">Semua status</option><option value="aktif">Semua yang aktif</option>{Object.entries(fulfillmentLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
        <label>{complete ? 'Cari di semua pesanan dengan status ini' : 'Cari di 50 pesanan terbaru'}<input value={search} placeholder="Nomor, pembeli, atau produk" onChange={event=>setSearch(event.target.value)}/></label>
        <div className={actions}>
          <label>Mulai (WIB)<input type="date" value={start} onChange={event=>setStart(event.target.value)}/></label>
          <label>Sampai (WIB)<input type="date" value={end} onChange={event=>setEnd(event.target.value)}/></label>
        </div>
      </>}
      {filtered.map(order => <div className={row} key={order.id}>
        <div><strong>{seller ? order.buyerName : order.businessName} · #{order.id.slice(0,8)}</strong><p>{date(order.createdAt)}</p><p>{fulfillmentLabels[order.fulfillmentStatus]} · {paymentLabels[order.paymentStatus]}</p></div>
        <strong>{money(order.total)}</strong><button type="button" onClick={() => { setError(''); setSelected(order.id); setReason(''); }}>Detail</button>
      </div>)}
      {!filtered.length && (loadedUrl === listUrl ? <p>Tidak ada pesanan.</p> : !error && <p role="status">Memuat pesanan…</p>)}
    </section>}
    {shown && <section className={panel}>
      <h2>Pesanan #{shown.order.id.slice(0,8)}</h2>
      {seller && <p>Pembeli {shown.order.buyerName}</p>}
      {shown.order.demo && <p>Pesanan demo. Gunakan gambar uji untuk bukti QRIS.</p>}
      <p>{fulfillmentLabels[shown.order.fulfillmentStatus]} · {paymentLabels[shown.order.paymentStatus]}</p>
      {shown.order.items.map(item => <div className={row} key={item.productId}><span>{item.name} × {item.quantity}</span><span>{money(item.price * item.quantity)}</span></div>)}
      {shown.order.fulfillmentMethod === 'antar' && shown.order.address
        ? <p>Antar ke {shown.order.address.recipient} · {shown.order.address.phone} · {shown.order.address.address}</p>
        : <p>Ambil di {shown.order.pickupAddress}</p>}
      {Boolean(shown.order.discount) && <p>Promo {shown.order.promotion?.name} · Potongan {money(shown.order.discount ?? 0)}</p>}
      <p>Ongkir {money(shown.order.deliveryFee)} · Total {money(shown.order.total)}</p>
      {!seller && <h3>Pembayaran {shown.order.paymentMethod === 'qris' ? 'QRIS' : 'tunai'}</h3>}
      {!seller && shown.order.paymentMethod === 'tunai' && shown.order.paymentStatus === 'menunggu'
        && !['dibatalkan','kedaluwarsa'].includes(shown.order.fulfillmentStatus) &&
        <p>{shown.order.demo ? `Simulasi pembayaran tunai ${money(shown.order.total)}.`
          : `Siapkan ${money(shown.order.total)} dan bayar ${shown.order.fulfillmentMethod==='ambil'?'saat mengambil pesanan di toko':'saat pesanan diterima'}.`}</p>}
      {shown.order.paymentDeadlineAt && !['lunas','dikembalikan','refund_pending'].includes(shown.order.paymentStatus) &&
        <p>Tenggat pembayaran {date(shown.order.paymentDeadlineAt)} WIB</p>}
      {!seller && shown.qrisImage && ['menunggu','ditolak'].includes(shown.order.paymentStatus) && shown.order.fulfillmentStatus === 'menunggu'
        && !actionsFor(shown.order, false).includes('kedaluwarsa') && <>
          <p>{shown.order.demo ? 'Gambar QRIS ini hanya untuk simulasi. Unggah gambar uji untuk mencoba verifikasi.'
            : `Bayar ${money(shown.order.total)} ke QRIS toko, lalu unggah bukti agar penjual dapat memeriksanya.`}</p>
          <Image src={shown.qrisImage} width={240} height={240} alt="QRIS toko" unoptimized style={{maxWidth:'100%',objectFit:'contain'}}/>
          <label>Unggah bukti pembayaran<input type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={event => {
            const file = event.target.files?.[0];
            if (file) void perform('bukti',file);
            event.target.value = '';
          }}/></label>
        </>}
      {!seller && shown.order.paymentStatus==='bukti_dikirim' && <p>Bukti sudah dikirim. Penjual akan memverifikasi pembayaran.</p>}
      {shown.proof && <Image src={shown.proof} width={240} height={240} alt="Bukti pembayaran" unoptimized style={{maxWidth:'100%',objectFit:'contain'}}/>}
      {seller && actionsFor(shown.order,true).some(action => ['batal','refund','tolak_qris'].includes(action))
        && <label>Alasan untuk penolakan, pembatalan, atau refund<textarea value={reason} maxLength={500} onChange={event => setReason(event.target.value)}/></label>}
      <div className={actions}>{actionsFor(shown.order,Boolean(seller)).map(action => <button type="button" key={action}
        disabled={busy || (['batal','refund','tolak_qris'].includes(action) && reason.trim().length < 5)}
        onClick={() => void perform(action)}>{actionLabels[action]}</button>)}</div>
      <h3>Riwayat</h3>
      <ul>{shown.history.map(item => <li key={item.id}>{date(item.createdAt)} · {historyLabels[item.action] ?? item.action}{item.reason ? ` · ${item.reason}` : ''}</li>)}</ul>
    </section>}
  </>;
}
