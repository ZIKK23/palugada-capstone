import 'server-only';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { requireSession } from './session';
import { AREAS } from '@/lib/marketplace/areas';
import { generateSlug } from '@/lib/firestore/types';

type Data = Record<string, unknown>;
export class WorkspaceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function text(value: unknown, label: string, max: number, min = 0) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) {
    throw new WorkspaceError(`${label} tidak valid (${min}–${max} karakter).`);
  }
  return value.trim();
}
function number(value: unknown, label: string, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12 || (integer && !Number.isSafeInteger(value))) {
    throw new WorkspaceError(`${label} harus berupa angka nonnegatif${integer ? ' bulat' : ''}.`);
  }
  return value;
}
function image(value: unknown) {
  const result = text(value, 'Gambar', 400000);
  if (result && !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(result)) throw new WorkspaceError('Gunakan gambar WebP, PNG atau JPEG.');
  return result;
}
function phone(value: unknown) {
  const result = text(value, 'WhatsApp', 15, 10);
  if (!/^(08|62)[0-9]{8,13}$/.test(result)) throw new WorkspaceError('Nomor WhatsApp harus diawali 08 atau 62.');
  return result;
}

function lockView(value: unknown): { reason: string; at: number | null } | null {
  if (!value || typeof value !== 'object') return null;
  const lock = value as Data;
  return { reason: typeof lock.reason === 'string' ? lock.reason : '', at: typeof lock.at === 'number' ? lock.at : null };
}

export function validateWorkspaceData(kind: string, input: Data, creating: boolean): Data {
  const allowed = kind === 'settings'
    ? ['business_name','business_phone','business_address','area_name','email','business_logo_url','payment_cash','payment_qris','qris_image_url','fulfillment_pickup','fulfillment_delivery','delivery_fee']
    : kind === 'produk'
      ? ['product_name','product_description','product_price','category_id','thumbnail_url','is_active','min_stock','cost_price','unit', ...(creating ? ['stock_available','from_material_id'] : [])]
      : ['service_name','service_description','minimum_price','maximum_price','price_type','availability_type','is_negotiable','category_id','thumbnail_url','is_active'];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new WorkspaceError('Ada field yang tidak diizinkan. Stok hanya dapat diatur melalui alur stok.');
  const result: Data = {};
  const booleans = ['is_active','payment_cash','payment_qris','fulfillment_pickup','fulfillment_delivery','is_negotiable'];
  for (const [key,value] of Object.entries(input)) {
    if (booleans.includes(key)) {
      if (typeof value !== 'boolean') throw new WorkspaceError(`${key} harus boolean.`);
      result[key] = value;
    } else if (['stock_available','min_stock','cost_price','product_price','minimum_price','maximum_price','delivery_fee'].includes(key)) {
      result[key] = value === null && ['minimum_price','maximum_price'].includes(key) ? null : number(value,key,['stock_available','min_stock','product_price','cost_price','delivery_fee'].includes(key));
    } else if (key.endsWith('image_url') || ['thumbnail_url','business_logo_url'].includes(key)) result[key] = image(value);
    else if (key === 'business_phone') result[key] = phone(value);
    else if (key === 'area_name') {
      if (!AREAS.includes(String(value))) throw new WorkspaceError('Pilih area usaha.');
      result[key] = value;
    } else if (key === 'price_type') {
      if (!['FIXED','STARTING_FROM','RANGE','CONTACT_PROVIDER'].includes(String(value))) throw new WorkspaceError('Tipe harga tidak valid.');
      result[key] = value;
    } else if (key === 'availability_type') {
      if (!['ALWAYS_AVAILABLE','BY_SCHEDULE','BY_REQUEST','TEMPORARILY_UNAVAILABLE'].includes(String(value))) throw new WorkspaceError('Ketersediaan tidak valid.');
      result[key] = value;
    } else if (key === 'unit') {
      result[key] = text(value, 'Satuan', 30, 1);
    } else if (key === 'from_material_id') {
      const matId = text(value, 'ID barang inventaris', 150, 1);
      if (matId.includes('/')) throw new WorkspaceError('ID barang inventaris tidak valid.');
      result[key] = matId;
    } else {
      result[key] = text(value,key,key.endsWith('description') ? 3000 : key === 'business_address' ? 500 : 150, key.endsWith('_name') ? 3 : key === 'business_address' ? 10 : key === 'category_id' ? 1 : 0);
      if (key === 'email' && result[key] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(result[key]))) throw new WorkspaceError('Email usaha tidak valid.');
    }
  }
  return result;
}

