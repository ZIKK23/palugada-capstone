import { refreshCatalog } from '@/lib/firestore/catalog-version';
import { requireSession } from '@/lib/server/session';
import { asRecord, cartOverview, checkout, listAddresses, MarketplaceError, previewCheckout, removeAddress, saveAddress, setCartItem } from '@/lib/server/marketplace';
import { buyerOrderUpdates, listOrders, orderDetail, updateOrder } from '@/lib/server/orders';
import { listPromotions, savePromotion } from '@/lib/server/seller-promotions';
import { listContacts, saveContact } from '@/lib/server/seller-contacts';
import { inventoryOverview, mutateInventory } from '@/lib/server/inventory';
import { addExpense, reverseExpense, sellerFinances, sellerSummary } from '@/lib/server/finances';

async function handle(request: Request, {params}: {params: Promise<{resource: string}>}) {
  try {
    const {resource} = await params;
    const seller = resource.startsWith('seller-');
    const session = await requireSession(request,seller ? ['seller'] : ['pelanggan','seller']);
    if (session instanceof Response) return session;
    const id = new URL(request.url).searchParams.get('id');
    if (request.method === 'GET') {
      if (resource === 'order-updates') return Response.json(await buyerOrderUpdates(session.uid), { headers: { 'Cache-Control': 'private, no-store' } });
      if (resource === 'cart') return Response.json(await cartOverview(session.uid));
      if (resource === 'addresses') return Response.json({ addresses: await listAddresses(session.uid) });
      if (resource === 'seller-promos') return Response.json(await listPromotions(session));
      if (resource === 'seller-contacts') return Response.json(await listContacts(session,id));
      if (resource === 'seller-inventory') return Response.json(await inventoryOverview(session,new URL(request.url).searchParams.get('days')));
      if (resource === 'seller-finances') return Response.json(await sellerFinances(session,new URL(request.url).searchParams));
      if (resource === 'seller-summary') return Response.json(await sellerSummary(session,new URL(request.url).searchParams));
      if (resource === 'orders' || resource === 'seller-orders') {
        return Response.json(id ? await orderDetail(session,id,seller) : { orders: await listOrders(session,seller,new URL(request.url).searchParams.get('status')) });
      }
    }
    if (request.method === 'DELETE' && resource === 'addresses') {
      await removeAddress(session.uid,id);
      return Response.json({ ok: true });
    }
    if (request.method === 'POST' || request.method === 'PATCH') {
      const limit = resource === 'seller-inventory' ? 850000 : 450000;
      if (Number(request.headers.get('content-length') ?? 0) > limit) throw new MarketplaceError('Ukuran formulir terlalu besar.',413);
      const raw = await request.text();
      if (Buffer.byteLength(raw,'utf8') > limit) throw new MarketplaceError('Ukuran formulir terlalu besar.',413);
      let data: unknown;
      try { data = JSON.parse(raw); } catch { throw new MarketplaceError('Formulir tidak valid.'); }
      const body = asRecord(data);
      if (resource === 'seller-promos') return Response.json(await savePromotion(session,body));
      if (resource === 'seller-contacts') return Response.json(await saveContact(session,body));
      if (resource === 'seller-inventory') {
        const result = await mutateInventory(session,body);
        refreshCatalog();
        return Response.json(result);
      }
      if (resource === 'seller-finances') return Response.json(await (body.action === 'reverse' ? reverseExpense : addExpense)(session,body));
      if (resource === 'cart') {
        await setCartItem(session.uid,body.productId,body.quantity,request.method === 'POST');
        return Response.json({ ok: true });
      }
      if (resource === 'addresses') return Response.json(await saveAddress(session.uid,body));
      if (resource === 'checkout-preview' && request.method === 'POST') return Response.json(await previewCheckout(session.uid,body));
      if (resource === 'checkout' && request.method === 'POST') return Response.json(await checkout(session.uid,body),{ status: 201 });
      if ((resource === 'orders' || resource === 'seller-orders') && request.method === 'PATCH') {
        return Response.json(await updateOrder(session,id,body,seller));
      }
    }
    return Response.json({error:'Permintaan tidak tersedia.'},{status:404});
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({error:error.message},{status:error.status});
    console.error('[marketplace]',error);
    return Response.json({error:'Permintaan belum dapat diproses.'},{status:500});
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
