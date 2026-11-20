import { catalogCollections, exchangeFirestore, FirestoreError, type Clause, type FirestoreRequest, type Transform, type WireDocument, type WireValue } from './wire';

export const db = 'palugada';
type Database = typeof db;
type Ref = {scope:string;id:string};
type Query = {scope:string; clauses:Clause[]};
export type Unsubscribe = () => void;
export class Timestamp {
  constructor(private readonly value:string) {}
  toDate() { return new Date(this.value); }
}

function encode(value: unknown): WireValue {
  if (value===null) return {nullValue:null};
  if (typeof value==='string') return {stringValue:value};
  if (typeof value==='boolean') return {booleanValue:value};
  if (typeof value==='number' && Number.isFinite(value)) return Number.isSafeInteger(value) ? {integerValue:String(value)} : {doubleValue:value};
  if (value instanceof Date) return {timestampValue:value.toISOString()};
  if (Array.isArray(value)) return {arrayValue:{values:value.map(encode)}};
  if (value && typeof value==='object') return {mapValue:{fields:encodeFields(value)}};
  throw new Error('Tipe data tidak didukung.');
}

function encodeFields(value: object): Record<string,WireValue> {
  return Object.fromEntries(Object.entries(value).filter(([,item])=>item!==undefined).map(([key,item])=>[key,encode(item)]));
}

function decode(value: WireValue): unknown {
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return new Timestamp(value.timestampValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields ?? {});
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decode);
  if ('geoPointValue' in value) return value.geoPointValue;
  if ('referenceValue' in value) return value.referenceValue;
  return value.bytesValue;
}
const decodeFields = (fields: Record<string,WireValue>) =>
  Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,decode(value)]));

async function exchange(input: FirestoreRequest) {
  if (typeof window==='undefined') {
    if (!catalogCollections.has(input.collection) || (input.operation!=='get' && input.operation!=='query')) throw new FirestoreError(403);
    return exchangeFirestore(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',input);
  }
  const response = await fetch('/api/catalog/data',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),cache:'no-store',
  });
  if (!response.ok) throw new FirestoreError(response.status);
  return response.json() as ReturnType<typeof exchangeFirestore>;
}

export const collection = (_db:Database,scope:string):Query => ({scope,clauses:[]});
export const doc = (_db:Database,scope:string,id:string):Ref => ({scope,id});
export const where = (field:string,_op:'==',value:unknown):Clause => ({kind:'where',field,value:encode(value)});
export const orderBy = (field:string,direction:'asc'|'desc'='asc'):Clause => ({kind:'order',field,direction});
export const limit = (count:number):Clause => ({kind:'limit',count});
export const query = (ref:Query,...clauses:Clause[]):Query => ({scope:ref.scope,clauses});

function snapshot<T extends WireDocument|null>(wire:T,id:string) {
  const fields=wire ? decodeFields(wire.fields ?? {}) : undefined;
  return { id,exists:():boolean=>wire!==null,data:()=>fields as T extends null ? undefined : Record<string,unknown> };
}

export async function getDoc(ref:Ref) {
  const result = await exchange({operation:'get',collection:ref.scope,id:ref.id});
  return snapshot(result.document ?? null,ref.id);
}
export async function getDocs(ref:Query) {
  const result = await exchange({operation:'query',collection:ref.scope,clauses:ref.clauses});
  const docs = (result.documents ?? []).map(item=>snapshot(item,item.name.split('/').at(-1) ?? ''));
  return {docs,empty:docs.length===0, size:docs.length};
}

const transforms = new WeakMap<object,Omit<Extract<Transform,{setToServerValue:'REQUEST_TIME'}>,'fieldPath'> | {increment:WireValue}>();
export function serverTimestamp() { const marker={}; transforms.set(marker,{setToServerValue:'REQUEST_TIME'}); return marker; }
export function increment(value:number) { const marker={}; transforms.set(marker,{increment:encode(value)}); return marker; }

async function write(ref:Ref,data:object,mode:'set'|'merge'|'update'|'create') {
  const pending:Transform[] = [];
  function collect(input: object,prefix=''): Record<string,WireValue> {
    const entries: [string,WireValue][] = [];
    for (const [key,value] of Object.entries(input)) {
      if (value===undefined) continue;
      const fieldPath = prefix+key;
      const transform = value && typeof value==='object' ? transforms.get(value) : undefined;
      if (transform) pending.push({fieldPath,...transform});
      else if (value && Object.getPrototypeOf(value)===Object.prototype) {
        entries.push([key,{mapValue:{fields:collect(value,fieldPath+'.')}}]);
      } else entries.push([key,encode(value)]);
    }
    return Object.fromEntries(entries);
  }
  const fields = collect(data);
  await exchange({operation:'write',collection:ref.scope,id:ref.id,fields,transforms:pending,mode});
}
export const setDoc=(ref:Ref,data:object,options?:{merge:boolean})=>write(ref,data,options?.merge?'merge':'set');
export const updateDoc=(ref:Ref,data:object)=>write(ref,data,'update');
export async function deleteDoc(ref:Ref) { await exchange({operation:'delete',collection:ref.scope,id:ref.id}); }
export async function addDoc(ref:Query,data:object) {
  const id=globalThis.crypto.randomUUID();
  await write({scope:ref.scope,id},data,'create');
  return {id};
}

export function onSnapshot(ref:Query,callback:(result:Awaited<ReturnType<typeof getDocs>>)=>void,onError?:(error:Error)=>void):Unsubscribe {
  let active=true;
  let timer:ReturnType<typeof setTimeout>|undefined;
  async function poll() {
    try {
      const result=await getDocs(ref);
      if(active) callback(result);
    } catch(error) {
      if(active) onError?.(error instanceof Error?error:new Error('Firebase tidak tersedia.'));
    } finally {
      if(active) timer=setTimeout(poll,60_000);
    }
  }
  void poll();
  return ()=>{active=false; clearTimeout(timer);};
}
