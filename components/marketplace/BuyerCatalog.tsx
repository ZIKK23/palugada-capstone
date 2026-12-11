'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Heart, MapPin, Plus, SearchX, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useFavorites } from '@/context/FavoritesContext';
import { AREAS } from '@/lib/marketplace/areas';
import { marketplaceRequest } from '@/lib/marketplace/client';
import { notifyCart } from '@/lib/marketplace/storefront';
import CategoryIcon from './CategoryIcon';
import ProductPreview from './ProductPreview';
import Toast, { type ToastState } from './Toast';
import styles from './storefront.module.css';

export type BuyerPayment = 'qris' | 'cod';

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
  payments?: BuyerPayment[];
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
      {product ? <ProductPreview src={item.image} name={item.name} category={item.category} alt="" fill
        sizes="(max-width: 760px) 50vw, 200px" labelClassName={styles.illustrationLabel}/>
        : item.image ? <Image src={item.image} alt="" fill unoptimized sizes="(max-width: 760px) 50vw, 200px"/>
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

const sorts = [{ value:'', label:'Terbaru' }, { value:'populer', label:'Terfavorit' }, { value:'murah', label:'Harga terendah' }];

export interface CatalogCategory { id: string; name: string; kind: BuyerItem['kind'] }
const FOOD = /makanan|minuman|kuliner|santap|pangan|camilan/i;
const PAYMENTS: [BuyerPayment | '', string][] = [['','Semua pembayaran'],['qris','QRIS'],['cod','COD (bayar di tempat)']];

function Chips<T extends string>({name,legend,options,value,onChange}: {
  name: string; legend: string; options: [T | '', string][]; value: T | ''; onChange: (value: T | '') => void;
}) {
  return <fieldset><legend>{legend}</legend>
    <div className={styles.chips}>
      {options.map(([id,label]) => <label key={id || 'semua'} className={styles.option}>
        <input type="radio" name={name} checked={value === id} onChange={()=>onChange(id)}/><span>{label}</span>
      </label>)}
    </div>
  </fieldset>;
}

export default function BuyerCatalog({items,categories: allCategories,kind,initialQuery,initialCategory,food}: {
  items: BuyerItem[]; categories: CatalogCategory[]; kind?: BuyerItem['kind']; initialQuery: string; initialCategory: string; food?: boolean;
}) {
  const [query,setQuery] = useState(initialQuery);
  const [category,setCategory] = useState(initialCategory);
  const [area,setArea] = useState('');
  const [payment,setPayment] = useState<BuyerPayment | ''>('');
  const [sort,setSort] = useState('');
  const [count,setCount] = useState(24);
  const [open,setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); toggle.current?.focus(); }, []);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown',onKey);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown',onKey); };
  },[open,close]);
  const matchingKind = items.filter(item => (!kind || item.kind === kind)
    && (!food || (item.kind==='product' && FOOD.test(item.category))));
  const categories = allCategories.filter(option => (!kind || option.kind === kind) && (!food || (option.kind==='product' && FOOD.test(option.name))));
  const areas = AREAS.filter(name => matchingKind.some(item => item.area === name));
  const payable = matchingKind.some(item => item.payments?.length);
  const words = query.trim().toLocaleLowerCase('id').split(/\s+/).filter(Boolean);
  const selectedCategory = categories.find(({id,name}) => id === category || name.toLowerCase() === category.toLowerCase())?.id ?? '';
  const results = matchingKind.filter(item => (!category || item.categoryId===selectedCategory || item.category.toLowerCase()===category.toLowerCase())
    && (!area || item.area===area) && (!payment || Boolean(item.payments?.includes(payment)))
    && words.every(word => [item.name,item.description,item.businessName,item.category].join(' ').toLocaleLowerCase('id').includes(word)));
  results.sort((a,b) => {
    if (sort === 'murah') return (a.numericPrice ?? Infinity) - (b.numericPrice ?? Infinity);
    if (sort === 'populer') return b.likes - a.likes;
    return 0;
  });
  const categoryName = categories.find(({id}) => id === selectedCategory)?.name ?? category;
  const active = [
    query.trim() && { key:'q', label:`"${query.trim()}"`, clear:() => setQuery('') },
    category && { key:'kategori', label:categoryName, clear:() => setCategory('') },
    area && { key:'area', label:area, clear:() => setArea('') },
    payment && { key:'bayar', label:PAYMENTS.find(([id]) => id === payment)?.[1] ?? payment, clear:() => setPayment('') },
  ].filter((chip): chip is { key: string; label: string; clear: () => void } => Boolean(chip));
  const filters = active.length;
  const change = (apply: () => void) => { apply(); setCount(24); };
  const reset = () => change(() => { setQuery(''); setCategory(''); setArea(''); setPayment(''); });
  return <main className={styles.page}>
    <h1 className={styles.catalogTitle}>{food ? 'Makanan lokal' : kind === 'service' ? 'Jasa warga' : 'Katalog Banjarsari'}</h1>
    <div className={styles.toolbar}>
      <button ref={toggle} type="button" className={styles.filterToggle} aria-expanded={open} aria-controls="saringan" aria-haspopup="dialog" aria-label={filters ? `Saring, ${filters} aktif` : 'Saring'} onClick={()=>setOpen(true)}>
        <SlidersHorizontal size={18} aria-hidden/>Saring{filters > 0 && <b>{filters}</b>}
      </button>
      <div role="group" aria-label="Urutkan" className={styles.sorts}>
        {sorts.map(({value,label}) => <button key={value} type="button" aria-pressed={sort === value} onClick={()=>setSort(value)}>{label}</button>)}
      </div>
      <p role="status">{results.length} hasil</p>
    </div>
    {filters > 0 && <ul className={styles.activeFilters} aria-label="Saringan aktif">
      {active.map(chip => <li key={chip.key}><button type="button" onClick={()=>change(chip.clear)} aria-label={`Hapus saringan ${chip.label}`}>{chip.label}<X size={14} aria-hidden/></button></li>)}
      {filters > 1 && <li><button type="button" className={styles.clearAll} onClick={reset}>Hapus semua</button></li>}
    </ul>}
    {open && <div className={styles.sheetBackdrop} onClick={close} aria-hidden/>}
    <section className={styles.filters} data-open={open} id="saringan" aria-labelledby="saringan-judul" role="dialog" aria-modal="true" hidden={!open}>
      <header className={styles.sheetHead}>
        <h2 id="saringan-judul">Saring</h2>
        <button ref={closeButton} type="button" onClick={close} aria-label="Tutup saringan"><X size={22} aria-hidden/></button>
      </header>
      <div className={styles.sheetBody}>
        {categories.length > 0 && <Chips name="kategori" legend="Kategori" value={selectedCategory}
          options={[['','Semua kategori'],...categories.map(({id,name}): [string,string] => [id,name])]}
          onChange={id=>change(() => setCategory(id))}/>}
        {areas.length > 0 && <Chips name="area" legend="Area" value={area}
          options={[['','Semua area'],...areas.map((name): [string,string] => [name,name])]}
          onChange={name=>change(() => setArea(name))}/>}
        {payable && <Chips name="pembayaran" legend="Pembayaran" value={payment} options={PAYMENTS}
          onChange={method=>change(() => setPayment(method))}/>}
      </div>
      <footer className={styles.sheetFoot}>
        <button type="button" className={styles.outline} onClick={reset} disabled={!filters}>Reset</button>
        <button type="button" className={styles.primary} onClick={close}>Tampilkan {results.length} hasil</button>
      </footer>
    </section>
    <h2 className={styles.srOnly}>Hasil katalog</h2>
    {results.length ? <div className={styles.productGrid}>{results.slice(0,count).map(item=><BuyerCard key={`${item.kind}-${item.id}`} item={item}/>)}</div>
      : <div className={styles.empty}><SearchX size={40} aria-hidden/><p>Belum ada hasil yang cocok. Coba kata kunci atau kategori lain.</p>
        {filters > 0 && <button type="button" className={styles.outline} onClick={reset}>Hapus saringan</button>}</div>}
    {count < results.length && <button className={`${styles.outline} ${styles.more}`} type="button" onClick={()=>setCount(value=>value+24)}>Muat lebih banyak</button>}
  </main>;
}
