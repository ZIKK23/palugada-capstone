import { createHash, timingSafeEqual } from 'node:crypto';
import { expireOverdueOrders } from '@/lib/server/orders';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get('authorization');
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!secret || !authorization || !timingSafeEqual(digest(authorization),digest(`Bearer ${secret}`))) {
    return Response.json({ error:'Akses ditolak.' },{ status:401 });
  }
  return Response.json(await expireOverdueOrders());
}
