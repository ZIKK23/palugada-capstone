'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Heart, MapPin, Plus, SearchX, SlidersHorizontal } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useFavorites } from '@/context/FavoritesContext';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { notifyCart } from '@/lib/marketplace/storefront';
import CategoryIcon from './CategoryIcon';
import Toast, { type ToastState } from './Toast';
import styles from './storefront.module.css';

export interface BuyerItem {
  id: string;
  kind: 'product' | 'service';
  name: string;
  description: string;
  categoryId: string;
  category: string;
  priceLabel: string;
  numericPrice: number | null;
  businessId: string;
  businessName: string;
  area: string;
  image: string | null;
  likes: number;
  stock?: number;
}

export function BuyerCard({item}: {item: BuyerItem}) {
  const { user, role } = useAuth();
  const favorites = useFavorites();
  const [pending,setPending] = useState(false);
  const [toast,setToast] = useState<ToastState | null>(null);
  const closeToast = useCallback(() => setToast(null),[]);
  const product = item.kind === 'product';
  const href = `/${product ? 'produk' : 'layanan'}/${encodeURIComponent(item.id)}`;
  const saved = product ? favorites.isProductFavorited(item.id) : favorites.isServiceFavorited(item.id);
  const soldOut = product && item.stock === 0;
  async function add() {
    setPending(true);
    try {
      await marketplaceRequest('cart','POST',{productId:item.id,quantity:1});
      notifyCart();
      setToast({message:'Ditambahkan ke keranjang.',tone:'ok'});
    } catch (error) {
      setToast({message:error instanceof Error ? error.message : 'Gagal menambah produk.',tone:'error'});
    } finally { setPending(false); }
  }
  return <article className={styles.card}>
    <div className={styles.cardArt}>
      {item.image ? <Image src={item.image} alt="" fill unoptimized sizes="(max-width: 760px) 50vw, 200px"/>
        : <CategoryIcon category={item.category} kind={item.kind} size={48}/>}
      {!product && <span className={styles.tag}>Jasa</span>}
      {soldOut && <span className={styles.soldOut}>Stok habis</span>}
      <button type="button" className={styles.favorite} aria-label={`${saved ? 'Hapus favorit' : 'Simpan favorit'} ${item.name}`} aria-pressed={saved}
        onClick={() => void (product ? favorites.toggleProductFav(item.id,item.likes) : favorites.toggleServiceFav(item.id,item.likes))}>
        <Heart size={20} fill={saved ? 'currentColor' : 'none'} aria-hidden/>
      </button>
      {product && item.numericPrice !== null && (item.stock ?? 0)>0 && user && role !== 'superadmin'
        && <button disabled={pending} type="button" className={styles.quick} aria-label={`Tambah ${item.name} ke keranjang`} onClick={() => void add()}><Plus size={20} aria-hidden/></button>}
    </div>
    <div className={styles.cardBody}>
      <h3><Link href={href}>{item.name}</Link></h3>
      <strong className={styles.price}>{item.priceLabel}</strong>
      {item.businessId ? <Link className={styles.seller} href={`/bisnis/${encodeURIComponent(item.businessId)}`}>{item.businessName}</Link> : <span className={styles.seller}>{item.businessName}</span>}
      <p className={styles.area}><MapPin size={14} aria-hidden/><span>{item.area || 'Banjarsari'}</span></p>
    </div>
    {toast && <Toast {...toast} onClose={closeToast} action={toast.tone === 'ok' ? {href:'/keranjang',label:'Lihat keranjang'} : undefined}/>}
  </article>;
}

const kinds = [
  { href:'/katalog', label:'Semua' }, { href:'/katalog?type=product', label:'Produk' },
  { href:'/katalog?type=product&food=1', label:'Makanan' }, { href:'/katalog?type=service', label:'Jasa' },
];
const sorts = [{ value:'', label:'Terbaru' }, { value:'populer', label:'Terfavorit' }, { value:'murah', label:'Harga terendah' }];