export async function sellerWorkspace(request: Request, kind: string) {
  try {
    if (!['produk','jasa','settings'].includes(kind)) return Response.json({error:'Modul tidak ditemukan.'},{status:404});
    const session = await requireSession(request,['seller']);
    if (session instanceof Response) return session;
    const db = adminDb();
    const userRef = db.doc(`users/${session.uid}`);
    const user = await userRef.get();
    const businessId = user.get('business_id');
    if (typeof businessId !== 'string' || !businessId || businessId.includes('/')) throw new WorkspaceError('Toko belum ditautkan.',403);
    const businessRef = db.doc(`bisnis/${businessId}`);
    const business = await businessRef.get();
    if (!business.exists || business.get('owner_uid') !== session.uid) throw new WorkspaceError('Toko bukan milik akun ini.',403);
    if (request.method === 'GET') {
      if (kind === 'settings') return Response.json({business:{id:businessId,...business.data()}});
      // Query tunggal business_id tidak memerlukan composite index. Urutkan di UI.
      const [items, categories, materials] = await Promise.all([
        db.collection(kind).where('business_id','==',businessId).get(),
        db.collection('kategori').where('is_active','==',true).get(),
        kind === 'produk' ? db.collection('materials').where('business_id','==',businessId).get() : Promise.resolve(null),
      ]);
      const finance = kind === 'produk' && items.size
        ? await db.getAll(...items.docs.map(item => item.ref.collection('internal').doc('finance')))
        : [];
      const inventoryFinishedGoods = materials
        ? materials.docs
            .filter(d => d.get('item_type') === 'finished_goods' && !d.get('product_id') && !d.get('archived') && !d.get('deletedAt'))
            .map(d => ({
              id: d.id,
              name: String(d.get('name') ?? ''),
              unit: String(d.get('unit') || 'pcs'),
              stock: Number(d.get('stock') ?? 0),
              unit_cost: typeof d.get('unit_cost') === 'number' ? Number(d.get('unit_cost')) : 0,
              selling_price: typeof d.get('selling_price') === 'number' ? Number(d.get('selling_price')) : 0,
              image_url: typeof d.get('image_url') === 'string' ? String(d.get('image_url')) : '',
              min_stock: Number(d.get('min_stock') ?? 0),
            }))
        : undefined;
      return Response.json({
        items: items.docs.map((item, index) => ({
          ...item.data(),
          ...(kind === 'produk' ? { cost_price: finance[index]?.get('cost_price') ?? item.get('cost_price') ?? 0, unit: String(item.get('unit') || 'pcs') } : {}),
          // Kunci superadmin: seller melihat alasan dan waktunya, tanpa uid superadmin.
          admin_lock: lockView(item.get('admin_lock')),
          id: item.id,
        })),
        categories: categories.docs.filter(d=>d.get('category_type')===(kind==='produk'?'PRODUCT':'SERVICE')).map(d=>({id:d.id,name:d.get('category_name')})),
        ...(inventoryFinishedGoods ? { inventoryFinishedGoods } : {}),
      });
    }
    if(Number(request.headers.get('content-length') ?? 0)>850000) throw new WorkspaceError('Ukuran formulir terlalu besar.',413);
    const raw = await request.text();
    if (Buffer.byteLength(raw,'utf8') > 850000) throw new WorkspaceError('Ukuran formulir terlalu besar.',413);
    let payload;
    try { payload = JSON.parse(raw); } catch { throw new WorkspaceError('JSON tidak valid.'); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new WorkspaceError('Formulir tidak valid.');
    const {id,...fields} = payload as Data;
    const creating = request.method === 'POST' && kind !== 'settings';
    if (!creating && kind !== 'settings' && (typeof id !== 'string' || !id || id.includes('/'))) throw new WorkspaceError('ID tidak valid.');
    const data = validateWorkspaceData(kind,fields,creating);
    const target = kind === 'settings' ? businessRef : creating ? db.collection(kind).doc() : db.doc(`${kind}/${id}`);
    const financeRef = kind === 'produk' ? target.collection('internal').doc('finance') : null;
    await db.runTransaction(async tx=>{
      const fromMaterialId = kind === 'produk' && creating && typeof data.from_material_id === 'string' ? data.from_material_id : null;
      const materialRef = fromMaterialId ? db.doc(`materials/${fromMaterialId}`) : null;
      const [currentUser,currentBusiness,current,materialSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(businessRef),
        tx.get(target),
        materialRef ? tx.get(materialRef) : Promise.resolve(null),
      ]);
      if (currentUser.get('role')!=='seller' || currentUser.get('business_id')!==businessId || currentBusiness.get('owner_uid')!==session.uid) throw new WorkspaceError('Akses toko berubah. Muat ulang halaman.',403);
      if (!creating && !current.exists) throw new WorkspaceError('Data tidak ditemukan.',404);
      if (kind !== 'settings' && !creating && current.get('business_id')!==businessId) throw new WorkspaceError('Data bukan milik toko ini.',403);
      if (materialSnap) {
        if (!materialSnap.exists || materialSnap.get('business_id') !== businessId || materialSnap.get('deletedAt')) {
          throw new WorkspaceError('Barang inventaris tidak ditemukan.', 404);
        }
        if (materialSnap.get('item_type') !== 'finished_goods') {
          throw new WorkspaceError('Hanya Barang Jadi (Finished Goods) yang dapat ditampilkan di katalog produk.', 400);
        }
        if (materialSnap.get('product_id') || materialSnap.get('archived')) {
          throw new WorkspaceError('Barang inventaris ini sudah dipublikasikan atau diarsipkan.', 409);
        }
        const matStock = Number(materialSnap.get('stock') ?? 0);
        if (!Number.isSafeInteger(matStock) || matStock < 0) {
          throw new WorkspaceError('Stok barang jadi harus bilangan bulat sebelum ditampilkan ke katalog. Sesuaikan stok dulu di Inventaris.', 400);
        }
      }
      const lock = kind !== 'settings' && !creating ? lockView(current.get('admin_lock')) : null;
      if (lock && data.is_active === true) throw new WorkspaceError(`Dinonaktifkan superadmin: ${lock.reason}`,409);
      const finance = financeRef ? await tx.get(financeRef) : null;
      const merged = {...(current.data() ?? {}),...data};
      if (kind === 'settings') {
        if (!merged.payment_cash && !merged.payment_qris) throw new WorkspaceError('Aktifkan minimal satu metode pembayaran.');
        if (!merged.fulfillment_pickup && !merged.fulfillment_delivery) throw new WorkspaceError('Aktifkan minimal satu opsi pemenuhan.');
        if (merged.payment_qris && !merged.qris_image_url) throw new WorkspaceError('Gambar QRIS wajib diunggah.');
        if (merged.fulfillment_delivery) number(merged.delivery_fee, 'Ongkir', true);
      } else {
        const nameKey = kind==='produk'?'product_name':'service_name';
        if (typeof merged[nameKey]!=='string' || String(merged[nameKey]).trim().length<3 || !merged.category_id) throw new WorkspaceError('Nama dan kategori wajib diisi.');
        if (kind==='produk' && typeof merged.product_price!=='number') throw new WorkspaceError('Harga wajib diisi.');
        if (kind==='jasa') {
          const priceType=merged.price_type ?? 'CONTACT_PROVIDER';
          if (priceType!=='CONTACT_PROVIDER' && typeof merged.minimum_price!=='number') throw new WorkspaceError('Harga minimum wajib diisi.');
          if (priceType==='RANGE' && (typeof merged.maximum_price!=='number' || Number(merged.maximum_price)<Number(merged.minimum_price))) throw new WorkspaceError('Harga maksimum harus minimal sama dengan minimum.');
        }
        const categoryId=text(merged.category_id,'Kategori',150,1);
        if(categoryId.includes('/')) throw new WorkspaceError('ID kategori tidak valid.');
        const category=await tx.get(db.doc(`kategori/${categoryId}`));
        if (!category.exists || category.get('is_active')!==true || category.get('category_type')!==(kind==='produk'?'PRODUCT':'SERVICE')) throw new WorkspaceError('Kategori tidak sesuai atau nonaktif.');
        data.slug=generateSlug(String(merged[nameKey]));
      }
      const now=FieldValue.serverTimestamp();
      const { cost_price: requestedCost, from_material_id: _linkedMaterialId, ...catalogData } = data;
      void _linkedMaterialId;
      const oldCost = finance?.get('cost_price') ?? current.get('cost_price');
      if (financeRef && (creating || requestedCost !== undefined || current.get('cost_price') !== undefined)) {
        const linkedCost = materialSnap && typeof materialSnap.get('unit_cost') === 'number' ? Number(materialSnap.get('unit_cost')) : 0;
        tx.set(financeRef, { cost_price: requestedCost ?? oldCost ?? linkedCost ?? 0, updatedAt: now });
      }
      if (creating) {
        if (kind === 'produk' && materialSnap && materialRef) {
          const matStock = Number(materialSnap.get('stock') ?? 0);
          const matMin = Math.max(0, Math.round(Number(materialSnap.get('min_stock') ?? 0)));
          const matReorder = Math.max(0, Math.round(Number(materialSnap.get('reorder_qty') ?? 0)));
          const { stock_available: _ignoredStock, ...linkedCatalogData } = catalogData;
          void _ignoredStock;
          tx.create(target, {
            is_active: true,
            ...linkedCatalogData,
            stock_available: matStock,
            stock_reserved: 0,
            min_stock: linkedCatalogData.min_stock ?? matMin,
            unit: linkedCatalogData.unit ?? String(materialSnap.get('unit') || 'pcs'),
            replenishment_enabled: materialSnap.get('replenishment_enabled') === true,
            reorder_qty: matReorder,
            default_vendor_id: (materialSnap.get('default_vendor_id') as string | null) ?? null,
            material_id: materialRef.id,
            inventoryStartedAt: Date.now(),
            business_id: businessId,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          });
          tx.update(materialRef, { product_id: target.id, updatedAt: Date.now() });
        } else {
          tx.create(target,{...(kind==='produk'?{stock_available:0,stock_reserved:0,min_stock:0,unit:'pcs',replenishment_enabled:false,reorder_qty:0,default_vendor_id:null,material_id:null,inventoryStartedAt:Date.now()}:{price_type:'CONTACT_PROVIDER',availability_type:'ALWAYS_AVAILABLE',is_negotiable:false}),is_active:true,...catalogData,business_id:businessId,createdAt:now,updatedAt:now,deletedAt:null});
          if (kind === 'produk' && Number(catalogData.stock_available) > 0) {
            tx.create(db.collection('stock_movements').doc(),{
              business_id:businessId,actor_uid:session.uid,target:target.path,productId:target.id,
              action:'initial',delta:catalogData.stock_available,before:0,after:catalogData.stock_available,createdAt:Date.now(),
            });
          }
        }
      } else {
        tx.update(target, {
          ...catalogData,
          ...(financeRef && current.get('cost_price') !== undefined ? { cost_price: FieldValue.delete() } : {}),
          updatedAt: now,
        });
      }
      const auditValue=(key:string,value:unknown)=>['thumbnail_url','business_logo_url','qris_image_url'].includes(key)?{present:Boolean(value),characters:typeof value==='string'?value.length:0}:value ?? null;
      tx.create(db.collection('audit_logs').doc(),{action:`seller.${kind}.${creating?'create':'update'}`,actor_uid:session.uid,business_id:businessId,target:target.path,changed_fields:Object.keys(data),before:Object.fromEntries(Object.keys(data).map(k=>[k,auditValue(k,k==='cost_price'?oldCost:current.get(k))])),after:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,auditValue(k,v)])),createdAt:now});
    });
    return Response.json({ok:true,id:target.id},{status:creating?201:200});
  } catch(error) {
    if (error instanceof WorkspaceError) return Response.json({error:error.message},{status:error.status});
    console.error('[seller-workspace]',error);
    return Response.json({error:'Data toko belum dapat diproses.'},{status:500});
  }
}
