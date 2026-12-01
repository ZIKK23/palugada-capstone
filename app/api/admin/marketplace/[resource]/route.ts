import { refreshCatalog } from '@/lib/firestore/catalog-version';
import { asRecord, MarketplaceError } from '@/lib/server/marketplace';
import { listDriverListings, moderateReview, ojekMetrics, removeDriverListing, saveDriverListing } from '@/lib/server/platform-marketplace';
import { requireSession } from '@/lib/server/session';

async function handle(request: Request, {params}: {params: Promise<{resource:string}>}) {
  try {
    const session = await requireSession(request,['superadmin']);
    if (session instanceof Response) return session;
    const {resource} = await params;
    const query = new URL(request.url).searchParams;
    if (request.method === 'GET') {
      if (resource === 'ojek') return Response.json({listings:await listDriverListings()});
      if (resource === 'metrics') return Response.json(await ojekMetrics(Number(query.get('days') ?? 30)));
    }
    if (request.method === 'DELETE' && resource === 'ojek') {
      await removeDriverListing(session,query.get('id'));
      refreshCatalog();
      return Response.json({ok:true});
    }
    if (request.method === 'POST' && (resource === 'review' || resource === 'ojek')) {
      const raw = await request.text();
      if (Buffer.byteLength(raw)>8192) throw new MarketplaceError('Ukuran permintaan terlalu besar.',413);
      let data: unknown;
      try { data = JSON.parse(raw); } catch { throw new MarketplaceError('Formulir tidak valid.'); }
      if (resource==='ojek') {
        const saved = await saveDriverListing(session,asRecord(data));
        // Halaman publik /ojek membaca lewat cache katalog; buang supaya perubahan langsung tampil.
        refreshCatalog();
        return Response.json(saved);
      }
      await moderateReview(session,asRecord(data));
      return Response.json({ok:true});
    }
    return Response.json({error:'Permintaan tidak ditemukan.'},{status:404});
  } catch (error) {
    if (error instanceof MarketplaceError) return Response.json({error:error.message},{status:error.status});
    console.error('[admin-marketplace]',error);
    return Response.json({error:'Permintaan belum dapat diproses.'},{status:500});
  }
}

export {handle as GET,handle as POST,handle as DELETE};
