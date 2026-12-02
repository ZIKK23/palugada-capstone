import 'server-only';
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { docId, MarketplaceError } from './marketplace';
import { sellerBusiness } from './orders';
import { jakartaStart } from '@/lib/marketplace/dates';
import { generateSlug } from '@/lib/firestore/types';
import {
  INVENTORY_ITEM_TYPES,
  normalizeItemType,
  type InventoryItem,
  type InventoryItemType,
  type InventoryOverviewData,
  type InventoryRefKind,
  type PurchaseLineItem,
  type PurchaseOrder,
  type PurchaseSource,
  type PurchaseStatus,
  type ReplenishmentItem,
} from '@/lib/marketplace/inventory';
import type { Session } from './session';

const DAY = 86_400_000;
const OFFSET = 7 * 3_600_000;
// Penahan salah ketik tahun; catatan pembelian tidak bisa diedit.
const FIRST_PURCHASE = Date.parse('2020-01-01T00:00:00+07:00');
const JAKARTA_DAY = (time: number) => Math.floor((time + OFFSET) / DAY) * DAY - OFFSET;

function text(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new MarketplaceError(`${label} harus ${min}–${max} karakter.`);
  }
  return value.trim();
}

function positive(value: unknown, label: string, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1e9 || (integer && !Number.isSafeInteger(value))) {
    throw new MarketplaceError(`${label} harus angka positif${integer ? ' bulat' : ''}.`);
  }
  return value;
}

function nonNegative(value: unknown, label: string, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12 || (integer && !Number.isSafeInteger(value))) {
    throw new MarketplaceError(`${label} harus angka nonnegatif${integer ? ' bulat' : ''}.`);
  }
  return value;
}

function optionalMoney(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  return nonNegative(value, label, true);
}

function optionalImage(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 400000) {
    throw new MarketplaceError('Gambar maksimal 400 KB.');
  }
  if (!/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(value)) {
    throw new MarketplaceError('Gunakan gambar WebP, PNG, atau JPEG.');
  }
  return value;
}

function parseItemType(value: unknown, fallback?: InventoryItemType): InventoryItemType {
  if ((value === undefined || value === null || value === '') && fallback) return fallback;
  if (typeof value === 'string' && (INVENTORY_ITEM_TYPES as readonly string[]).includes(value)) {
    return value as InventoryItemType;
  }
  throw new MarketplaceError('Kategori barang tidak valid.');
}

function validateQty(value: unknown, label: string, kind: InventoryRefKind) {
  const amount = positive(value, label, kind === 'produk');
  if (kind === 'materials' && Math.round(amount * 1000) / 1000 !== amount) {
    throw new MarketplaceError(`${label} maksimal tiga angka desimal.`);
  }
  return amount;
}

function normalizePurchaseItems(data: FirebaseFirestore.DocumentData): PurchaseLineItem[] {
  if (Array.isArray(data.items) && data.items.length > 0) {
    return data.items.map((raw: Record<string, unknown>) => {
      const qty = Number(raw.quantity ?? 0);
      const unitCost = Number(raw.unitCost ?? 0);
      return {
        itemKind: raw.itemKind === 'produk' ? 'produk' : 'materials',
        itemId: String(raw.itemId ?? ''),
        itemName: String(raw.itemName ?? 'Barang'),
        itemType: normalizeItemType(raw.itemType),
        quantity: qty,
        unit: String(raw.unit ?? 'pcs'),
        unitCost,
        subtotal: Number(raw.subtotal ?? Math.round(qty * unitCost)),
      };
    });
  }
  const qty = Number(data.quantity ?? 0);
  const unitCost = Number(data.unitCost ?? 0);
  const total = Number(data.total ?? Math.round(qty * unitCost));
  return [{
    itemKind: 'materials',
    itemId: String(data.materialId ?? ''),
    itemName: String(data.materialName ?? 'Bahan'),
    itemType: 'raw_material',
    quantity: qty,
    unit: String(data.unit ?? 'pcs'),
    unitCost,
    subtotal: total,
  }];
}

function purchaseSummaryLabel(items: PurchaseLineItem[]) {
  if (items.length === 1) return items[0].itemName;
  return `${items[0].itemName} (+${items.length - 1} lainnya)`;
}

function purchaseLedgerDescription(items: PurchaseLineItem[], reference: string | null) {
  const base = items.length === 1
    ? `Pembelian ${items[0].itemName}`
    : `Pembelian ${items.length} item (${items[0].itemName}, dst.)`;
  return [base, reference].filter(Boolean).join(' · ');
}

