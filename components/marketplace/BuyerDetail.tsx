'use client';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronLeft, ExternalLink, Heart, MapPin, MessageCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import AddToCart from '@/components/shared/AddToCart';
import BusinessLocationMap from '@/components/shared/BusinessLocationMap';
import ReviewSection from '@/components/shared/ReviewSection';
import { useFavorites } from '@/context/FavoritesContext';
import { trackClickEvent } from '@/lib/firestore/analytics';
import { incrementProductClicks, incrementServiceClicks } from '@/lib/firestore/data-loader';
import { getServicePriceDisplay, type Business, type ProdukItem, type ServiceItem } from '@/lib/firestore/types';
import { money } from '@/lib/marketplace/contracts';
import { whatsappLink } from '@/lib/marketplace/storefront';
import { BuyerCard, type BuyerItem } from './BuyerCatalog';
import CategoryIcon from './CategoryIcon';
import ProductPreview from './ProductPreview';
import ShopLogo from './ShopLogo';
import Stepper from './Stepper';
import styles from './storefront.module.css';

type DetailProps = { business: Business|null; related: BuyerItem[] } & ({ product: ProdukItem; service?: never } | { service: ServiceItem; product?: never });

function externalUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const result = new URL(value);
    return ['https:','http:'].includes(result.protocol) ? result.href : null;
  } catch { return null; }
}

