import { db, collection, getDocs, limit, query, where } from '@/lib/firestore/client';
import { Bike, MessageCircle } from 'lucide-react';
import { driverChatLink, driverMessage, exampleDriver, type DriverListing } from '@/lib/marketplace/ojek';
import styles from '../marketplace.module.css';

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
    <header><h1><Bike size={28} aria-hidden/> Ojek Banjarsari</h1>
      <p>Hubungi pengemudi lewat WhatsApp untuk menyepakati titik jemput, tujuan, dan tarif.</p></header>
    {!available && <p role="status">Kontak pengemudi belum dapat dimuat dari Firebase.</p>}
    {available && !liveCount && <p>Belum ada kontak pengemudi aktif.</p>}
    <div className={styles.grid}>{listings.map(driver=>{
      const chat = driverChatLink(driver);
      return <article className={styles.panel} key={driver.id}>
        <h2>{driver.name}</h2><p>{driver.description}</p><p>{driver.hours}</p>
        {chat ? <a href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} aria-hidden/> Chat WhatsApp pengemudi</a>
          : <details className={styles.summary}><summary>Lihat contoh pesan WhatsApp</summary>
            <p>{driverMessage(driver.name)}</p><p>Profil contoh ini belum memiliki nomor WhatsApp.</p>
          </details>}
      </article>;
    })}</div>
  </main>;
}
