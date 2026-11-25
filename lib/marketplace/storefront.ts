const CART_EVENT = 'palugada:cart';

/** Beri tahu navigasi bahwa isi keranjang berubah. */
export const notifyCart = () => { window.dispatchEvent(new Event(CART_EVENT)); };

export const onCartChange = (listener: () => void) => {
  window.addEventListener(CART_EVENT,listener);
  return () => window.removeEventListener(CART_EVENT,listener);
};

export const whatsappLink = (phone: string | null | undefined, text: string) => {
  const digits = (phone ?? '').replace(/\D/g,'').replace(/^08/,'628');
  return /^62[0-9]{8,13}$/.test(digits) ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
};

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(word => word[0]).join('').slice(0,2).toUpperCase() || 'UM';
