'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import styles from '@/components/marketplace/storefront.module.css';

interface BusinessLocationMapProps {
  latitude: number | null;
  longitude: number | null;
  businessName?: string;
  address?: string | null;
}

const DEFAULT_LAT = -7.649987;
const DEFAULT_LNG = 110.123456;

export default function BusinessLocationMap({
  latitude,
  longitude,
  businessName = 'UMKM Banjarsari',
  address,
}: BusinessLocationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const mapRef = useRef<any>(null);

  const lat = latitude ?? DEFAULT_LAT;
  const lng = longitude ?? DEFAULT_LNG;

  useEffect(() => {
    if ((window as any).L) {
      setLoaded(true);
      return;
    }

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    link.crossOrigin = '';
    document.head.appendChild(link);

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.crossOrigin = '';
    script.onload = () => {
      setLoaded(true);
    };
    document.body.appendChild(script);
  }, []);

  useEffect(() => {
    if (!loaded || !containerRef.current || mapRef.current) return;

    const L = (window as any).L;
    if (!L) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
    }).setView([lat, lng], 15);

    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);

    const customIcon = L.icon({
      iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
      shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41],
    });

    const marker = L.marker([lat, lng], { icon: customIcon }).addTo(map);
    marker.bindPopup(`<b>${businessName}</b><br/>${address || 'Kelurahan Banjarsari'}`).openPopup();
  }, [loaded, lat, lng, businessName, address]);

  return (
    <section className={styles.block}>
      <h2>Lokasi toko</h2>
      {address && <p className={styles.mapAddress}><MapPin size={18} aria-hidden />{address}</p>}
      <div ref={containerRef} className={styles.map} />
      <a
        className={styles.mapLink}
        href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        Buka peta penuh
      </a>
    </section>
  );
}