export default function BuyerDetail({ product,service,business,related }: DetailProps) {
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
  const stock = Math.min(product?.stock_available ?? 0,99);
  const businessName = business?.business_name ?? 'UMKM Banjarsari';
  const whatsapp = whatsappLink(item.whatsapp_number || business?.business_phone,`Halo, saya ingin menanyakan ${name} dari ${businessName} di PALUGADA.`);
  const marketplace = externalUrl(item.marketplace || business?.marketplace);
  const saved = product ? favorites.isProductFavorited(id) : favorites.isServiceFavorited(id);
  const increment = product ? incrementProductClicks : incrementServiceClicks;
  const analytics = {itemName:name,businessName,businessId:item.business_id,...(product ? {productId:id} : {serviceId:id})};
  const address = business?.business_address || business?.area_name;
  // Sama dengan aturan checkout di lib/server/marketplace.ts.
  const delivery = business?.fulfillment_delivery && typeof business.delivery_fee === 'number' && business.delivery_fee >= 0;
  const fulfillment = [
    business?.fulfillment_pickup && 'Ambil di toko',
    delivery && `Diantar (ongkir ${business!.delivery_fee ? money(business!.delivery_fee) : 'gratis'})`,
  ].filter(Boolean).join(' · ');
  const payment = [business?.payment_cash && 'Tunai', business?.payment_qris && 'QRIS'].filter(Boolean).join(' · ');
  useEffect(()=>{
    if (tracked.current===id) return;
    tracked.current=id;
    void trackClickEvent('view_item',{itemName:name,businessName,businessId:item.business_id,...(type==='product' ? {productId:id} : {serviceId:id})});
    void increment(id);
  },[id,name,businessName,item.business_id,type,increment]);

  return <main className={`${styles.page} ${styles.hasBuyBar}`}>
    <Link className={styles.breadcrumb} href={`/katalog?type=${type}`}><ChevronLeft size={18} aria-hidden/>Kembali ke katalog</Link>
    <div className={styles.detailGrid}>
      <div className={styles.detailArt}>
        {product ? <ProductPreview src={item.thumbnail_url} name={name} alt={name} fill
          sizes="(max-width: 760px) 100vw, 480px" labelClassName={styles.illustrationLabel}/>
          : item.thumbnail_url ? <Image src={item.thumbnail_url} alt={name} fill sizes="(max-width: 760px) 100vw, 480px" unoptimized/>
          : <CategoryIcon category={name} kind={type} size={96}/>}
      </div>
      <section className={styles.detailPanel} aria-label="Informasi pembelian">
        <h1>{name}</h1>
        <div className={styles.detailTags}>
          <span>{product ? 'Produk' : 'Jasa'}</span>
          {product && product.stock_available !== undefined && <span>{product.stock_available > 0 ? `Stok ${product.stock_available}` : 'Stok habis'}</span>}
          {business?.area_name && <span>{business.area_name}</span>}
        </div>
        <strong className={styles.detailPrice}>{price}</strong>
        {canOrder && <div className={styles.quantity}><span>Jumlah</span>
          <Stepper value={quantity} max={stock} label={name} onChange={setQuantity}/></div>}
        {product && product.stock_available === undefined && <p className={styles.notice}>Ketersediaan belum tercatat. Hubungi penjual untuk mengecek stok.</p>}
        {product && product.stock_available === 0 && <p className={styles.notice}>Stok untuk checkout habis.</p>}
        {canOrder && (fulfillment || payment) && <p className={styles.notice}>
          {fulfillment && <>Pengiriman: {fulfillment}</>}{fulfillment && payment && <br/>}{payment && <>Pembayaran: {payment}</>}
        </p>}
        <div className={`${styles.detailActions} ${styles.buyBar}`}>
          {whatsapp && <a href={whatsapp} className={canOrder ? styles.outline : `${styles.primary} ${styles.grow}`} target="_blank" rel="noopener noreferrer" onClick={()=>{
            void trackClickEvent('click_wa',{...analytics,waNumber:new URL(whatsapp).pathname.slice(1)});
            void increment(id);
          }}><MessageCircle size={20} aria-hidden/><span>Hubungi penjual</span></a>}
          <button type="button" className={styles.outline} aria-pressed={saved} onClick={()=>void (product
            ? favorites.toggleProductFav(id,product.like_count)
            : favorites.toggleServiceFav(id,service?.like_count))}>
            <Heart size={20} fill={saved ? 'currentColor' : 'none'} aria-hidden/><span>{saved ? 'Hapus favorit' : 'Simpan favorit'}</span>
          </button>
          {canOrder && <AddToCart product={product} quantity={quantity} className={`${styles.primary} ${styles.grow}`}/>}
        </div>
        {marketplace && <a href={marketplace} className={styles.breadcrumb} style={{margin:0}} target="_blank" rel="noopener noreferrer" onClick={()=>{
          void trackClickEvent('click_marketplace',{...analytics,marketplaceUrl:marketplace});
          void increment(id);
        }}><ExternalLink size={16} aria-hidden/>Buka marketplace toko ini</a>}
      </section>
    </div>
    {business && <section className={styles.shopCard} aria-label="Toko">
      <ShopLogo name={businessName} image={business.business_logo_url} size={64}/>
      <div><strong>{businessName}</strong><p><MapPin size={16} aria-hidden/>{business.area_name || 'Banjarsari'}</p></div>
      <Link className={styles.outline} href={`/bisnis/${encodeURIComponent(business.business_id)}`}>Kunjungi toko</Link>
    </section>}
    <div className={styles.detailSection}>
      <div>
        <section className={styles.block}><h2>{product ? 'Deskripsi produk' : 'Deskripsi jasa'}</h2>
          <p className={styles.detailDescription}>{description || 'Penjual belum menulis deskripsi.'}</p></section>
        <ReviewSection itemId={id} itemType={type}/>
      </div>
      {business && (business.latitude && business.longitude
        ? <BusinessLocationMap latitude={business.latitude} longitude={business.longitude} businessName={businessName} address={address}/>
        : address && <section className={styles.block}><h2>Lokasi toko</h2><p>{address}</p></section>)}
    </div>
    {related.length > 0 && <section>
      <header className={styles.sectionTitle}><h2>{product ? 'Produk lain untukmu' : 'Jasa lain untukmu'}</h2></header>
      <div className={`${styles.productGrid} ${styles.rail}`}>{related.map(other => <BuyerCard key={other.id} item={other}/>)}</div>
    </section>}
  </main>;
}
