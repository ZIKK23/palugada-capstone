import {describe,it,expect} from 'vitest';
import {validateWorkspaceData} from '@/lib/server/seller-workspace';
describe('seller input boundary',()=>{
 it('rejects ownership and decision fields',()=>{
  for(const input of [{business_id:'other'},{owner_uid:'other'},{role:'superadmin'},{createdAt:1}])expect(()=>validateWorkspaceData('produk',input,true)).toThrow();
 });
 it('accepts initial stock but forbids reserved stock and later stock changes',()=>{
  expect(validateWorkspaceData('produk',{stock_available:12},true)).toEqual({stock_available:12});
  expect(()=>validateWorkspaceData('produk',{stock_available:12},false)).toThrow();
  expect(()=>validateWorkspaceData('produk',{stock_reserved:12},true)).toThrow();
 });
 it('rejects negative, infinite and fractional stock values',()=>{
  for(const value of [-1,Infinity,NaN,1.5,'2'])expect(()=>validateWorkspaceData('produk',{stock_available:value},true)).toThrow();
 });
 it('validates phone, email and booleans',()=>{
  expect(()=>validateWorkspaceData('settings',{business_phone:'01234'},false)).toThrow();
  expect(()=>validateWorkspaceData('settings',{email:'invalid'},false)).toThrow();
  expect(()=>validateWorkspaceData('settings',{payment_cash:'true'},false)).toThrow();
  expect(validateWorkspaceData('settings',{business_phone:'081234567890',payment_cash:true},false)).toMatchObject({payment_cash:true});
 });
 it('rejects URL schemes and oversized images',()=>{
  for(const value of ['javascript:alert(1)','https://unknown/image.png','x'.repeat(400001)])expect(()=>validateWorkspaceData('settings',{qris_image_url:value},false)).toThrow();
  expect(validateWorkspaceData('settings',{qris_image_url:'data:image/png;base64,YQ=='},false)).toMatchObject({qris_image_url:'data:image/png;base64,YQ=='});
 });
 it('validates service enum values',()=>{
  expect(()=>validateWorkspaceData('jasa',{price_type:'UNKNOWN'},true)).toThrow();
  expect(()=>validateWorkspaceData('jasa',{availability_type:'UNKNOWN'},true)).toThrow();
  expect(validateWorkspaceData('jasa',{price_type:'CONTACT_PROVIDER'},true)).toEqual({price_type:'CONTACT_PROVIDER'});
 });
});
