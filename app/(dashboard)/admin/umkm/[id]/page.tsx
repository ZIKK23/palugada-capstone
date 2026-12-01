'use client';

import { ArrowLeft, Check, Circle, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import Icon from '@/components/shared/Icon';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  deactivateShopItem, getShopDetail, unlockShopItem, type CatalogKind, type ShopDetail,
} from '@/lib/account/admin-shops';
import { deleteJasa, updateJasa } from '@/lib/firestore/jasa';
import { deleteProduk, updateProduk } from '@/lib/firestore/produk';
import { READINESS_LABELS } from '@/lib/marketplace/admin-metrics';
import { money } from '@/lib/marketplace/contracts';
import DeactivateModal from './DeactivateModal';
import styles from '../umkm.module.css';
import detail from './detail.module.css';

type Product = ShopDetail['products'][number];
type Service = ShopDetail['services'][number];
type Item = Product | Service;
interface Target { kind: CatalogKind; item: Item }

const KIND_LABEL: Record<CatalogKind, string> = { produk: 'produk', jasa: 'jasa' };

function servicePrice(s: Service) {
  switch (s.priceType) {
    case 'FIXED': return money(s.minimumPrice);
    case 'STARTING_FROM': return `Mulai ${money(s.minimumPrice)}`;
    case 'RANGE': return `${money(s.minimumPrice)} – ${money(s.maximumPrice)}`;
    default: return 'Hubungi penyedia';
  }
}

const formatDate = (at: number | null) =>
  at ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' }).format(at) : '';

