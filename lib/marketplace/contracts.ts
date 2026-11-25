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
  buyerName?: string;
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
  demo?: boolean;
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
  demo?: boolean;
}

export interface CheckoutSelection {
  businessId: string;
  payment: PaymentMethod;
  fulfillment: FulfillmentMethod;
  addressId?: string;
  promotionId?: string;
}

export interface CheckoutPreview {
  shops: {
    businessId: string;
    businessName: string;
    items: OrderItem[];
    payment: PaymentMethod;
    fulfillment: FulfillmentMethod;
    address: DeliveryAddress | null;
    pickupAddress: string;
    subtotal: number;
    deliveryFee: number;
    discount: number;
    total: number;
    demo?: boolean;
  }[];
  total: number;
}

export const money = (value: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(value);
