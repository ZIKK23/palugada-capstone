'use client';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Heart, MapPin, Package, Plus, Wrench } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useFavorites } from '@/context/FavoritesContext';
import { marketplaceRequest } from '@/lib/marketplace/client';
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
  const [message,setMessage] = useState('');
  const product = item.kind === 'product';
  const href = `/${product ? 'produk' : 'layanan'}/${encodeURIComponent(item.id)}`;
  const saved = product ? favorites.isProductFavorited(item.id) : favorites.isServiceFavorited(item.id);
  async function add() {
    setPending(true);
    setMessage('');
    try {
      await marketplaceRequest('cart','POST',{productId:item.id,quantity:1});
      setMessage('Ditambahkan ke keranjang.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Gagal menambah produk.'); }
    finally { setPending(false); }
  }
  return <article className={styles.card}>
    <div className={styles.cardArt}>
      <Link href={href} aria-label={`Lihat ${item.name}`}>
        {item.image ? <Image src={item.image} alt={item.name} fill unoptimized sizes="(max-width: 760px) 50vw, 25vw"/>
          : product ? <Package size={48} aria-hidden/> : <Wrench size={45} aria-hidden/>}
      </Link>
      <span>{item.category || (product ? 'Produk lokal' : 'Jasa warga')}</span>
      <button type="button" className={styles.favorite} aria-label={`${saved ? 'Hapus favorit' : 'Simpan favorit'} ${item.name}`} aria-pressed={saved}
        onClick={() => void (product ? favorites.toggleProductFav(item.id,item.likes) : favorites.toggleServiceFav(item.id,item.likes))}>
        <Heart size={19} fill={saved ? 'currentColor' : 'none'}/>
      </button>
    </div>
    <div className={styles.cardBody}>
      {item.businessId ? <Link className={styles.seller} href={`/bisnis/${encodeURIComponent(item.businessId)}`}>{item.businessName}</Link> : <span className={styles.seller}>{item.businessName}</span>}
      <h3><Link href={href}>{item.name}</Link></h3>
      <p className={styles.area}><MapPin size={13} aria-hidden/>{item.area || 'Banjarsari'}</p>
      <div className={styles.cardBottom}><strong>{item.priceLabel}</strong>
        {product && item.numericPrice !== null && (item.stock ?? 0)>0 && user && role !== 'superadmin'
          ? <button disabled={pending} type="button" className={styles.quick} aria-label={`Tambah ${item.name} ke keranjang`} onClick={() => void add()}><Plus size={19}/></button>
          : <Link className={styles.quick} href={href} aria-label={`Detail ${item.name}`}><ArrowUpRight size={19}/></Link>}
      </div>
      {message && <p role="status" className={styles.feedback}>{message}</p>}
    </div>
  </article>;
}

export default function BuyerCatalog({items,kind,initialQuery,initialCategory,food}: {
  items: BuyerItem[]; kind?: BuyerItem['kind']; initialQuery: string; initialCategory: string; food?: boolean;
}) {
  const [query,setQuery] = useState(initialQuery);
  const [category,setCategory] = useState(initialCategory);
  const [area,setArea] = useState('');
  const [sort,setSort] = useState('');
  const [count,setCount] = useState(24);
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
  return <main className={styles.page}>
    <h1>{food ? 'Makanan lokal' : kind === 'service' ? 'Jasa warga' : 'Katalog Banjarsari'}</h1>
    <div className={styles.filterBar}>
      <label>Cari<input value={query} onChange={event=>{setQuery(event.target.value);setCount(24);}} placeholder="Nama produk atau jasa"/></label>
      <label>Kategori<select value={category} onChange={event=>{setCategory(event.target.value);setCount(24);}}><option value="">Semua kategori</option>{categories.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label>Wilayah<select value={area} onChange={event=>{setArea(event.target.value);setCount(24);}}><option value="">Semua wilayah</option>{areas.map(name=><option key={name}>{name}</option>)}</select></label>
      <label>Urutan<select value={sort} onChange={event=>setSort(event.target.value)}><option value="">Terbaru</option><option value="populer">Terfavorit</option><option value="murah">Harga terendah</option></select></label>
    </div>
    <p role="status">{results.length} hasil</p>
    {results.length ? <div className={styles.productGrid}>{results.slice(0,count).map(item=><BuyerCard key={`${item.kind}-${item.id}`} item={item}/>)}</div>
      : <p className={styles.empty}>Belum ada hasil yang cocok. Coba kata kunci atau kategori lain.</p>}
    {count < results.length && <button className={styles.outline} type="button" onClick={()=>setCount(value=>value+24)}>Muat lebih banyak</button>}
  </main>;
}