export async function inventoryOverview(session: Session, requestedDays: string | null): Promise<InventoryOverviewData> {
  const businessId = await sellerBusiness(session);
  const targetDays = Number(requestedDays || '7');
  if (!Number.isInteger(targetDays) || targetDays < 1 || targetDays > 30) throw new MarketplaceError('Target stok 1–30 hari.');
  const db = adminDb();
  const end = JAKARTA_DAY(Date.now());
  const start = end - 14 * DAY;
  const [productsSnap, materialsSnap, purchasesSnap, movementsSnap, salesSnap, vendorsSnap] = await Promise.all([
    db.collection('produk').where('business_id', '==', businessId).get(),
    db.collection('materials').where('business_id', '==', businessId).get(),
    db.collection('purchases').where('business_id', '==', businessId).orderBy('createdAt', 'desc').limit(80).get(),
    db.collection('stock_movements').where('business_id', '==', businessId).orderBy('createdAt', 'desc').limit(80).get(),
    db.collection('stock_movements').where('business_id', '==', businessId).where('action', '==', 'order_completed')
      .where('createdAt', '>=', start).where('createdAt', '<', end).get(),
    db.collection('contacts').where('business_id', '==', businessId).where('kind', '==', 'vendor').get(),
  ]);

  const activeProductDocs = productsSnap.docs.filter(doc => !doc.get('deletedAt'));
  const financeDocs = activeProductDocs.length
    ? await db.getAll(...activeProductDocs.map(doc => doc.ref.collection('internal').doc('finance')))
    : [];

  const vendorMap = new Map<string, string>();
  const vendors = vendorsSnap.docs
    .filter(doc => !doc.get('archived'))
    .map(doc => {
      const name = String(doc.get('name') ?? '');
      vendorMap.set(doc.id, name);
      return { id: doc.id, name };
    });

  const sold = new Map<string, number>();
  const firstSale = new Map<string, number>();
  for (const movement of salesSnap.docs) {
    const id = movement.get('productId');
    sold.set(id, (sold.get(id) ?? 0) + Number(movement.get('quantity') ?? 0));
    firstSale.set(id, Math.min(firstSale.get(id) ?? end, movement.get('createdAt')));
  }

  const names = new Map([
    ...productsSnap.docs.map(doc => [doc.ref.path, String(doc.get('product_name') ?? '')] as const),
    ...materialsSnap.docs.map(doc => [doc.ref.path, String(doc.get('name') ?? '')] as const),
  ]);

  const purchases: PurchaseOrder[] = purchasesSnap.docs.map(doc => {
    const data = doc.data();
    const lines = normalizePurchaseItems(data);
    const status = (['menunggu', 'diterima', 'dibatalkan'].includes(data.status) ? data.status : 'menunggu') as PurchaseStatus;
    const source = (data.source === 'replenishment' ? 'replenishment' : 'manual') as PurchaseSource;
    return {
      id: doc.id,
      vendorId: String(data.vendorId ?? ''),
      vendorName: String(data.vendorName ?? ''),
      purchasedAt: typeof data.purchasedAt === 'number' ? data.purchasedAt : undefined,
      reference: (data.reference as string | null | undefined) ?? null,
      status,
      source,
      items: lines,
      total: Number(data.total ?? lines.reduce((sum, line) => sum + line.subtotal, 0)),
      createdAt: Number(data.createdAt ?? 0),
      receivedAt: typeof data.receivedAt === 'number' ? data.receivedAt : undefined,
      cancelledAt: typeof data.cancelledAt === 'number' ? data.cancelledAt : undefined,
      cancelReason: typeof data.cancelReason === 'string' ? data.cancelReason : undefined,
      materialName: purchaseSummaryLabel(lines),
      quantity: lines.length === 1 ? lines[0].quantity : lines.reduce((sum, line) => sum + line.quantity, 0),
      unit: lines.length === 1 ? lines[0].unit : 'item',
    };
  });

  const pendingQty = new Map<string, number>();
  for (const po of purchases) {
    if (po.status !== 'menunggu') continue;
    for (const line of po.items) {
      const k = `${line.itemKind}:${line.itemId}`;
      pendingQty.set(k, (pendingQty.get(k) ?? 0) + line.quantity);
    }
  }

  const legacyProducts: InventoryOverviewData['products'] = [];
  const items: InventoryItem[] = [];

  activeProductDocs.forEach((doc, index) => {
    const available = Number(doc.get('stock_available') ?? 0);
    const reserved = Number(doc.get('stock_reserved') ?? 0);
    const minimum = Number(doc.get('min_stock') ?? 0);
    const since = doc.get('inventoryStartedAt');
    const historyKnown = typeof since === 'number';
    // Hari kalender WIB sejak stok dicatat. Produk lama bisa punya penjualan sebelum tanggal itu.
    const from = historyKnown ? JAKARTA_DAY(Math.min(since, firstSale.get(doc.id) ?? end)) : end;
    const coveredDays = Math.max(0, Math.min(14, (end - from) / DAY));
    const averageDays = historyKnown ? coveredDays : 14;
    const recorded = sold.get(doc.id) ?? 0;
    const average = recorded / (averageDays || 1);
    const target = Math.ceil(average * targetDays);
    const recommendation = Math.max(0, target - available);
    const unit = String(doc.get('unit') || 'pcs');
    const rawCost = financeDocs[index]?.get('cost_price') ?? doc.get('cost_price');
    const unitCost = typeof rawCost === 'number' && Number.isFinite(rawCost) && rawCost > 0 ? rawCost : null;
    const defaultVendorId = typeof doc.get('default_vendor_id') === 'string' && doc.get('default_vendor_id')
      ? String(doc.get('default_vendor_id'))
      : null;
    const active = doc.get('is_active') === true;
    const low = available <= minimum;

    legacyProducts.push({
      id: doc.id,
      name: String(doc.get('product_name') ?? ''),
      active,
      average,
      available,
      reserved,
      low,
      minimum,
      coveredDays,
      historyKnown,
      averageDays,
      sold: recorded,
      target,
      recommendation,
      unit,
    });

    items.push({
      refKind: 'produk',
      id: doc.id,
      name: String(doc.get('product_name') ?? ''),
      itemType: 'finished_goods',
      stock: available,
      reserved,
      unit,
      unitCost,
      sellingPrice: typeof doc.get('product_price') === 'number' ? Number(doc.get('product_price')) : null,
      imageUrl: typeof doc.get('thumbnail_url') === 'string' && doc.get('thumbnail_url') ? String(doc.get('thumbnail_url')) : null,
      inCatalog: true,
      catalogActive: active,
      archived: false,
      minStock: minimum,
      replenishmentEnabled: doc.get('replenishment_enabled') === true,
      reorderQty: Number(doc.get('reorder_qty') ?? 0),
      defaultVendorId,
      defaultVendorName: defaultVendorId ? (vendorMap.get(defaultVendorId) ?? null) : null,
      low,
      forecast: {
        sold: recorded,
        average,
        averageDays,
        coveredDays,
        historyKnown,
        target,
        recommendation,
      },
    });
  });

  const unlinkedMaterials = materialsSnap.docs.filter(doc => !doc.get('product_id') && !doc.get('deletedAt'));
  for (const doc of unlinkedMaterials) {
    const stock = Number(doc.get('stock') ?? 0);
    const minStock = Number(doc.get('min_stock') ?? 0);
    const replenishmentEnabled = doc.get('replenishment_enabled') === true;
    const defaultVendorId = typeof doc.get('default_vendor_id') === 'string' && doc.get('default_vendor_id')
      ? String(doc.get('default_vendor_id'))
      : null;
    items.push({
      refKind: 'materials',
      id: doc.id,
      name: String(doc.get('name') ?? ''),
      itemType: normalizeItemType(doc.get('item_type')),
      stock,
      reserved: 0,
      unit: String(doc.get('unit') || 'pcs'),
      unitCost: typeof doc.get('unit_cost') === 'number' ? Number(doc.get('unit_cost')) : null,
      sellingPrice: typeof doc.get('selling_price') === 'number' ? Number(doc.get('selling_price')) : null,
      imageUrl: typeof doc.get('image_url') === 'string' && doc.get('image_url') ? String(doc.get('image_url')) : null,
      inCatalog: false,
      catalogActive: false,
      archived: doc.get('archived') === true,
      minStock,
      replenishmentEnabled,
      reorderQty: Number(doc.get('reorder_qty') ?? 0),
      defaultVendorId,
      defaultVendorName: defaultVendorId ? (vendorMap.get(defaultVendorId) ?? null) : null,
      low: replenishmentEnabled ? stock <= minStock : (minStock > 0 && stock <= minStock),
      forecast: null,
    });
  }

  items.sort((a, b) => a.name.localeCompare(b.name, 'id'));

  const replenishment: ReplenishmentItem[] = items
    .filter(item => !item.archived && item.replenishmentEnabled && item.reorderQty > 0 && item.stock <= item.minStock)
    .map(item => ({
      refKind: item.refKind,
      id: item.id,
      name: item.name,
      itemType: item.itemType,
      stock: item.stock,
      reserved: item.reserved,
      unit: item.unit,
      minStock: item.minStock,
      reorderQty: item.reorderQty,
      unitCost: item.unitCost,
      defaultVendorId: item.defaultVendorId,
      defaultVendorName: item.defaultVendorName,
      pendingOrderedQty: pendingQty.get(`${item.refKind}:${item.id}`) ?? 0,
      forecast: item.forecast,
    }));

  return {
    targetDays,
    salesWindow: { start, end },
    items,
    replenishment,
    products: legacyProducts,
    materials: unlinkedMaterials.map(doc => ({ ...doc.data(), id: doc.id })),
    purchases,
    movements: movementsSnap.docs.map(doc => ({
      id: doc.id,
      name: names.get(String(doc.get('target') ?? '')) ?? 'Barang dihapus',
      action: String(doc.get('action') ?? ''),
      delta: Number(doc.get('delta') ?? 0),
      reservedDelta: typeof doc.get('reservedDelta') === 'number' ? Number(doc.get('reservedDelta')) : undefined,
      createdAt: Number(doc.get('createdAt') ?? 0),
      reason: typeof doc.get('reason') === 'string' ? String(doc.get('reason')) : undefined,
      source_id: typeof doc.get('source_id') === 'string' ? String(doc.get('source_id')) : undefined,
    })),
    vendors,
  };
}

