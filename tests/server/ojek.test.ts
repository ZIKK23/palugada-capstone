import { expect, it } from 'vitest';
import { driverChatLink, exampleDriver } from '@/lib/marketplace/ojek';

it('opens a prefilled chat for an active contact and keeps the demo untargeted',()=>{
  const driver = {...exampleDriver,demo:false,name:'Pengemudi Uji',phone:'0812-3456-7890'};
  const link = new URL(driverChatLink(driver)!);
  expect(link.origin).toBe('https://wa.me');
  expect(link.pathname).toBe('/6281234567890');
  expect(link.searchParams.get('text')).toContain('Titik jemput saya');
  expect(driverChatLink(exampleDriver)).toBeNull();
  expect(driverChatLink({...driver,active:false})).toBeNull();
});
