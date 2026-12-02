export type InventoryItemType = 'raw_material' | 'semi_finished' | 'finished_goods';
export type InventoryRefKind = 'produk' | 'materials';
export type PurchaseStatus = 'menunggu' | 'diterima' | 'dibatalkan';
export type PurchaseSource = 'manual' | 'replenishment';

export const INVENTORY_ITEM_TYPES: readonly InventoryItemType[] = [
  'raw_material',
  'semi_finished',
  'finished_goods',
] as const;

export const INVENTORY_TYPE_LABELS: Record<InventoryItemType, string> = {
  raw_material: 'Bahan Mentah (Raw Material)',
  semi_finished: 'Barang Setengah Jadi (Semi Finished)',
  finished_goods: 'Barang Jadi (Finished Goods)',
};

export const INVENTORY_TYPE_SHORT: Record<InventoryItemType, string> = {
  raw_material: 'Bahan Mentah',
  semi_finished: 'Setengah Jadi',
  finished_goods: 'Barang Jadi',
};

export const UNIT_SUGGESTIONS = [
  'pcs',
  'kg',
  'gram',
  'liter',
  'ml',
  'lembar',
  'botol',
  'bungkus',
  'pack',
  'lusin',
  'dus',
  'meter',
] as const;

export function normalizeItemType(value: unknown): InventoryItemType {
  if (value === 'raw_material' || value === 'semi_finished' || value === 'finished_goods') {
    return value;
  }
  return 'raw_material';
}

export interface ProductForecast {
  sold: number;
  average: number;
  averageDays: number;
  coveredDays: number;
  historyKnown: boolean;
  target: number;
  recommendation: number;
}

export interface InventoryItem {
  refKind: InventoryRefKind;
  id: string;
  name: string;
  itemType: InventoryItemType;
  stock: number;
  reserved: number;
  unit: string;
  unitCost: number | null;
  sellingPrice: number | null;
  imageUrl: string | null;
  inCatalog: boolean;
  catalogActive: boolean;
  archived: boolean;
  minStock: number;
  replenishmentEnabled: boolean;
  reorderQty: number;
  defaultVendorId: string | null;
  defaultVendorName: string | null;
  low: boolean;
  forecast: ProductForecast | null;
}

export interface ReplenishmentItem {
  refKind: InventoryRefKind;
  id: string;
  name: string;
  itemType: InventoryItemType;
  stock: number;
  reserved: number;
  unit: string;
  minStock: number;
  reorderQty: number;
  unitCost: number | null;
  defaultVendorId: string | null;
  defaultVendorName: string | null;
  pendingOrderedQty: number;
  forecast: ProductForecast | null;
}

export interface PurchaseLineItem {
  itemKind: InventoryRefKind;
  itemId: string;
  itemName: string;
  itemType: InventoryItemType;
  quantity: number;
  unit: string;
  unitCost: number;
  subtotal: number;
}

export interface PurchaseOrder {
  id: string;
  vendorId: string;
  vendorName: string;
  purchasedAt?: number;
  reference?: string | null;
  status: PurchaseStatus;
  source: PurchaseSource;
  items: PurchaseLineItem[];
  total: number;
  createdAt: number;
  receivedAt?: number;
  cancelledAt?: number;
  cancelReason?: string;
  // Kompatibilitas pembaca lama
  materialName: string;
  quantity: number;
  unit: string;
}

export interface StockMovementView {
  id: string;
  name: string;
  action: string;
  delta: number;
  reservedDelta?: number;
  createdAt: number;
  reason?: string;
  source_id?: string;
}

export interface VendorOption {
  id: string;
  name: string;
}

export interface InventoryOverviewData {
  targetDays: number;
  salesWindow: { start: number; end: number };
  items: InventoryItem[];
  replenishment: ReplenishmentItem[];
  purchases: PurchaseOrder[];
  movements: StockMovementView[];
  vendors: VendorOption[];
  // Kompatibilitas endpoint lama
  products: Array<{
    id: string;
    name: string;
    active: boolean;
    available: number;
    reserved: number;
    low: boolean;
    minimum: number;
    coveredDays: number;
    historyKnown: boolean;
    averageDays: number;
    sold: number;
    average: number;
    target: number;
    recommendation: number;
    unit: string;
  }>;
  materials: Array<Record<string, unknown> & { id: string }>;
}