export default function AdminUmkmDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ShopDetail | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<CatalogKind>('produk');
  const [busy, setBusy] = useState<string | null>(null);
  const [deactivate, setDeactivate] = useState<Target | null>(null);
  const [remove, setRemove] = useState<Target | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const load = useCallback(() => getShopDetail(id).then(
    (result) => { setData(result); setError(''); },
    (err: Error) => setError(err.message),
  ), [id]);

  useEffect(() => { load(); }, [load]);

  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  };

  // Satu pintu untuk semua aksi: jalankan, beri tahu, ambil ulang detail sekali.
  const run = async (key: string, action: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await action();
      showToast(done, true);
      await load();
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Aksi gagal.', false);
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (error && !data) {
    return (
      <div className={styles.page}>
        <Link href="/admin/umkm" className={detail.back}><Icon icon={ArrowLeft} /> Kembali ke daftar UMKM</Link>
        <p role="alert" className={detail.errorBox}>{error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className={styles.loadingWrap} role="status">
        <div className={styles.spinner} />
        <p>Memuat detail toko...</p>
      </div>
    );
  }

  const { shop, stats } = data;
  const owned = Boolean(shop.owner);
  const items: Item[] = tab === 'produk' ? data.products : data.services;

  const lockCell = (item: Item) => item.adminLock && (
    <span className={detail.lockReason}>
      Dikunci{item.adminLock.at ? ` ${formatDate(item.adminLock.at)}` : ''}: {item.adminLock.reason}
    </span>
  );

  const statusCell = (item: Item) => (
    <div className={detail.statusCell}>
      <span className={item.isActive ? styles.tagKategori : styles.tagRange}>
        {item.isActive ? <><Icon icon={Circle} size={8} fill /> Aktif</> : item.adminLock ? <><Icon icon={Lock} size={12} /> Dinonaktifkan superadmin</> : 'Nonaktif'}
      </span>
      {lockCell(item)}
    </div>
  );

  const actions = (kind: CatalogKind, item: Item) => {
    const key = `${kind}:${item.id}`;
    const disabled = busy !== null;
    if (owned) {
      if (item.adminLock) {
        return (
          <button type="button" className={styles.ownerBtn} disabled={disabled}
            onClick={() => run(key, () => unlockShopItem(shop.id, kind, item.id), 'Kunci dibuka. Item tetap nonaktif sampai seller mengaktifkannya.')}>
            {busy === key ? 'Memproses…' : 'Buka kunci'}
          </button>
        );
      }
      return (
        <button type="button" className={`${styles.ownerBtn} ${styles.btnDanger}`} disabled={disabled}
          title={item.isActive ? undefined : 'Kunci agar seller tidak bisa mengaktifkannya'}
          onClick={() => setDeactivate({ kind, item })}>
          {item.isActive ? 'Nonaktifkan' : 'Kunci'}
        </button>
      );
    }
    const update = kind === 'produk' ? updateProduk : updateJasa;
    return (
      <div className={styles.actionGroup}>
        <button type="button" className={styles.ownerBtn} disabled={disabled}
          onClick={() => run(key, () => update(item.id, { is_active: !item.isActive }), item.isActive ? 'Item dinonaktifkan.' : 'Item diaktifkan.')}>
          {busy === key ? 'Memproses…' : item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
        </button>
        <Link className={styles.kebab} href={`/admin/${kind}/${item.id}/edit`} title="Edit" aria-label={`Edit ${item.name}`}><Icon icon={Pencil} /></Link>
        <button type="button" className={`${styles.kebab} ${styles.kebabDanger}`} disabled={disabled}
          title="Hapus" aria-label={`Hapus ${item.name}`} onClick={() => setRemove({ kind, item })}><Icon icon={Trash2} /></button>
      </div>
    );
  };

  const nameCell = (item: Item) => (
    <td className={styles.tdProduk}>
      <div className={styles.produkCell}>
        {item.thumbnail
          ? <img className={styles.thumbnail} src={item.thumbnail} alt="" />
          : <div className={styles.thumbPlaceholder}>{item.name[0]?.toUpperCase() ?? '?'}</div>}
        <div className={styles.produkName}>{item.name || '(tanpa nama)'}</div>
      </div>
    </td>
  );

  return (
    <div className={`${styles.page} ${detail.detail}`}>
      <Link href="/admin/umkm" className={detail.back}><Icon icon={ArrowLeft} /> Kembali ke daftar UMKM</Link>

      <div className={styles.adminHeader}>
        <div>
          <p className={styles.eyebrow}>Detail UMKM</p>
          <h1 className={styles.title}>{shop.name || '(tanpa nama)'}</h1>
        </div>
        <div className={styles.headerActions}>
          {!shop.isActive && <span className={styles.tagRange}>Toko nonaktif</span>}
          <Link className={styles.btnSecondary} href={`/admin/umkm/${shop.id}/edit`}><Icon icon={Pencil} /> Edit toko</Link>
        </div>
      </div>

      <section className={detail.summary} aria-label="Ringkasan toko">
        <div className={detail.card}>
          <span className={detail.cardLabel}>Pemilik</span>
          <span className={detail.cardValue}>{shop.owner ? shop.owner.email ?? 'Email tidak tersedia' : 'Belum ada pemilik'}</span>
          <span className={detail.cardHint}>Area: {shop.area || '—'}</span>
        </div>
        <div className={detail.card}>
          <span className={detail.cardLabel}>Pesanan 30 hari</span>
          <span className={detail.cardValue}>{stats.orders30.toLocaleString('id-ID')} pesanan</span>
          <span className={detail.cardHint}>GMV {money(stats.gmv30)} · {stats.cancelled30} batal/kedaluwarsa</span>
        </div>
        <div className={detail.card}>
          <span className={detail.cardLabel}>Pembayaran</span>
          <span className={detail.cardValue}>
            {[shop.payment.cash && 'Tunai', shop.payment.qris && 'QRIS'].filter(Boolean).join(', ') || 'Belum diatur'}
          </span>
          {shop.payment.qris && !shop.payment.qrisImage && <span className={detail.cardHint}>Gambar QRIS belum diunggah</span>}
        </div>
        <div className={detail.card}>
          <span className={detail.cardLabel}>Pemenuhan</span>
          <span className={detail.cardValue}>
            {[shop.fulfillment.pickup && 'Ambil di toko', shop.fulfillment.delivery && 'Diantar'].filter(Boolean).join(', ') || 'Belum diatur'}
          </span>
          {shop.fulfillment.delivery && <span className={detail.cardHint}>Ongkir {money(shop.fulfillment.deliveryFee)}</span>}
        </div>
        <div className={`${detail.card} ${detail.cardWide}`}>
          <span className={detail.cardLabel}>Kesiapan checkout</span>
          {shop.readiness.ready
            ? <span className={detail.cardValue}><span className={styles.tagKategori}><Icon icon={Circle} size={8} fill /> Siap</span></span>
            : (
              <>
                <span className={detail.cardValue}><span className={styles.tagRange}>Belum siap</span></span>
                <ul className={detail.gapList}>
                  {shop.readiness.missing.map((code) => <li key={code}>{READINESS_LABELS[code]}</li>)}
                </ul>
              </>
            )}
        </div>
      </section>

      <div className={detail.tabBar}>
        <div className={detail.tabs} role="tablist" aria-label="Katalog toko">
          {(['produk', 'jasa'] as const).map((kind) => (
            <button key={kind} type="button" role="tab" id={`tab-${kind}`} aria-selected={tab === kind}
              aria-controls="panel-katalog" className={`${detail.tab} ${tab === kind ? detail.tabActive : ''}`}
              onClick={() => setTab(kind)}>
              {kind === 'produk' ? 'Produk' : 'Jasa'} ({kind === 'produk' ? data.products.length : data.services.length})
            </button>
          ))}
        </div>
        {owned
          ? <span className={detail.note}>{tab === 'produk' ? 'Produk' : 'Jasa'} dikelola seller. Anda hanya bisa menonaktifkan dengan alasan.</span>
          : (
            <Link className={styles.btnPrimary} href={`/admin/${tab}/tambah?business=${encodeURIComponent(shop.id)}`}>
              <Icon icon={Plus} /> Tambah {KIND_LABEL[tab]}
            </Link>
          )}
      </div>

      <div className={styles.tableWrap} role="tabpanel" id="panel-katalog" aria-labelledby={`tab-${tab}`}>
        {items.length === 0 ? (
          <div className={styles.emptyState}>
            <p className={styles.emptyTitle}>Belum ada {KIND_LABEL[tab]}</p>
          </div>
        ) : (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tab === 'produk' ? 'Produk' : 'Jasa'}</th>
                  <th>Harga</th>
                  <th>Status</th>
                  <th>Total klik</th>
                  {tab === 'produk' && <th title="Dari pesanan selesai yang dibuat dalam 30 hari terakhir">Terjual 30 hari</th>}
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {tab === 'produk'
                  ? data.products.map((p) => (
                    <tr key={p.id} className={styles.tableRow}>
                      {nameCell(p)}
                      <td className={styles.mono}>{money(p.price)}</td>
                      <td>{statusCell(p)}</td>
                      <td className={styles.mono}>{p.clickCount.toLocaleString('id-ID')}</td>
                      <td className={styles.mono}>{p.sold30.toLocaleString('id-ID')}</td>
                      <td>{actions('produk', p)}</td>
                    </tr>
                  ))
                  : data.services.map((s) => (
                    <tr key={s.id} className={styles.tableRow}>
                      {nameCell(s)}
                      <td>{servicePrice(s)}</td>
                      <td>{statusCell(s)}</td>
                      <td className={styles.mono}>{s.clickCount.toLocaleString('id-ID')}</td>
                      <td>{actions('jasa', s)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'produk' && items.length > 0 && (
          <div className={styles.tableFoot}>
            <span className={styles.tableCount}>Terjual dihitung dari pesanan selesai yang dibuat dalam 30 hari terakhir.</span>
          </div>
        )}
      </div>

      {deactivate && (
        <DeactivateModal
          itemName={deactivate.item.name}
          locks={owned}
          busy={busy !== null}
          onCancel={() => setDeactivate(null)}
          onConfirm={(reason) => {
            const { kind, item } = deactivate;
            run(`${kind}:${item.id}`, () => deactivateShopItem(shop.id, kind, item.id, reason), owned ? 'Item dinonaktifkan dan dikunci.' : 'Item dinonaktifkan.')
              .then((ok) => { if (ok) setDeactivate(null); });
          }}
        />
      )}

      {remove && (
        <div className={styles.modalBackdrop} onClick={() => busy === null && setRemove(null)}>
          <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="remove-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="remove-title" className={styles.modalTitle}>Hapus &ldquo;{remove.item.name}&rdquo;?</h2>
            <p className={styles.modalDesc}>Data {KIND_LABEL[remove.kind]} dihapus permanen dan tidak bisa dikembalikan.</p>
            <div className={styles.modalActions}>
              <button type="button" className={styles.btnGhost} disabled={busy !== null} onClick={() => setRemove(null)}>Batal</button>
              <button type="button" className={`${styles.btnDangerSolid} ${detail.dangerSolid}`} disabled={busy !== null}
                onClick={() => {
                  const { kind, item } = remove;
                  // Rules menolak hapus produk yang punya catatan stok; jelaskan alasannya.
                  const del = kind === 'produk'
                    ? () => deleteProduk(item.id).catch((err: unknown) => {
                      if (err instanceof Error && /ditolak|permission/i.test(err.message)) {
                        throw new Error('Produk yang punya catatan stok tidak bisa dihapus. Nonaktifkan saja.');
                      }
                      throw err;
                    })
                    : () => deleteJasa(item.id);
                  run(`${kind}:${item.id}`, del, 'Item dihapus.').then((ok) => { if (ok) setRemove(null); });
                }}>
                {busy ? 'Menghapus…' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className={`${styles.toast} ${toast.ok ? styles.toastOk : styles.toastErr}`}>
          {toast.ok ? <Icon icon={Check} /> : <Icon icon={X} />} {toast.msg}
        </div>
      )}
    </div>
  );
}
