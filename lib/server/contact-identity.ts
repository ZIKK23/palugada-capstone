import { createHash } from 'node:crypto';

export function normalizedPhone(value: unknown) {
  if (typeof value !== 'string') return '';
  const clean = value.trim().replace(/^[+]/,'').replace(/[\s()-]/g,'').replace(/^08/,'628');
  return /^62[0-9]{8,13}$/.test(clean) ? clean : '';
}

export function contactKey(shop: string, kind: string, identity: string) {
  return createHash('sha256').update(JSON.stringify([shop,kind,identity])).digest('hex');
}