interface ParsedExistingPurchaseLine {
  mode: 'existing';
  itemKind: InventoryRefKind;
  itemId: string;
  quantity: number;
  unitCost: number;
}

interface ParsedNewPurchaseLine {
  mode: 'new';
  name: string;
  itemType: InventoryItemType;
  unit: string;
  quantity: number;
  unitCost: number;
  sellingPrice: number | null;
  imageUrl: string | null;
}

type ParsedPurchaseLine = ParsedExistingPurchaseLine | ParsedNewPurchaseLine;

function parsePurchaseLines(input: Record<string, unknown>): ParsedPurchaseLine[] {
  if (Array.isArray(input.items)) {
    if (input.items.length < 1 || input.items.length > 50) {
      throw new MarketplaceError('Pembelian harus berisi 1–50 baris barang.');
    }
    return input.items.map(raw => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new MarketplaceError('Baris barang pembelian tidak valid.');
      }
      const line = raw as Record<string, unknown>;
      const unitCost = positive(line.unitCost, 'Harga satuan', true);
      if (line.mode === 'new') {
        const name = text(line.name, 'Nama barang baru', 2, 100);
        const itemType = parseItemType(line.itemType);
        const unit = text(line.unit, 'Satuan barang baru', 1, 30);
        const quantity = validateQty(line.quantity, 'Jumlah', 'materials');
        const sellingPrice = optionalMoney(line.sellingPrice, 'Harga jual');
        const imageUrl = optionalImage(line.imageUrl);
        return { mode: 'new', name, itemType, unit, quantity, unitCost, sellingPrice, imageUrl };
      }
      const itemKind = line.itemKind === 'produk' ? 'produk' : line.itemKind === 'materials' ? 'materials' : null;
      if (!itemKind) throw new MarketplaceError('Jenis barang pembelian tidak valid.');
      const itemId = docId(line.itemId);
      const quantity = validateQty(line.quantity, 'Jumlah', itemKind);
      return { mode: 'existing', itemKind, itemId, quantity, unitCost };
    });
  }
  // Kompatibilitas format lama 1 bahan per pembelian
  const materialId = docId(input.materialId);
  const quantity = validateQty(input.quantity, 'Kuantitas', 'materials');
  const unitCost = positive(input.unitCost, 'Harga satuan', true);
  return [{ mode: 'existing', itemKind: 'materials', itemId: materialId, quantity, unitCost }];
}

