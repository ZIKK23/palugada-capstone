'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { auth } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { getUserDocument } from '@/lib/auth';
import { getBisnisById } from '@/lib/firestore/bisnis';
import type { Business } from '@/lib/firestore/types';
import styles from './toko.module.css';

// Toko Saya — kerangka Fase 2. Modul produk & setting toko menyusul di Fase 3.
export default function TokoSayaPage() {
  const { user } = useAuth();
  const [toko, setToko] = useState<Business | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        // Muat ulang token agar claim business_id hasil persetujuan langsung terbaca Rules.
        await auth.currentUser?.getIdToken(true);
        const u = await getUserDocument(user.uid);
        const id = u?.business_id as string | undefined;
        const b = id ? await getBisnisById(id) : null;
        setToko(b);
        setState(b ? 'ok' : 'error');
      } catch (err) {
        console.error('[TokoSaya]', err);
        setState('error');
      }
    })();
  }, [user]);

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <span className={styles.eyebrow}>Toko Saya</span>
        {state === 'loading' && <p className={styles.muted}>Memuat toko…</p>}
        {state === 'error' && (
          <p className={styles.muted}>Data toko belum bisa dimuat. Coba keluar lalu masuk lagi.</p>
        )}
        {state === 'ok' && toko && (
          <>
            <div className={styles.head}>
              {toko.business_logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={toko.business_logo_url} alt="Logo toko" className={styles.logo} />
              )}
              <div>
                <h1 className={styles.title}>{toko.business_name}</h1>
                <p className={styles.muted}>{toko.business_address ?? '-'}</p>
                <p className={styles.muted}>WhatsApp: {toko.business_phone ?? '-'}</p>
              </div>
            </div>
            <p className={styles.text}>
              Toko Anda sudah aktif. Pengelolaan produk dan pengaturan toko akan tersedia di sini segera.
            </p>
            <div className={styles.actions}>
              <Link href={`/bisnis/${toko.business_id}`} className={styles.primaryBtn}>Lihat Halaman Toko</Link>
              <Link href="/" className={styles.ghostBtn}>Kembali ke Beranda</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
