import { validExtendedData } from "./extended.mjs";
// Service Admin V1 receiver, independent of Deno and database libraries.
// Keep wire contract aligned with service-admin docs/SERVICE_READ_V1.md.
const scopes = Object.freeze({ overview: ['overview:read'], 'members.search': ['members:read'], 'members.detail': ['members:read'], 'members.email': ['members:read','members:email'], metrics: ['metrics:read'], health: ['health:read'] });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tokenPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => record(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const isId = v => typeof v === 'string' && uuid.test(v);
const isService = v => v === 'byeolharu' || v === 'insaengbook';
const masked = /^(?:[a-z0-9]?\*{3})@(?:\*{3}|[a-z0-9.-]{1,253})$/i;
const timestamp = (v, micro = false) => {
  if (typeof v !== 'string' || !(micro ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/ : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(\d{3})?Z$/).test(v)) return false;
  const s = v.slice(0,23)+'Z', d = new Date(s);
  return Number.isFinite(d.getTime()) && d.toISOString() === s;
};
const cursor = v => exact(v,['id','createdAt']) && isId(v.id) && timestamp(v.createdAt,true);
const compare = (a,b) => a.createdAt !== b.createdAt ? (a.createdAt > b.createdAt ? -1 : 1) : a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
export const validKid = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v);
export const tokenKid = h => exact(h,['alg','typ','kid']) && h.alg === 'ES256' && h.typ === 'service-admin+jwt' && validKid(h.kid) ? h.kid : null;
export async function bodyHash(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
function validInput(b) {
  const i=b.input;
  if (['overview','metrics','health'].includes(b.operation)) return exact(i,[]);
  if (b.operation==='members.detail'||b.operation==='members.email') return exact(i,['targetId']) && isId(i.targetId);
  return b.operation==='members.search' && exact(i,['service','search','filter','limit','cursor']) && i.service===b.service && typeof i.search==='string' && i.search.length<=128 && !/[\x00-\x1f\x7f]/.test(i.search) && i.search===i.search.trim() && ['all','confirmed','unconfirmed'].includes(i.filter) && Number.isInteger(i.limit) && i.limit>=1 && i.limit<=50 && (i.cursor===null||cursor(i.cursor));
}
/** Only invoked after JOSE has verified the signature against the fixed service keyring. */
export async function bindVerifiedRead(payload, bytes, service, now) {
  if (!isService(service)||!exact(payload,['iss','aud','sub','jti','iat','nbf','exp','service','operation','scopes','bodySha256','contractVersion'])||payload.iss!=='service-admin'||payload.aud!=='service-admin:'+service||payload.service!==service||payload.contractVersion!=='1'||!isId(payload.sub)||!isId(payload.jti)||!Object.hasOwn(scopes,payload.operation)||!Array.isArray(payload.scopes)||payload.scopes.length!==scopes[payload.operation].length||!payload.scopes.every((s,i)=>s===scopes[payload.operation][i])||!Number.isSafeInteger(payload.iat)||!Number.isSafeInteger(payload.exp)||payload.nbf!==payload.iat||payload.exp-payload.iat!==60||payload.iat>now+5||payload.exp<=now||bytes.byteLength===0||bytes.byteLength>8192||payload.bodySha256!==await bodyHash(bytes)) return null;
  try {
    const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if (!exact(b,['contractVersion','service','operation','requestId','input'])||b.contractVersion!=='1'||b.service!==service||b.operation!==payload.operation||b.requestId!==payload.jti||!validInput(b)) return null;
    return {service,operation:b.operation,input:b.input,requestId:b.requestId,actorId:payload.sub,expiresAt:payload.exp};
  } catch { return null; }
}
const member = v => exact(v,['id','createdAt','maskedEmail','emailConfirmedAt','lastSignInAt']) && isId(v.id) && timestamp(v.createdAt,true) && (v.maskedEmail===null||(typeof v.maskedEmail==='string'&&masked.test(v.maskedEmail))) && (v.emailConfirmedAt===null||timestamp(v.emailConfirmedAt,true)) && (v.lastSignInAt===null||timestamp(v.lastSignInAt,true));
const metric = v => exact(v,['status','value']) && (v.status==='available' ? Number.isSafeInteger(v.value)&&v.value>=0 : ['unavailable','unsupported'].includes(v.status)&&v.value===null);
export function validData(v,q) {
  if(q.operation==='overview') return exact(v,['population','period','members','confirmed','newMembers','activeUsers'])&&v.population==='current_non_anonymous_accounts'&&v.period==='rolling_168_hours'&&[v.members,v.confirmed,v.newMembers,v.activeUsers].every(metric)&&v.activeUsers.status!=='available'&&(v.members.value===null||[v.confirmed.value,v.newMembers.value].every(n=>n===null||n<=v.members.value));
  if(q.operation==='members.detail') return member(v)&&v.id===q.input.targetId;
  if(q.operation==='members.email') return exact(v,['id','email'])&&v.id===q.input.targetId&&(v.email===null||(typeof v.email==='string'&&v.email.length<=254&&/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+$/.test(v.email)));
  if(q.operation!=='members.search'||!exact(v,['members','nextCursor'])||!Array.isArray(v.members)||v.members.length>q.input.limit) return false;
  const ids=new Set();
  for(let i=0;i<v.members.length;i++) {
    const m=v.members[i];
    if(!member(m)||ids.has(m.id)||(i>0&&compare(m,v.members[i-1])<=0)||(q.input.cursor&&compare(m,q.input.cursor)<=0)||(q.input.filter!=='all'&&(q.input.filter==='confirmed')!==(m.emailConfirmedAt!==null))) return false;
    ids.add(m.id);
  }
  const last=v.members.at(-1);
  return v.nextCursor===null||(v.members.length===q.input.limit&&last&&cursor(v.nextCursor)&&compare(last,v.nextCursor)===0);
}
function reply(status,body){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','x-content-type-options':'nosniff'}});}
async function readBody(request){
  const declared=request.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>8192)) throw Error('body');
  if(!request.body) throw Error('body');
  const reader=request.body.getReader(), pieces=[];let size=0,timer;
  try{
    await Promise.race([(async()=>{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192)throw Error('body');pieces.push(value);}})(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),1500);})]);
    const bytes=new Uint8Array(size);let offset=0;for(const piece of pieces){bytes.set(piece,offset);offset+=piece.byteLength;}return bytes;
  }catch(e){void reader.cancel().catch(()=>{});throw e;}finally{clearTimeout(timer);reader.releaseLock();}
}
/** Verify is cryptographic JOSE verification; execute atomically reserves nonce before reading. */
export function createReceiver({service,enabled,verify,execute,extendedEnabled=()=>false,clock=()=>Math.floor(Date.now()/1000)}){
  if(!isService(service))throw Error('service');
  return async request=>{
    if(!enabled())return reply(503,{error:'UNAVAILABLE'});
    if(request.method!=='POST')return reply(405,{error:'METHOD'});
    if(request.headers.has('origin')||new URL(request.url).search)return reply(403,{error:'DENIED'});
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))return reply(400,{error:'INVALID_REQUEST'});
    const auth=request.headers.get('authorization')??'', token=auth.startsWith('Bearer ')?auth.slice(7):'';
    if(token.length>8192||!tokenPattern.test(token))return reply(401,{error:'DENIED'});
    let bytes;try{bytes=await readBody(request);}catch{return reply(400,{error:'INVALID_REQUEST'});}
    try{
      const payload=await verify(token);
      const q=await bindVerifiedRead(payload,bytes,service,clock());
      if(!q)return reply(403,{error:'DENIED'});
      if(['metrics','health'].includes(q.operation)&&!extendedEnabled())return reply(503,{error:'UNAVAILABLE'});
      const result=await execute(q);
      if(!exact(result,['asOf','data'])||!timestamp(result.asOf)||!(['metrics','health'].includes(q.operation)?validExtendedData(result.data,q.service,q.operation,result.asOf):validData(result.data,q)))return reply(503,{error:'UNAVAILABLE'});
      const body={contractVersion:'1',service,operation:q.operation,requestId:q.requestId,asOf:result.asOf,status:'ok',data:result.data};
      if(new TextEncoder().encode(JSON.stringify(body)).byteLength>128*1024)return reply(503,{error:'UNAVAILABLE'});
      return reply(200,body);
    }catch{return reply(503,{error:'UNAVAILABLE'});}
  };
}