export async function mutateInventory(session: Session, input: Record<string, unknown>) {
  const businessId = await sellerBusiness(session);
  const db = adminDb();
  const user = db.doc(`users/${session.uid}`);
  const shop = db.doc(`bisnis/${businessId}`);
  const token = text(input.key, 'Kunci perubahan', 16, 80);
  const key = createHash('sha256').update(JSON.stringify([businessId, session.uid, token])).digest('hex');
  const operation = db.doc(`inventory_operations/${key}`);
  const fingerprint = JSON.stringify(input);

  return db.runTransaction(async tx => {
    const [member, business, previous] = await Promise.all([tx.get(user), tx.get(shop), tx.get(operation)]);
    if (member.get('role') !== 'seller' || member.get('business_id') !== businessId || business.get('owner_uid') !== session.uid) {
      throw new MarketplaceError('Akses toko berubah.', 403);
    }
    if (previous.exists) {
      if (previous.get('fingerprint') !== fingerprint) throw new MarketplaceError('Kunci perubahan sudah digunakan.', 409);
      const savedIds = previous.get('purchaseIds');
      return {
        id: previous.get('targetId') as string,
        ...(Array.isArray(savedIds) ? { purchaseIds: savedIds as string[] } : {}),
      };
    }

    const now = Date.now();
    const owner = { business_id: businessId, actor_uid: session.uid, createdAt: now };
    let targetId: string;
    let extraResult: Record<string, unknown> = {};

    if (input.action === 'adjust') {
      const type = input.kind;
      if (type !== 'produk' && type !== 'materials') throw new MarketplaceError('Jenis stok tidak valid.');
      const target = db.doc(`${type}/${docId(input.id)}`);
      const value = input.delta;
      if (typeof value !== 'number' || value === 0) throw new MarketplaceError('Isi jumlah stok masuk atau keluar.');
      const delta = positive(Math.abs(value), 'Jumlah stok', type === 'produk') * Math.sign(value);
      const reason = text(input.reason, 'Alasan', 5, 300);
      const snapshot = await tx.get(target);
      if (!snapshot.exists || snapshot.get('business_id') !== businessId || snapshot.get('deletedAt')) {
        throw new MarketplaceError('Barang tidak ditemukan.', 404);
      }
      if (type === 'materials' && (snapshot.get('product_id') || snapshot.get('archived'))) {
        throw new MarketplaceError('Barang sudah diarsipkan atau terhubung ke katalog produk.', 409);
      }
      const field = type === 'produk' ? 'stock_available' : 'stock';
      const before = Number(snapshot.get(field) ?? 0);
      const after = Math.round((before + delta) * 1000) / 1000;
      if (after < 0 || !Number.isFinite(after) || after > 1e12 || after === before) {
        throw new MarketplaceError('Saldo stok tidak valid.', 409);
      }
      tx.update(target, {
        [field]: after,
        ...(type === 'produk'
          ? {
              stock_reserved: snapshot.get('stock_reserved') ?? 0,
              inventoryStartedAt: snapshot.get('inventoryStartedAt') ?? now,
            }
          : { updatedAt: now }),
      });
      tx.create(db.doc(`stock_movements/${key}`), {
        ...owner,
        target: target.path,
        ...(type === 'produk' ? { productId: target.id } : {}),
        action: 'adjusted',
        delta,
        before,
        after,
        reason,
      });
      targetId = target.id;
    } else if (input.action === 'material' || input.action === 'create_item') {
      const name = text(input.name, 'Nama barang', 2, 100);
      const itemType = parseItemType(input.itemType, 'raw_material');
      const unit = text(input.unit, 'Satuan', 1, 30);
      const rawStock = input.stock === undefined || input.stock === null || input.stock === '' ? 0 : input.stock;
      const stock = nonNegative(rawStock, 'Jumlah awal', false);
      if (Math.round(stock * 1000) / 1000 !== stock) {
        throw new MarketplaceError('Jumlah awal maksimal tiga angka desimal.');
      }
      const unitCost = optionalMoney(input.unitCost, 'Harga satuan');
      const sellingPrice = optionalMoney(input.sellingPrice, 'Harga jual');
      const imageUrl = optionalImage(input.imageUrl);
      const material = db.doc(`materials/${key}`);
      tx.create(material, {
        ...owner,
        updatedAt: now,
        name,
        item_type: itemType,
        unit,
        stock,
        unit_cost: unitCost,
        selling_price: sellingPrice,
        image_url: imageUrl,
        archived: false,
        product_id: null,
        min_stock: 0,
        replenishment_enabled: false,
        reorder_qty: 0,
        default_vendor_id: null,
      });
      if (stock > 0) {
        tx.create(db.doc(`stock_movements/initial_${key}`), {
          ...owner,
          target: material.path,
          action: 'initial',
          delta: stock,
          before: 0,
          after: stock,
        });
      }
      tx.create(db.collection('audit_logs').doc(), {
        ...owner,
        action: 'inventory.item.create',
        target: material.path,
        item_type: itemType,
        has_image: Boolean(imageUrl),
      });
      targetId = material.id;
    } else if (input.action === 'update_item') {
      const kind = input.kind === 'produk' ? 'produk' : input.kind === 'materials' ? 'materials' : null;
      if (!kind) throw new MarketplaceError('Jenis barang tidak valid.');
      const target = db.doc(`${kind}/${docId(input.id)}`);
      const financeRef = kind === 'produk' ? target.collection('internal').doc('finance') : null;
      const [snapshot, financeSnap] = await Promise.all([
        tx.get(target),
        financeRef ? tx.get(financeRef) : Promise.resolve(null),
      ]);
      if (!snapshot.exists || snapshot.get('business_id') !== businessId || snapshot.get('deletedAt')) {
        throw new MarketplaceError('Barang tidak ditemukan.', 404);
      }
      const name = text(input.name, 'Nama barang', 2, 100);
      const unit = text(input.unit, 'Satuan', 1, 30);
      const unitCost = optionalMoney(input.unitCost, 'Harga satuan');
      const sellingPrice = optionalMoney(input.sellingPrice, 'Harga jual');
      const hasImageInput = input.imageUrl !== undefined;
      const imageUrl = hasImageInput ? optionalImage(input.imageUrl) : undefined;

      if (kind === 'materials') {
        if (snapshot.get('product_id')) {
          throw new MarketplaceError('Barang sudah terhubung ke katalog produk.', 409);
        }
        const itemType = parseItemType(input.itemType, normalizeItemType(snapshot.get('item_type')));
        const archived = typeof input.archived === 'boolean' ? input.archived : snapshot.get('archived') === true;
        tx.update(target, {
          name,
          item_type: itemType,
          unit,
          unit_cost: unitCost,
          selling_price: sellingPrice,
          archived,
          ...(hasImageInput ? { image_url: imageUrl } : {}),
          updatedAt: now,
        });
      } else {
        if (sellingPrice === null || sellingPrice < 0) {
          throw new MarketplaceError('Harga jual produk katalog wajib diisi.');
        }
        const updateData: Record<string, unknown> = {
          product_name: name,
          slug: generateSlug(name),
          unit,
          product_price: sellingPrice,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (hasImageInput) updateData.thumbnail_url = imageUrl ?? '';
        tx.update(target, updateData);
        if (financeRef) {
          const oldCost = financeSnap?.get('cost_price') ?? snapshot.get('cost_price') ?? 0;
          tx.set(financeRef, { cost_price: unitCost ?? oldCost ?? 0, updatedAt: FieldValue.serverTimestamp() });
        }
      }
      tx.create(db.collection('audit_logs').doc(), {
        ...owner,
        action: 'inventory.item.update',
        target: target.path,
      });
      targetId = target.id;
    } else if (input.action === 'set_replenishment') {
      const kind = input.kind === 'produk' ? 'produk' : input.kind === 'materials' ? 'materials' : null;
      if (!kind) throw new MarketplaceError('Jenis barang tidak valid.');
      const target = db.doc(`${kind}/${docId(input.id)}`);
      const enabled = input.enabled === true;
      const minStock = nonNegative(input.minStock, 'Batas minimum', kind === 'produk');
      if (kind === 'materials' && Math.round(minStock * 1000) / 1000 !== minStock) {
        throw new MarketplaceError('Batas minimum maksimal tiga angka desimal.');
      }
      const reorderQty = enabled
        ? validateQty(input.reorderQty, 'Jumlah pesan tetap', kind)
        : nonNegative(input.reorderQty ?? 0, 'Jumlah pesan tetap', kind === 'produk');
      if (kind === 'materials' && Math.round(reorderQty * 1000) / 1000 !== reorderQty) {
        throw new MarketplaceError('Jumlah pesan tetap maksimal tiga angka desimal.');
      }
      const vendorId = input.defaultVendorId ? docId(input.defaultVendorId) : null;
      const [snapshot, vendorSnap] = await Promise.all([
        tx.get(target),
        vendorId ? tx.get(db.doc(`contacts/${vendorId}`)) : Promise.resolve(null),
      ]);
      if (!snapshot.exists || snapshot.get('business_id') !== businessId || snapshot.get('deletedAt')) {
        throw new MarketplaceError('Barang tidak ditemukan.', 404);
      }
      if (kind === 'materials' && (snapshot.get('product_id') || snapshot.get('archived'))) {
        throw new MarketplaceError('Barang tidak aktif untuk replenishment.', 409);
      }
      if (vendorSnap && (!vendorSnap.exists || vendorSnap.get('business_id') !== businessId || vendorSnap.get('kind') !== 'vendor' || vendorSnap.get('archived'))) {
        throw new MarketplaceError('Pilih vendor aktif milik toko ini.', 403);
      }
      tx.update(target, {
        replenishment_enabled: enabled,
        min_stock: minStock,
        reorder_qty: reorderQty,
        default_vendor_id: vendorId,
        ...(kind === 'materials' ? { updatedAt: now } : { updatedAt: FieldValue.serverTimestamp() }),
      });
      tx.create(db.collection('audit_logs').doc(), {
        ...owner,
        action: 'inventory.replenishment.update',
        target: target.path,
        enabled,
        min_stock: minStock,
        reorder_qty: reorderQty,
        default_vendor_id: vendorId,
      });
      targetId = target.id;
    } else if (input.action === 'purchase') {
      const vendorId = docId(input.vendorId);
      const purchasedAt = jakartaStart(input.purchasedAt);
      if (purchasedAt === null || purchasedAt > now || purchasedAt < FIRST_PURCHASE) {
        throw new MarketplaceError('Tanggal pembelian tidak valid, terlalu lama, atau di masa depan.');
      }
      const reference = text(input.reference ?? '', 'Referensi', 0, 200) || null;
      const source: PurchaseSource = input.source === 'replenishment' ? 'replenishment' : 'manual';
      const parsedLines = parsePurchaseLines(input);

      // Kumpulkan semua referensi baca sebelum menulis (aturan transaksi Firestore).
      const uniqueExistingKeys = [...new Set(
        parsedLines
          .filter((l): l is ParsedExistingPurchaseLine => l.mode === 'existing')
          .map(l => `${l.itemKind}/${l.itemId}`),
      )];
      const [vendorSnap, ...itemSnaps] = await Promise.all([
        tx.get(db.doc(`contacts/${vendorId}`)),
        ...uniqueExistingKeys.map(path => tx.get(db.doc(path))),
      ]);
      if (!vendorSnap.exists || vendorSnap.get('business_id') !== businessId || vendorSnap.get('kind') !== 'vendor' || vendorSnap.get('archived')) {
        throw new MarketplaceError('Pilih vendor aktif milik toko ini.', 403);
      }
      const snapByPath = new Map(uniqueExistingKeys.map((path, idx) => [path, itemSnaps[idx]]));

      const resolvedLines: PurchaseLineItem[] = [];
      let total = 0;

      for (const line of parsedLines) {
        const subtotal = Math.round(line.quantity * line.unitCost);
        if (!Number.isSafeInteger(subtotal) || subtotal <= 0) {
          throw new MarketplaceError('Total pembelian tidak valid.');
        }
        total += subtotal;
        if (line.mode === 'existing') {
          const path = `${line.itemKind}/${line.itemId}`;
          const snap = snapByPath.get(path);
          if (!snap || !snap.exists || snap.get('business_id') !== businessId || snap.get('deletedAt')) {
            throw new MarketplaceError('Pilih barang aktif milik toko ini.', 403);
          }
          if (line.itemKind === 'materials' && (snap.get('product_id') || snap.get('archived'))) {
            throw new MarketplaceError('Barang diarsipkan atau sudah dipindahkan ke katalog produk.', 409);
          }
          resolvedLines.push({
            itemKind: line.itemKind,
            itemId: line.itemId,
            itemName: String(line.itemKind === 'produk' ? snap.get('product_name') : snap.get('name')),
            itemType: line.itemKind === 'produk' ? 'finished_goods' : normalizeItemType(snap.get('item_type')),
            quantity: line.quantity,
            unit: String(snap.get('unit') || 'pcs'),
            unitCost: line.unitCost,
            subtotal,
          });
        } else {
          // Buat barang baru langsung di Inventaris (stok 0 dulu; bertambah saat PO diterima).
          const newMatRef = db.collection('materials').doc();
          tx.create(newMatRef, {
            ...owner,
            updatedAt: now,
            name: line.name,
            item_type: line.itemType,
            unit: line.unit,
            stock: 0,
            unit_cost: line.unitCost,
            selling_price: line.sellingPrice,
            image_url: line.imageUrl,
            archived: false,
            product_id: null,
            min_stock: 0,
            replenishment_enabled: false,
            reorder_qty: 0,
            default_vendor_id: null,
          });
          tx.create(db.collection('audit_logs').doc(), {
            ...owner,
            action: 'inventory.item.create',
            target: newMatRef.path,
            item_type: line.itemType,
            via: 'purchase',
          });
          resolvedLines.push({
            itemKind: 'materials',
            itemId: newMatRef.id,
            itemName: line.name,
            itemType: line.itemType,
            quantity: line.quantity,
            unit: line.unit,
            unitCost: line.unitCost,
            subtotal,
          });
        }
      }

      if (!Number.isSafeInteger(total) || total <= 0) {
        throw new MarketplaceError('Total pembelian tidak valid.');
      }

      const purchase = db.doc(`purchases/${key}`);
      const first = resolvedLines[0];
      tx.create(purchase, {
        ...owner,
        vendorId,
        vendorName: String(vendorSnap.get('name') ?? ''),
        items: resolvedLines,
        total,
        purchasedAt,
        reference,
        source,
        status: 'menunggu',
        // Field ringkasan untuk kompatibilitas pembaca lama
        materialId: first.itemId,
        materialName: purchaseSummaryLabel(resolvedLines),
        quantity: resolvedLines.length === 1 ? first.quantity : resolvedLines.reduce((s, l) => s + l.quantity, 0),
        unit: resolvedLines.length === 1 ? first.unit : 'item',
        unitCost: resolvedLines.length === 1 ? first.unitCost : 0,
      });
      targetId = purchase.id;
    } else if (input.action === 'receive') {
      const purchase = db.doc(`purchases/${docId(input.id)}`);
      const snapshot = await tx.get(purchase);
      if (!snapshot.exists || snapshot.get('business_id') !== businessId) {
        throw new MarketplaceError('Pembelian tidak ditemukan.', 404);
      }
      if (snapshot.get('status') === 'diterima') return { id: purchase.id };
      if (snapshot.get('status') === 'dibatalkan') {
        throw new MarketplaceError('Pembelian sudah dibatalkan.', 409);
      }
      const lines = normalizePurchaseItems(snapshot.data()!);
      const uniquePaths = [...new Set(lines.map(line => `${line.itemKind}/${docId(line.itemId)}`))];
      const itemSnaps = await Promise.all(uniquePaths.map(path => tx.get(db.doc(path))));
      const snapByPath = new Map(uniquePaths.map((path, idx) => [path, itemSnaps[idx]]));

      // Barang Jadi yang dipajang ke katalog setelah PO dibuat: stoknya kini di produk tertaut,
      // jadi barang yang diterima masuk ke sana, bukan ke dokumen materials yang sudah tidak dipakai.
      const linkedPath = new Map<string, string>();
      for (const path of uniquePaths) {
        const record = snapByPath.get(path)!;
        const productId = path.startsWith('materials/') && record.exists ? record.get('product_id') : null;
        if (typeof productId === 'string' && productId) linkedPath.set(path, `produk/${docId(productId)}`);
      }
      const linkedTargets = [...new Set(linkedPath.values())].filter(path => !snapByPath.has(path));
      const linkedSnaps = await Promise.all(linkedTargets.map(path => tx.get(db.doc(path))));
      linkedTargets.forEach((path, idx) => snapByPath.set(path, linkedSnaps[idx]));
      const targetOf = (line: PurchaseLineItem) => {
        const path = `${line.itemKind}/${docId(line.itemId)}`;
        return linkedPath.get(path) ?? path;
      };

      // Lacak saldo berjalan bila barang yang sama muncul di beberapa baris PO.
      const runningStock = new Map<string, number>();
      const targetUpdates = new Map<string, { kind: InventoryRefKind; after: number; unitCost: number; needsCostFill: boolean; hadStarted: boolean }>();

      for (const path of new Set(lines.map(targetOf))) {
        const record = snapByPath.get(path)!;
        if (!record.exists || record.get('business_id') !== businessId) {
          throw new MarketplaceError('Barang pada pembelian tidak ditemukan.', 409);
        }
        const kind: InventoryRefKind = path.startsWith('produk/') ? 'produk' : 'materials';
        const current = Number(record.get(kind === 'produk' ? 'stock_available' : 'stock') ?? 0);
        runningStock.set(path, current);
      }

      lines.forEach((line, index) => {
        const path = targetOf(line);
        const kind: InventoryRefKind = path.startsWith('produk/') ? 'produk' : 'materials';
        const record = snapByPath.get(path)!;
        const before = runningStock.get(path)!;
        const delta = Number(line.quantity);
        if (kind === 'produk' && !Number.isSafeInteger(delta)) {
          throw new MarketplaceError(`${line.itemName} sudah tampil di katalog; jumlah terima harus bilangan bulat. Batalkan PO ini dan buat ulang.`, 409);
        }
        const after = Math.round((before + delta) * 1000) / 1000;
        if (!Number.isFinite(after) || after > 1e12) {
          throw new MarketplaceError('Saldo stok melebihi batas.', 409);
        }
        runningStock.set(path, after);
        targetUpdates.set(path, {
          kind,
          after,
          unitCost: line.unitCost,
          needsCostFill: kind === 'materials' && record.get('unit_cost') == null,
          hadStarted: typeof record.get('inventoryStartedAt') === 'number',
        });
        const moveId = lines.length === 1 ? `purchase_${purchase.id}` : `purchase_${purchase.id}_${index}`;
        tx.create(db.doc(`stock_movements/${moveId}`), {
          ...owner,
          target: path,
          ...(kind === 'produk' ? { productId: path.slice('produk/'.length) } : {}),
          action: 'purchase_received',
          delta,
          before,
          after,
          source_id: purchase.id,
        });
      });

      for (const [path, info] of targetUpdates.entries()) {
        if (info.kind === 'produk') {
          tx.update(db.doc(path), {
            stock_available: info.after,
            ...(info.hadStarted ? {} : { inventoryStartedAt: now }),
          });
        } else {
          tx.update(db.doc(path), {
            stock: info.after,
            ...(info.needsCostFill ? { unit_cost: info.unitCost } : {}),
            updatedAt: now,
          });
        }
      }

      tx.update(purchase, { status: 'diterima', receivedAt: now, receivedBy: session.uid });
      tx.create(db.doc(`ledger_entries/purchase_${purchase.id}`), {
        ...owner,
        direction: 'keluar',
        account: 'persediaan',
        amount: Number(snapshot.get('total')),
        source_type: 'purchase',
        source_id: purchase.id,
        description: purchaseLedgerDescription(lines, (snapshot.get('reference') as string | null) ?? null),
      });
      targetId = purchase.id;
    } else if (input.action === 'cancel_purchase') {
      const purchase = db.doc(`purchases/${docId(input.id)}`);
      const reason = text(input.reason, 'Alasan pembatalan', 5, 300);
      const snapshot = await tx.get(purchase);
      if (!snapshot.exists || snapshot.get('business_id') !== businessId) {
        throw new MarketplaceError('Pembelian tidak ditemukan.', 404);
      }
      if (snapshot.get('status') !== 'menunggu') {
        throw new MarketplaceError('Hanya pembelian berstatus menunggu yang bisa dibatalkan.', 409);
      }
      tx.update(purchase, {
        status: 'dibatalkan',
        cancelledAt: now,
        cancelledBy: session.uid,
        cancelReason: reason,
      });
      tx.create(db.collection('audit_logs').doc(), {
        ...owner,
        action: 'purchase.cancel',
        target: purchase.path,
        reason,
      });
      targetId = purchase.id;
    } else if (input.action === 'create_replenishment_pos') {
      if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 50) {
        throw new MarketplaceError('Pilih minimal satu barang replenishment.');
      }
      const purchasedAt = jakartaStart(input.purchasedAt);
      if (purchasedAt === null || purchasedAt > now || purchasedAt < FIRST_PURCHASE) {
        throw new MarketplaceError('Tanggal pembelian tidak valid, terlalu lama, atau di masa depan.');
      }
      const reference = text(input.reference ?? '', 'Referensi', 0, 200) || null;

      interface ReplReq {
        itemKind: InventoryRefKind;
        itemId: string;
        vendorId: string;
        quantity: number;
        unitCost: number;
      }
      const reqLines: ReplReq[] = input.items.map(raw => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new MarketplaceError('Baris replenishment tidak valid.');
        }
        const row = raw as Record<string, unknown>;
        const itemKind = row.itemKind === 'produk' ? 'produk' : row.itemKind === 'materials' ? 'materials' : null;
        if (!itemKind) throw new MarketplaceError('Jenis barang replenishment tidak valid.');
        return {
          itemKind,
          itemId: docId(row.itemId),
          vendorId: docId(row.vendorId),
          quantity: validateQty(row.quantity, 'Jumlah pesan', itemKind),
          unitCost: positive(row.unitCost, 'Harga satuan', true),
        };
      });

      const uniqueVendorIds = [...new Set(reqLines.map(r => r.vendorId))];
      const uniqueItemPaths = [...new Set(reqLines.map(r => `${r.itemKind}/${r.itemId}`))];
      const [vendorSnaps, itemSnaps] = await Promise.all([
        Promise.all(uniqueVendorIds.map(id => tx.get(db.doc(`contacts/${id}`)))),
        Promise.all(uniqueItemPaths.map(path => tx.get(db.doc(path)))),
      ]);
      const vendorById = new Map(uniqueVendorIds.map((id, idx) => [id, vendorSnaps[idx]]));
      const itemByPath = new Map(uniqueItemPaths.map((path, idx) => [path, itemSnaps[idx]]));

      for (const vid of uniqueVendorIds) {
        const vs = vendorById.get(vid)!;
        if (!vs.exists || vs.get('business_id') !== businessId || vs.get('kind') !== 'vendor' || vs.get('archived')) {
          throw new MarketplaceError('Pilih vendor aktif milik toko ini.', 403);
        }
      }

      const grouped = new Map<string, PurchaseLineItem[]>();
      for (const req of reqLines) {
        const path = `${req.itemKind}/${req.itemId}`;
        const snap = itemByPath.get(path)!;
        if (!snap.exists || snap.get('business_id') !== businessId || snap.get('deletedAt')) {
          throw new MarketplaceError('Barang replenishment tidak ditemukan.', 404);
        }
        if (req.itemKind === 'materials' && (snap.get('product_id') || snap.get('archived'))) {
          throw new MarketplaceError('Barang replenishment tidak aktif.', 409);
        }
        const subtotal = Math.round(req.quantity * req.unitCost);
        if (!Number.isSafeInteger(subtotal) || subtotal <= 0) {
          throw new MarketplaceError('Total pembelian tidak valid.');
        }
        const line: PurchaseLineItem = {
          itemKind: req.itemKind,
          itemId: req.itemId,
          itemName: String(req.itemKind === 'produk' ? snap.get('product_name') : snap.get('name')),
          itemType: req.itemKind === 'produk' ? 'finished_goods' : normalizeItemType(snap.get('item_type')),
          quantity: req.quantity,
          unit: String(snap.get('unit') || 'pcs'),
          unitCost: req.unitCost,
          subtotal,
        };
        const bucket = grouped.get(req.vendorId) ?? [];
        bucket.push(line);
        grouped.set(req.vendorId, bucket);
      }

      const purchaseIds: string[] = [];
      let groupIndex = 0;
      for (const [vid, groupLines] of grouped.entries()) {
        const poId = grouped.size === 1 ? key : `${key}_${groupIndex}`;
        groupIndex++;
        const poTotal = groupLines.reduce((sum, l) => sum + l.subtotal, 0);
        const first = groupLines[0];
        const vendorName = String(vendorById.get(vid)!.get('name') ?? '');
        tx.create(db.doc(`purchases/${poId}`), {
          ...owner,
          vendorId: vid,
          vendorName,
          items: groupLines,
          total: poTotal,
          purchasedAt,
          reference: reference ?? 'Replenishment otomatis',
          source: 'replenishment',
          status: 'menunggu',
          materialId: first.itemId,
          materialName: purchaseSummaryLabel(groupLines),
          quantity: groupLines.length === 1 ? first.quantity : groupLines.reduce((s, l) => s + l.quantity, 0),
          unit: groupLines.length === 1 ? first.unit : 'item',
          unitCost: groupLines.length === 1 ? first.unitCost : 0,
        });
        purchaseIds.push(poId);
      }

      tx.create(db.collection('audit_logs').doc(), {
        ...owner,
        action: 'purchase.replenishment.create',
        target: `bisnis/${businessId}`,
        purchase_ids: purchaseIds,
      });

      targetId = purchaseIds[0];
      extraResult = { purchaseIds };
    } else {
      throw new MarketplaceError('Tindakan inventaris tidak valid.');
    }

    tx.create(operation, { ...owner, fingerprint, targetId, ...extraResult });
    return { id: targetId, ...extraResult };
  });
}
