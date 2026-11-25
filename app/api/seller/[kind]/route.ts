import { refreshCatalog } from '@/lib/firestore/catalog-version';
import { sellerWorkspace } from '@/lib/server/seller-workspace';
async function handle(request: Request, {params}: {params: Promise<{kind: string}>}) {
  const response = await sellerWorkspace(request,(await params).kind);
  if (request.method !== 'GET' && response.ok) refreshCatalog();
  return response;
}
export {handle as GET, handle as POST, handle as PATCH};
