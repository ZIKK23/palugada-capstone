import { db, collection, getDocs, limit, query, where } from '@/lib/firestore/client';
import { Bike, Clock, MessageCircle } from 'lucide-react';
import { driverChatLink, driverMessage, exampleDriver, type DriverListing } from '@/lib/marketplace/ojek';
import styles from '@/components/marketplace/storefront.module.css';

export const dynamic = 'force-dynamic';

export default async function OjekPage() {
  let available = true;
  let listings: DriverListing[] = [];
  try {
    const result = await getDocs(query(collection(db,'ojek'),where('active','==',true),limit(100)));
    listings = result.docs.flatMap(doc=>{
      const data = doc.data();
      if (typeof data.name!=='string' || typeof data.phone!=='string') return [];
      const driver = {...data,id:doc.id} as DriverListing;
      return driver.demo || driverChatLink(driver) ? [driver] : [];
    }).sort((a,b)=>Number(Boolean(a.demo))-Number(Boolean(b.demo)) || a.name.localeCompare(b.name,'id'));
  } catch (error) {
    console.error('[ojek-directory]',error);
    available = false;
  }
  const showExample = ['palugada-nonprod','demo-palugada'].includes(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '');
  if (showExample && !listings.length) listings = [exampleDriver];
  const liveCount = listings.filter(driver=>!driver.demo).length;
  return <main className={styles.page}>
    <header className={styles.pageHead}>
      <h1>Ojek Banjarsari</h1>
      <p>Hubungi pengemudi lewat WhatsApp untuk menyepakati titik jemput, tujuan, dan tarif.</p>
    </header>
    {!available && <p role="status" className={styles.notice}>Kontak pengemudi belum dapat dimuat dari Firebase.</p>}
    {available && !liveCount && <p className={styles.notice}>Belum ada kontak pengemudi aktif.</p>}
    <div className={styles.shopGrid}>{listings.map(driver=>{
      const chat = driverChatLink(driver);
      return <article className={styles.shopTile} key={driver.id}>
        <header>
          <span className={styles.shopLogo} style={{width:64,height:64}}><Bike size={28} aria-hidden/></span>
          <div><h2>{driver.name}</h2><p className={styles.area}><Clock size={14} aria-hidden/><span>{driver.hours}</span></p></div>
        </header>
        <p>{driver.description}</p>
        {chat ? <a className={styles.primary} href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} aria-hidden/>Chat pengemudi</a>
          : <details className={styles.example}><summary>Lihat contoh pesan WhatsApp</summary>
            <p>{driverMessage(driver.name)}</p><p>Profil contoh ini belum memiliki nomor WhatsApp.</p>
          </details>}
      </article>;
    })}</div>
  </main>;
}
