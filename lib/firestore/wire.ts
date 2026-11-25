import { emulatorHost } from '@/lib/firebase-emulator';

export type WireValue =
  | {nullValue:null} | {stringValue:string} | {integerValue:string} | {doubleValue:number}
  | {booleanValue:boolean} | {timestampValue:string} | {referenceValue:string}
  | {geoPointValue:{latitude:number;longitude:number}} | {bytesValue:string}
  | {arrayValue:{values?:WireValue[]}} | {mapValue:{fields?:Record<string,WireValue>}};
export interface WireDocument { name: string; fields?: Record<string,WireValue> }
export type Clause =
  | { kind:'where'; field:string; op?:'=='|'>='; value:WireValue }
  | { kind:'order'; field:string; direction:'asc'|'desc' }
  | { kind:'limit'; count:number };
export type Transform =
  | { fieldPath:string; setToServerValue:'REQUEST_TIME' }
  | { fieldPath:string; increment:WireValue };
export type FirestoreRequest =
  | { operation:'get'; collection:string; id:string }
  | { operation:'query'; collection:string; clauses:Clause[] }
  | { operation:'delete'; collection:string; id:string }
  | { operation:'write'; collection:string; id:string; fields:Record<string,WireValue>; transforms:Transform[];
      mode:'set'|'merge'|'update'|'create' };

export const catalogCollections = new Set(['produk','jasa','bisnis','kategori','ojek','ulasan']);
const allowedCollections = new Set([...catalogCollections,'users','analytics_events','seller_applications']);
const validField = (value: unknown) => typeof value==='string' && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(value);

export class FirestoreError extends Error {
  constructor(public status:number) { super(status===403 ? 'Akses Firebase ditolak.' : 'Data Firebase belum dapat diproses.'); }
}

export async function exchangeFirestore(project: string, input: FirestoreRequest, token?: string) {
  if (!/^[a-z][a-z0-9-]{4,39}$/.test(project) || !allowedCollections.has(input.collection)) throw new FirestoreError(400);
  const method = input.operation;
  if (!['get','query','write','delete'].includes(method)) throw new FirestoreError(400);
  if (!token && !catalogCollections.has(input.collection)
    && !(input.collection==='analytics_events' && input.operation==='write' && input.mode==='create')) throw new FirestoreError(401);
  if (!token && input.operation!=='get' && input.operation!=='query'
    && !(input.collection==='analytics_events' && input.operation==='write' && input.mode==='create')) throw new FirestoreError(401);
  const name = `projects/${project}/databases/(default)/documents`;
  const local = project==='demo-palugada' ? emulatorHost('FIRESTORE_EMULATOR_HOST') : undefined;
  const endpoint = `${local ? 'http://'+local : 'https://firestore.googleapis.com'}/v1/${name}`;
  const headers: Record<string,string> = {'Content-Type':'application/json'};
  if (token) headers.Authorization = `Bearer ${token}`;
  const send = (suffix:string, body?:unknown) => fetch(endpoint+suffix,{
    method:body===undefined?'GET':'POST',headers, ...(body===undefined?{}:{body:JSON.stringify(body)}),
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12_000),
  });
  let response: Response;
  if (input.operation==='query') {
    if (!Array.isArray(input.clauses) || input.clauses.length>10) throw new FirestoreError(400);
    const filters = [];
    const order = [];
    let max: number | undefined;
    for (const clause of input.clauses) {
      if (clause.kind==='limit') {
        if (!Number.isInteger(clause.count) || clause.count<1 || clause.count>1000) throw new FirestoreError(400);
        max = clause.count;
        continue;
      }
      if (!validField(clause.field)) throw new FirestoreError(400);
      if (clause.kind==='where') {
        const op = clause.op ?? '==';
        if (op!=='==' && op!=='>=') throw new FirestoreError(400);
        filters.push({fieldFilter:{field:{fieldPath:clause.field},op:op==='>=' ? 'GREATER_THAN_OR_EQUAL' : 'EQUAL',value:clause.value}});
      }
      else if (clause.kind==='order' && ['asc','desc'].includes(clause.direction)) {
        order.push({field:{fieldPath:clause.field},direction:clause.direction==='desc'?'DESCENDING':'ASCENDING'});
      } else throw new FirestoreError(400);
    }
    const filter = filters.length>1 ? {compositeFilter:{op:'AND',filters}} : filters[0];
    response = await send(':runQuery',{structuredQuery:{
      from:[{collectionId:input.collection}], ...(max ? {limit:max} : {}),
      ...(filter ? {where:filter}:{}), ...(order.length ? {orderBy:order}:{}),
    }});
    if (!response.ok) throw new FirestoreError(response.status);
    const rows = await response.json() as {document?:WireDocument}[];
    return {documents:rows.flatMap(row=>row.document?[row.document]:[])};
  }
  if (typeof input.id!=='string' || !/^[^/\\\u0000-\u001f]{1,150}$/.test(input.id) || /^[.]+$/.test(input.id) || /^__.*__$/.test(input.id)) {
    throw new FirestoreError(400);
  }
  if (input.operation==='get') {
    response = await send(`/${input.collection}/${encodeURIComponent(input.id)}`);
    if (response.status===404) return {document:null};
    if (!response.ok) throw new FirestoreError(response.status);
    return {document:await response.json() as WireDocument};
  }
  const documentName = `${name}/${input.collection}/${input.id}`;
  if (input.operation==='delete') response = await send(':commit',{writes:[{delete:documentName}]});
  else {
    if (!['set','merge','update','create'].includes(input.mode) || !input.fields || typeof input.fields!=='object'
      || Array.isArray(input.fields) || !Array.isArray(input.transforms)) throw new FirestoreError(400);
    const paths = Object.keys(input.fields);
    if (paths.length>100 || paths.some(value=>!validField(value)) || input.transforms.length>20
      || input.transforms.some(item=>!item || typeof item.fieldPath!=='string'
        || item.fieldPath.split('.').length>10 || item.fieldPath.split('.').some(segment=>!validField(segment))
        || ('setToServerValue' in item ? item.setToServerValue!=='REQUEST_TIME' : !('increment' in item)))) throw new FirestoreError(400);
    response = await send(':commit',{writes:[{
      update:{name:documentName,fields:input.fields},
      ...(input.mode==='merge' || input.mode==='update' ? {updateMask:{fieldPaths:paths}}:{}),
      ...(input.mode==='create' || input.mode==='update' ? {currentDocument:{exists:input.mode==='update'}}:{}),
      ...(input.transforms.length ? {updateTransforms:input.transforms}:{}),
    }]});
  }
  if (!response.ok) throw new FirestoreError(response.status);
  return {ok:true};
}
