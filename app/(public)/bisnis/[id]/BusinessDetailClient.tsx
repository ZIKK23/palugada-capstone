'use client';

import Link from 'next/link';
import { ChevronLeft, MapPin, MessageCircle, Navigation, PackageOpen } from 'lucide-react';
import { useState } from 'react';
import { BuyerCard, type BuyerItem } from '@/components/marketplace/BuyerCatalog';
import ShopLogo from '@/components/marketplace/ShopLogo';
import styles from '@/components/marketplace/storefront.module.css';
import BusinessLocationMap from '@/components/shared/BusinessLocationMap';
import type { Business } from '@/lib/firestore/types';
import { whatsappLink } from '@/lib/marketplace/storefront';

interface BusinessDetailClientProps { business: Business; items: BuyerItem[] }

export default function BusinessDetailClient({ business, items }: BusinessDetailClientProps) {
  const products = items.filter(item => item.kind === 'product');
  const services = items.filter(item => item.kind === 'service');
  const [tab,setTab] = useState<BuyerItem['kind']>(products.length > 0 || !services.length ? 'product' : 'service');
  const shown = tab === 'product' ? products : services;
  const chat = whatsappLink(business.business_phone,`Halo ${business.business_name}, saya menemukan toko Anda di PALUGADA.`);
  const located = business.latitude && business.longitude;
  const facts = [['Alamat',business.business_address],['Telepon atau WhatsApp',business.business_phone],['Area',business.area_name],['Pemilik',business.owner_name]]
    .filter(([,value]) => value);

  return <main className={styles.page}>
    <Link className={styles.breadcrumb} href="/bisnis"><ChevronLeft size={18} aria-hidden/>Semua toko warga</Link>
    <header className={styles.shopHead}>
      <ShopLogo name={business.business_name} image={business.business_logo_url} size={80}/>
      <div>
        <h1>{business.business_name}</h1>
        <p className={styles.area}><MapPin size={16} aria-hidden/><span>{business.area_name || 'Banjarsari'}</span></p>
      </div>
      <div className={styles.shopActions}>
        {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className={styles.primary}><MessageCircle size={20} aria-hidden/>Chat penjual</a>}
        {located && <a href={`https://www.google.com/maps/dir/?api=1&destination=${business.latitude},${business.longitude}`}
          target="_blank" rel="noopener noreferrer" className={styles.outline}><Navigation size={18} aria-hidden/>Petunjuk arah</a>}
      </div>
    </header>
    <div className={styles.shopLayout}>
      <div>
        <div className={styles.tabs} role="tablist" aria-label="Isi toko">
          {([['product',`Produk (${products.length})`],['service',`Jasa (${services.length})`]] as const).map(([value,label]) =>
            <button key={value} type="button" role="tab" id={`tab-${value}`} aria-controls="isi-toko" aria-selected={tab === value} onClick={() => setTab(value)}>{label}</button>)}
        </div>
        <div id="isi-toko" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          <h2 className={styles.srOnly}>{tab === 'product' ? 'Produk toko' : 'Jasa toko'}</h2>
          {shown.length ? <div className={styles.productGrid}>{shown.map(item => <BuyerCard key={item.id} item={item}/>)}</div>
            : <div className={styles.empty}><PackageOpen size={40} aria-hidden/><p>{tab === 'product' ? 'Toko ini belum menampilkan produk.' : 'Toko ini belum menampilkan jasa.'}</p></div>}
        </div>
      </div>
      <aside>
        {business.business_description && <section className={styles.block}><h2>Tentang usaha</h2><p>{business.business_description}</p></section>}
        {facts.length > 0 && <section className={styles.block}><h2>Informasi toko</h2>
          <dl className={styles.facts}>{facts.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
        {located && <BusinessLocationMap latitude={business.latitude} longitude={business.longitude} businessName={business.business_name} address={business.business_address}/>}
      </aside>
    </div>
  </main>;
}
