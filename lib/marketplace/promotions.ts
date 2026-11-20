import type { OrderItem } from './contracts';

export interface Promotion {
  id: string;
  name: string;
  type: 'fixed' | 'percent';
  amount: number;
  productIds: string[];
  startsAt: number;
  endsAt: number;
  active: boolean;
}

export function appliedDiscount(promo: Promotion, items: OrderItem[], now: number) {
  if (!promo.active || promo.startsAt > now || promo.endsAt <= now) return 0;
  const eligible = items.filter(item => promo.productIds.includes(item.productId))
    .reduce((total,item) => total + item.price * item.quantity,0);
  if (!eligible) return 0;
  return promo.type === 'percent' ? Math.floor(eligible * promo.amount / 100) : Math.min(promo.amount,eligible);
}
