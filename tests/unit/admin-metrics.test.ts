import { describe, expect, it } from 'vitest';
import { addToTrend, checkoutReadiness, emptyTrend, orderGmv, shopCheckoutOptions } from '@/lib/marketplace/admin-metrics';
import { jakartaDayWindow } from '@/lib/marketplace/dates';

const paid = { paymentStatus: 'lunas', fulfillmentStatus: 'selesai', subtotal: 50000, discount: 0 };

describe('orderGmv', () => {
  it('ignores shipping, subtracts discount and never goes negative', () => {
    expect(orderGmv({ ...paid, ...{ deliveryFee: 9000 } })).toBe(50000);
    expect(orderGmv({ ...paid, discount: 5000 })).toBe(45000);
    expect(orderGmv({ ...paid, discount: 90000 })).toBe(0);
  });
  it('excludes unpaid, refund_pending, cancelled and expired orders', () => {
    expect(orderGmv({ ...paid, paymentStatus: 'refund_pending' })).toBe(0);
    expect(orderGmv({ ...paid, paymentStatus: 'menunggu' })).toBe(0);
    expect(orderGmv({ ...paid, fulfillmentStatus: 'dibatalkan' })).toBe(0);
    expect(orderGmv({ ...paid, fulfillmentStatus: 'kedaluwarsa' })).toBe(0);
  });
});

describe('trend', () => {
  const now = Date.parse('2026-11-30T12:00:00+07:00');
  it('has one bucket per day for 7, 30 and 90 days', () => {
    for (const days of [7, 30, 90]) {
      const { start, end } = jakartaDayWindow(days, now);
      expect(emptyTrend(start, end).size).toBe(days);
    }
  });
  it('window ends at the start of tomorrow in WIB', () => {
    const { start, end } = jakartaDayWindow(7, now);
    expect(end).toBe(Date.parse('2026-12-01T00:00:00+07:00'));
    expect(start).toBe(Date.parse('2026-11-24T00:00:00+07:00'));
  });
  it('puts 23:30 and 00:30 WIB into different days', () => {
    const { start, end } = jakartaDayWindow(7, now);
    const trend = emptyTrend(start, end);
    addToTrend(trend, { ...paid, createdAt: Date.parse('2026-11-29T23:30:00+07:00') });
    addToTrend(trend, { ...paid, createdAt: Date.parse('2026-11-30T00:30:00+07:00'), fulfillmentStatus: 'dibatalkan' });
    expect(trend.get('2026-11-29')).toMatchObject({ orders: 1, cancelled: 0, gmv: 50000 });
    expect(trend.get('2026-11-30')).toMatchObject({ orders: 1, cancelled: 1, gmv: 0 });
  });
  it('ignores orders outside the window', () => {
    const { start, end } = jakartaDayWindow(7, now);
    const trend = emptyTrend(start, end);
    addToTrend(trend, { ...paid, createdAt: start - 1 });
    addToTrend(trend, { ...paid, createdAt: end });
    expect([...trend.values()].every(day => day.orders === 0)).toBe(true);
  });
});

describe('checkoutReadiness', () => {
  const ready = { owner_uid: 'u', is_active: true, payment_cash: true, fulfillment_pickup: true };
  it('is ready for a complete shop', () => {
    expect(checkoutReadiness(ready, true)).toEqual({ ready: true, missing: [] });
  });
  it('reports each gap', () => {
    expect(checkoutReadiness({ ...ready, owner_uid: null }, true).missing).toEqual(['pemilik']);
    expect(checkoutReadiness({ ...ready, payment_cash: false }, true).missing).toEqual(['pembayaran']);
    expect(checkoutReadiness({ ...ready, payment_qris: true }, true).missing).toEqual(['qris']);
    expect(checkoutReadiness({ ...ready, payment_cash: false, payment_qris: true }, true).missing).toEqual(['pembayaran', 'qris']);
    expect(checkoutReadiness({ ...ready, payment_qris: true, qris_image_url: 'data:x' }, true).ready).toBe(true);
    expect(checkoutReadiness({ ...ready, fulfillment_pickup: false, fulfillment_delivery: true, delivery_fee: -1 }, true).missing).toEqual(['pemenuhan']);
    expect(checkoutReadiness({ ...ready, fulfillment_pickup: false, fulfillment_delivery: true, delivery_fee: 2000 }, true).ready).toBe(true);
    expect(checkoutReadiness(ready, false).missing).toEqual(['produk']);
    expect(checkoutReadiness({ ...ready, is_active: false }, true).missing).toEqual(['toko_nonaktif']);
  });
  it('shares the option rule with checkout', () => {
    expect(shopCheckoutOptions({ payment_cash: true, payment_qris: true, fulfillment_delivery: true, delivery_fee: 3000 }))
      .toEqual({ paymentOptions: ['tunai'], fulfillmentOptions: ['antar'], deliveryFee: 3000 });
  });
});
