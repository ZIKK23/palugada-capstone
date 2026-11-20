'use client';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronLeft, Heart, MessageCircle, Package, Store, Wrench } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import AddToCart from '@/components/shared/AddToCart';
import BusinessLocationMap from '@/components/shared/BusinessLocationMap';
import ReviewSection from '@/components/shared/ReviewSection';
import { useFavorites } from '@/context/FavoritesContext';
import { trackClickEvent } from '@/lib/firestore/analytics';
import { incrementProductClicks, incrementServiceClicks } from '@/lib/firestore/data-loader';
import { getServicePriceDisplay, type Business, type ProdukItem, type ServiceItem } from '@/lib/firestore/types';
import { money } from '@/lib/marketplace/contracts';
import styles from './storefront.module.css';

type DetailProps = { business: Business|null } & ({ product: ProdukItem; service?: never } | { service: ServiceItem; product?: never });

function externalUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const result = new URL(value);
    return ['https:','http:'].includes(result.protocol) ? result.href : null;
  } catch { return null; }
}

export default function BuyerDetail({ product,service,business }: DetailProps) {
  const [quantity,setQuantity] = useState(1);
  const favorites = useFavorites();
  const tracked = useRef('');
  const type = product ? 'product' : 'service';
  const item = product ?? service!;
  const id = product ? product.product_id : service!.service_id;
  const name = product ? product.product_name : service!.service_name;
  const description = product ? product.product_description : service!.service_description;
  const price = product
    ? product.product_price_available === false ? 'Tanyakan harga' : money(product.product_price)
    : getServicePriceDisplay(service!);
  const canOrder = product && product.product_price_available !== false && (product.stock_available ?? 0)>0;
  const businessName = business?.business_name ?? 'UMKM Banjarsari';
  const phone = (item.whatsapp_number || business?.business_phone || '').replace(/\D/g,'').replace(/^08/,'628');
  const whatsapp = /^62[0-9]{8,13}$/.test(phone) ? `https://wa.me/${phone}?text=${encodeURIComponent(`Halo, saya ingin menanyakan ${name} dari ${businessName} di PALUGADA.`)}` : null;
  const marketplace = externalUrl(item.marketplace || business?.marketplace);
  const saved = product ? favorites.isProductFavorited(id) : favorites.isServiceFavorited(id);
  const increment = product ? incrementProductClicks : incrementServiceClicks;
  const analytics = {itemName:name,businessName,businessId:item.business_id,...(product ? {productId:id} : {serviceId:id})};
  useEffect(()=>{
    if (tracked.current===id) return;
    tracked.current=id;
    void trackClickEvent('view_item',{itemName:name,businessName,businessId:item.business_id,...(type==='product' ? {productId:id} : {serviceId:id})});
    void increment(id);
  },[id,name,businessName,item.business_id,type,increment]);

  return <main className={styles.page}>
    <Link className={styles.breadcrumb} href={`/katalog?type=${type}`}><ChevronLeft size={18} aria-hidden/>Kembali ke katalog</Link>
    <div className={styles.detailGrid}>
      <div className={styles.detailArt}>
        {item.thumbnail_url ? <Image src={item.thumbnail_url} alt={name} fill sizes="(max-width: 650px) 100vw, 50vw" unoptimized/>
          : product ? <Package size={64} aria-hidden/> : <Wrench size={64} aria-hidden/>}
      </div>
      <section className={styles.detailPanel}>
        <h1>{name}</h1>
        <strong className={styles.detailPrice}>{price}</strong>
        {description && <p className={styles.detailDescription}>{description}</p>}
        {business && <Link className={styles.businessLink} href={`/bisnis/${encodeURIComponent(business.business_id)}`}>
          <Store size={22} aria-hidden/><span>{businessName}</span>
        </Link>}
        {canOrder && <>
          <label className={styles.quantity}>Jumlah<input type="number" min={1} max={Math.min(product.stock_available ?? 0,99)} value={quantity} onChange={event=>setQuantity(Number(event.target.value))}/></label>
          <AddToCart product={product} quantity={quantity}/>
        </>}
        {product && product.stock_available === undefined && <p>Ketersediaan belum tercatat. Hubungi penjual untuk mengecek stok.</p>}
        {product && product.stock_available === 0 && <p>Stok untuk checkout habis.</p>}
        <div className={styles.detailActions}>
          {whatsapp && <a href={whatsapp} className={styles.outline} target="_blank" rel="noopener noreferrer" onClick={()=>{
            void trackClickEvent('click_wa',{...analytics,waNumber:phone});
            void increment(id);
          }}><MessageCircle size={18} aria-hidden/>Hubungi penjual</a>}
          {marketplace && <a href={marketplace} className={styles.outline} target="_blank" rel="noopener noreferrer" onClick={()=>{
            void trackClickEvent('click_marketplace',{...analytics,marketplaceUrl:marketplace});
            void increment(id);
          }}>Buka marketplace</a>}
          <button type="button" className={styles.outline} aria-pressed={saved} onClick={()=>void (product
            ? favorites.toggleProductFav(id,product.like_count)
            : favorites.toggleServiceFav(id,service?.like_count))}>
            <Heart size={18} fill={saved ? 'currentColor' : 'none'} aria-hidden/>{saved ? 'Hapus favorit' : 'Simpan favorit'}
          </button>
        </div>
      </section>
    </div>
    <section className={styles.detailSection}>
      <BusinessLocationMap latitude={business?.latitude ?? null} longitude={business?.longitude ?? null}
        businessName={businessName} address={business?.business_address || business?.area_name}/>
      <ReviewSection itemId={id} itemType={type}/>
    </section>
  </main>;
}
