'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { accountFetch, passwordReset } from '@/lib/account/client';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import { AREAS } from '@/lib/marketplace/areas';
import ShopSummary from './ShopSummary';
import styles from './toko.module.css';

type Kind='produk'|'jasa'|'settings';
type Tab='ringkasan'|Kind;
type Value=string|number|boolean;
type Form=Record<string,Value>;
interface Item {id:string; [key:string]:unknown}
interface Category {id:string;name:string}
const defaults:Record<Kind,Form>={
  produk:{product_name:'',product_description:'',product_price:0,category_id:'',thumbnail_url:'',is_active:true,stock_available:0,min_stock:0,cost_price:0},
  jasa:{service_name:'',service_description:'',minimum_price:0,maximum_price:0,price_type:'CONTACT_PROVIDER',availability_type:'ALWAYS_AVAILABLE',is_negotiable:false,category_id:'',thumbnail_url:'',is_active:true},
  settings:{business_name:'',business_phone:'',business_address:'',area_name:'',email:'',business_logo_url:'',payment_cash:true,payment_qris:false,qris_image_url:'',fulfillment_pickup:true,fulfillment_delivery:false,delivery_fee:0},
};
const labels:Record<string,string>={product_name:'Nama produk',product_description:'Deskripsi produk',product_price:'Harga jual (Rp)',category_id:'Kategori',thumbnail_url:'Foto',is_active:'Tampilkan di katalog',stock_available:'Stok awal',min_stock:'Batas stok minimum',cost_price:'Harga modal (Rp)',service_name:'Nama jasa',service_description:'Deskripsi jasa',minimum_price:'Harga / minimum (Rp)',maximum_price:'Harga maksimum (Rp)',price_type:'Tipe harga',availability_type:'Ketersediaan',is_negotiable:'Dapat dinegosiasikan',business_name:'Nama usaha',business_phone:'WhatsApp usaha',business_address:'Alamat usaha',area_name:'Area usaha',email:'Email usaha',business_logo_url:'Logo usaha',payment_cash:'Pembayaran tunai',payment_qris:'Pembayaran QRIS',qris_image_url:'Gambar QRIS',fulfillment_pickup:'Ambil di toko',fulfillment_delivery:'Diantar',delivery_fee:'Ongkir tetap (Rp)'};
const choices:Record<string,Record<string,string>>={price_type:{CONTACT_PROVIDER:'Hubungi penyedia',FIXED:'Tetap',STARTING_FROM:'Mulai dari',RANGE:'Rentang'},availability_type:{ALWAYS_AVAILABLE:'Selalu tersedia',BY_SCHEDULE:'Sesuai jadwal',BY_REQUEST:'Sesuai permintaan',TEMPORARILY_UNAVAILABLE:'Sementara tidak tersedia'}};
const tabs:Record<Tab,string>={ringkasan:'Ringkasan',produk:'Produk',jasa:'Jasa',settings:'Setting Toko'};
async function api(kind:Kind,method='GET',body?:Record<string,unknown>){
  const response=await accountFetch(`/api/seller/${kind}`,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const result=await response.json();if(!response.ok) throw new Error(result.error||'Permintaan gagal.');return result;
}
export default function TokoSayaPage(){
  const [tab,setTab]=useState<Tab>('ringkasan');const kind:Kind=tab==='ringkasan'?'produk':tab;const [form,setForm]=useState<Form>({...defaults.produk});
  const [items,setItems]=useState<Item[]>([]);const [categories,setCategories]=useState<Category[]>([]);
  const [editing,setEditing]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');const [message,setMessage]=useState('');const [reload,setReload]=useState(0);
  const resetForm=(next:Kind=kind)=>{setLoading(true);setError('');setEditing(null);setForm({...defaults[next]});};
  const openTab=(next:Tab)=>{if(next===tab)return;resetForm(next==='ringkasan'?'produk':next);setTab(next);setMessage('');};
  useEffect(()=>{if(tab==='ringkasan')return;let active=true;
    api(kind).then(data=>{if(!active)return;if(kind==='settings'){
      const next={...defaults.settings};for(const key of Object.keys(next))if(data.business[key]!=null)next[key]=data.business[key];if(!AREAS.includes(String(next.area_name)))next.area_name='';setForm(next);
    }else{setItems(data.items);setCategories(data.categories);}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[tab,kind,reload]);
  const change=(key:string,value:Value)=>setForm(current=>({...current,[key]:value}));
  function edit(item:Item){const next={...defaults[kind]};for(const key of Object.keys(next))if(item[key]!=null)next[key]=item[key] as Value;setForm(next);setEditing(item.id);setMessage('');}
  async function upload(key:string,file?:File){if(!file)return;setBusy(true);setError('');try{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw new Error('Pilih PNG/JPEG/WebP maksimal 5 MB.');
    let value:string;
    if(key==='qris_image_url'){
      if(file.size>280000)throw new Error('QRIS maksimal 280 KB; gambar disimpan utuh agar tetap terbaca.');
      value=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(new Error('Gambar gagal dibaca.'));r.readAsDataURL(file);});
    }else value=await compressToWebPBase64(file,800,.6);
    if(value.length>400000)throw new Error('Gambar terlalu besar setelah kompresi.');change(key,value);
  }catch(e){setError(e instanceof Error?e.message:'Gagal memproses gambar.');}finally{setBusy(false);}}
  async function save(event:FormEvent){event.preventDefault();setBusy(true);setError('');setMessage('');try{
    const body:Record<string,unknown>={...form};if(editing){body.id=editing;delete body.stock_available;}
    await api(kind,kind==='settings'||editing?'PATCH':'POST',body);setMessage('Perubahan berhasil disimpan.');resetForm();setReload(n=>n+1);
  }catch(e){setError(e instanceof Error?e.message:'Gagal menyimpan.');}finally{setBusy(false);}}
  async function resetPassword(){setError('');try{await passwordReset();setMessage('Tautan reset password dikirim ke email akun Anda.');}catch(e){setError(e instanceof Error?e.message:'Gagal mengirim tautan.');}}
  return <main className={styles.workspace}>
    <header className={styles.workspaceHead}><h1 className={styles.title}>Toko Saya</h1><div className={styles.actions}><Link href="/toko/penjualan" className={styles.ghostBtn}>Penjualan</Link><Link href="/toko/promo" className={styles.ghostBtn}>Promo</Link><Link href="/toko/kontak" className={styles.ghostBtn}>Kontak</Link><Link href="/toko/inventaris" className={styles.ghostBtn}>Inventaris</Link><Link href="/toko/keuangan" className={styles.ghostBtn}>Keuangan</Link><Link href="/" className={styles.ghostBtn}>Beranda</Link></div></header>
    <nav className={styles.tabs} aria-label="Navigasi toko">{(Object.keys(tabs) as Tab[]).map(item=><button type="button" aria-pressed={tab===item} disabled={busy} key={item} onClick={()=>openTab(item)}>{tabs[item]}</button>)}</nav>
    {error&&<p role="alert" className={styles.notice}>{error} <button onClick={()=>{resetForm();setReload(n=>n+1);}}>Muat ulang</button></p>}{message&&<p role="status" className={styles.notice}>{message}</p>}
    {tab==='ringkasan'?<ShopSummary onOpenProducts={()=>openTab('produk')}/>:loading?<p role="status">Memuat toko…</p>:<div className={styles.columns}>
      {kind!=='settings'&&<section className={styles.panel} aria-label="Daftar data"><button className={styles.primaryBtn} disabled={busy} onClick={()=>{setEditing(null);setForm({...defaults[kind]});}}>Tambah {kind}</button>{!items.length&&<p>Belum ada {kind}.</p>}{items.map(item=><article className={styles.listItem} key={item.id}><div><strong>{String(item[kind==='produk'?'product_name':'service_name'])}</strong><p>{item.is_active?'Aktif':'Nonaktif'}{kind==='produk'?` · Stok: ${Number(item.stock_available??0)}`:''}</p></div><button className={styles.ghostBtn} disabled={busy} onClick={()=>edit(item)}>Edit</button></article>)}</section>}
      <form className={styles.panel} onSubmit={save}><h2>{kind==='settings'?'Setting Toko':`${editing?'Edit':'Tambah'} ${kind}`}</h2><fieldset className={styles.fields} disabled={busy}>
        {Object.entries(form).map(([key,value])=>{
          if(key==='qris_image_url'&&!form.payment_qris)return null;
          if(key==='delivery_fee'&&!form.fulfillment_delivery)return null;
          if(key==='stock_available'&&editing)return <p key={key}>Stok tersedia: {Number(value)}. Penyesuaian melalui modul inventaris.</p>;
          if(typeof value==='boolean')return <label key={key} className={styles.check}><input type="checkbox" checked={value} onChange={e=>change(key,e.target.checked)}/>{labels[key]}</label>;
          if(['thumbnail_url','business_logo_url','qris_image_url'].includes(key))return <label className={styles.field} key={key}>{labels[key]}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>void upload(key,e.target.files?.[0])}/>{value&&<Image className={styles.preview} src={String(value)} width={160} height={160} unoptimized alt={labels[key]}/>}<button type="button" className={styles.ghostBtn} onClick={()=>change(key,'')}>Hapus gambar</button></label>;
          if(key==='area_name')return <label className={styles.field} key={key}>{labels[key]}<select required value={String(value)} onChange={e=>change(key,e.target.value)}><option value="">Pilih area</option>{AREAS.map(area=><option key={area}>{area}</option>)}</select></label>;
          if(key==='category_id'||choices[key])return <label className={styles.field} key={key}>{labels[key]}<select required value={String(value)} onChange={e=>change(key,e.target.value)}>{key==='category_id'?<><option value="">Pilih kategori</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</>:Object.entries(choices[key]).map(([v,label])=><option value={v} key={v}>{label}</option>)}</select></label>;
          if(key.endsWith('description')||key==='business_address')return <label className={styles.field} key={key}>{labels[key]}<textarea maxLength={key==='business_address'?500:3000} value={String(value)} onChange={e=>change(key,e.target.value)}/></label>;
          return <label key={key} className={styles.field}>{labels[key]}<input type={typeof value==='number'?'number':key==='email'?'email':'text'} min={typeof value==='number'?0:undefined} step={['stock_available','min_stock','product_price','delivery_fee'].includes(key)?1:'any'} value={String(value)} onChange={e=>change(key,typeof value==='number'?Number(e.target.value):e.target.value)}/></label>;
        })}<button className={styles.primaryBtn} type="submit">{busy?'Memproses…':'Simpan'}</button>
      </fieldset>{kind==='settings'&&<button type="button" className={styles.ghostBtn} onClick={()=>void resetPassword()}>Kirim tautan reset password akun</button>}</form>
    </div>}
  </main>;
}