export default function BuyerCatalog({items,kind,initialQuery,initialCategory,food}: {
  items: BuyerItem[]; kind?: BuyerItem['kind']; initialQuery: string; initialCategory: string; food?: boolean;
}) {
  const [query,setQuery] = useState(initialQuery);
  const [category,setCategory] = useState(initialCategory);
  const [area,setArea] = useState('');
  const [sort,setSort] = useState('');
  const [count,setCount] = useState(24);
  const [open,setOpen] = useState(false);
  const matchingKind = items.filter(item => (!kind || item.kind === kind)
    && (!food || (item.kind==='product' && /makanan|minuman|kuliner|santap|pangan|camilan/i.test(item.category))));
  const categories = [...new Map(matchingKind.filter(item=>item.categoryId && item.category).map(item=>[item.categoryId,item.category])).entries()];
  const areas = [...new Set(matchingKind.map(item=>item.area).filter(Boolean))].sort();
  const words = query.trim().toLocaleLowerCase('id').split(/\s+/).filter(Boolean);
  const results = matchingKind.filter(item => (!category || item.categoryId===category || item.category.toLowerCase()===category.toLowerCase())
    && (!area || item.area===area) && words.every(word => [item.name,item.description,item.businessName,item.category].join(' ').toLocaleLowerCase('id').includes(word)));
  results.sort((a,b) => {
    if (sort === 'murah') return (a.numericPrice ?? Infinity) - (b.numericPrice ?? Infinity);
    if (sort === 'populer') return b.likes - a.likes;
    return 0;
  });
  const activeKind = food ? 'Makanan' : kind === 'service' ? 'Jasa' : kind === 'product' ? 'Produk' : 'Semua';
  const selectedCategory = categories.find(([id,name]) => id === category || name.toLowerCase() === category.toLowerCase())?.[0] ?? '';
  const filters = [query.trim(),category,area].filter(Boolean).length;
  const change = (apply: () => void) => { apply(); setCount(24); };
  const reset = () => change(() => { setQuery(''); setCategory(''); setArea(''); });
  return <main className={styles.page}>
    <h1 className={styles.catalogTitle}>{food ? 'Makanan lokal' : kind === 'service' ? 'Jasa warga' : 'Katalog Banjarsari'}</h1>
    <nav className={styles.kinds} aria-label="Jenis katalog">
      {kinds.map(({href,label}) => <Link key={href} href={href} aria-current={label === activeKind ? 'page' : undefined}>{label}</Link>)}
    </nav>
    <div className={styles.catalog}>
      <aside className={styles.filters} data-open={open} id="saringan" aria-label="Saringan katalog">
        <label>Cari nama<input type="search" value={query} onChange={event=>change(() => setQuery(event.target.value))} placeholder="Produk, jasa, atau toko"/></label>
        {categories.length > 0 && <fieldset><legend>Kategori</legend>
          {[['','Semua kategori'],...categories].map(([id,name]) => <label key={id} className={styles.option}>
            <input type="radio" name="kategori" checked={category ? selectedCategory === id && id !== '' : id === ''} onChange={()=>change(() => setCategory(id))}/><span>{name}</span>
          </label>)}
        </fieldset>}
        {areas.length > 0 && <label>Area<select value={area} onChange={event=>change(() => setArea(event.target.value))}><option value="">Semua area</option>{areas.map(name=><option key={name}>{name}</option>)}</select></label>}
        {filters > 0 && <button type="button" className={styles.outline} onClick={reset}>Hapus saringan</button>}
      </aside>
      <div className={styles.results}>
        <div className={styles.sortBar}>
          <div role="group" aria-label="Urutkan">
            {sorts.map(({value,label}) => <button key={value} type="button" aria-pressed={sort === value} onClick={()=>setSort(value)}>{label}</button>)}
          </div>
          <p role="status">{results.length} hasil</p>
          <button type="button" className={styles.filterToggle} aria-expanded={open} aria-controls="saringan" onClick={()=>setOpen(value=>!value)}>
            <SlidersHorizontal size={18} aria-hidden/>Saring{filters > 0 && ` (${filters})`}
          </button>
        </div>
        {results.length ? <div className={styles.productGrid}>{results.slice(0,count).map(item=><BuyerCard key={`${item.kind}-${item.id}`} item={item}/>)}</div>
          : <div className={styles.empty}><SearchX size={40} aria-hidden/><p>Belum ada hasil yang cocok. Coba kata kunci atau kategori lain.</p>
            {filters > 0 && <button type="button" className={styles.outline} onClick={reset}>Hapus saringan</button>}</div>}
        {count < results.length && <button className={`${styles.outline} ${styles.more}`} type="button" onClick={()=>setCount(value=>value+24)}>Muat lebih banyak</button>}
      </div>
    </div>
  </main>;
}
