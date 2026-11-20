import { sellerWorkspace } from '@/lib/server/seller-workspace';
async function handle(request: Request, {params}: {params: Promise<{kind: string}>}) {
  return sellerWorkspace(request,(await params).kind);
}
export {handle as GET, handle as POST, handle as PATCH};
