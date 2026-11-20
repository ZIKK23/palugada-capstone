import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Bike, MessageCircle } from 'lucide-react';
import { db } from '@/lib/firebase';
import type { DriverListing } from '@/lib/marketplace/ojek';
import styles from '../marketplace.module.css';

export const dynamic = 'force-dynamic';

export default async function OjekPage() {
  let available = true;
  let listings: DriverListing[] = [];
  try {
    const result = await getDocs(query(collection(db,'ojek'),where('active','==',true),limit(100)));
    listings = result.docs.map(doc=>({...doc.data(),id:doc.id}) as DriverListing)
      .filter(item=>/^62[0-9]{8,13}$/.test(item.phone)).sort((a,b)=>a.name.localeCompare(b.name,'id'));
  } catch (error) {
    console.error('[ojek-directory]',error);
    available = false;
  }
  return <main className={styles.page}>
    <h1><Bike size={28} aria-hidden/> Ojek Banjarsari</h1>
    {!available && <p className={styles.panel}>Direktori Ojek belum dapat dimuat.</p>}
    {available && listings.length===0 && <p className={styles.panel}>Belum ada kontak Ojek aktif.</p>}
    <div className={styles.grid}>{listings.map(item=><article className={styles.panel} key={item.id}>
      <h2>{item.name}</h2><p>{item.description}</p><p>{item.hours}</p>
      <a href={`https://wa.me/${item.phone}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} aria-hidden/> Hubungi via WhatsApp</a>
    </article>)}</div>
  </main>;
}
