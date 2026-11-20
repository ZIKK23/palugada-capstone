export type PaymentMethod = 'tunai' | 'qris';
export type FulfillmentMethod = 'ambil' | 'antar';
export type PaymentStatus = 'menunggu' | 'bukti_dikirim' | 'ditolak' | 'lunas' | 'refund_pending' | 'dikembalikan';
export type FulfillmentStatus = 'menunggu' | 'diproses' | 'siap' | 'dalam_pengantaran' | 'selesai' | 'dibatalkan' | 'kedaluwarsa';

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

export interface DeliveryAddress {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  address: string;
}

export interface Order {
  id: string;
  buyerId: string;
  businessId: string;
  businessName: string;
  items: OrderItem[];
  subtotal: number;
  discount?: number;
  promotion?: { id: string; name: string } | null;
  contactId?: string;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  fulfillmentMethod: FulfillmentMethod;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  address: DeliveryAddress | null;
  pickupAddress: string;
  paymentDeadlineAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CheckoutGroup {
  businessId: string;
  businessName: string;
  items: OrderItem[];
  subtotal: number;
  paymentOptions: PaymentMethod[];
  fulfillmentOptions: FulfillmentMethod[];
  deliveryFee: number;
  pickupAddress: string;
  promotions?: { id: string; name: string; discount: number }[];
}

export interface CheckoutSelection {
  businessId: string;
  payment: PaymentMethod;
  fulfillment: FulfillmentMethod;
  addressId?: string;
  promotionId?: string;
}

export const money = (value: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(value);
