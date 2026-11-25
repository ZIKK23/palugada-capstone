import Image from 'next/image';
import Link from 'next/link';
import styles from './footer.module.css';

const groups = [
  { title: 'Belanja', links: [['Produk UMKM','/katalog?type=product'],['Makanan lokal','/katalog?type=product&food=1'],['Jasa warga','/katalog?type=service'],['Ojek','/ojek']] },
  { title: 'Akun', links: [['Keranjang','/keranjang'],['Pesanan Saya','/pesanan'],['Profil','/profile']] },
  { title: 'Palugada', links: [['Toko warga','/bisnis'],['Mulai berjualan','/profile'],['Tentang','/#tentang']] },
];

const Footer = () => <footer className={styles.footer}>
  <div className={styles.inner}>
    <div className={styles.brand}>
      <Image src="/logo-banjarsari.png" alt="Kelurahan Banjarsari" width={40} height={48}/>
      <div><strong>Palugada</strong>
        <p>Katalog digital UMKM Kelurahan Banjarsari. Menghubungkan warga dan memajukan ekonomi lokal.</p></div>
    </div>
    {groups.map(({title,links}) => <nav key={title} aria-label={title}><h2>{title}</h2>
      <ul>{links.map(([label,href]) => <li key={label}><Link href={href}>{label}</Link></li>)}</ul></nav>)}
  </div>
  <div className={styles.bottom}>
    <p>© {new Date().getFullYear()} PALUGADA, Kelurahan Banjarsari</p>
    <p>Dikembangkan oleh tim Telkom University<Image src="/logotelkom.png" alt="" width={24} height={24}/></p>
  </div>
</footer>;

export default Footer;
