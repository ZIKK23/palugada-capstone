import { createHash, timingSafeEqual } from 'node:crypto';
import { expireOverdueOrders } from '@/lib/server/orders';
import { pruneAnalyticsEvents } from '@/lib/server/analytics-retention';
import { prepareAdmin } from '@/lib/server/admin';
import { managedSecret } from '@/lib/edge/secrets';

export async function GET(request: Request) {
  const secret = await managedSecret('CRON_SECRET').catch(()=>null);
  const authorization = request.headers.get('authorization');
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!secret || !authorization || !timingSafeEqual(digest(authorization),digest(`Bearer ${secret}`))) {
    return Response.json({ error:'Akses ditolak.' },{ status:401 });
  }
  try {
    await prepareAdmin();
    const [orders, analytics] = await Promise.all([expireOverdueOrders(), pruneAnalyticsEvents()]);
    return Response.json({ ...orders, analytics }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({error:'Pemrosesan pesanan belum tersedia.'},{status:503});
  }
}
