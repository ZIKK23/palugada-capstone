import { initials } from '@/lib/marketplace/storefront';
import styles from './storefront.module.css';

interface ShopLogoProps { name: string; image: string | null | undefined; size: number }

const ShopLogo = ({ name, image, size }: ShopLogoProps) => <span className={styles.shopLogo} style={{width:size,height:size,fontSize:Math.round(size * .36)}} aria-hidden>
  {/* eslint-disable-next-line @next/next/no-img-element */}
  {image ? <img src={image} alt="" loading="lazy"/> : initials(name)}
</span>;

export default ShopLogo;
