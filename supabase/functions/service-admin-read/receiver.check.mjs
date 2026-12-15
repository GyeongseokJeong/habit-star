import test from 'node:test';
import assert from 'node:assert/strict';
import {executeRead} from './database.mjs';
import {createReceiver,bodyHash,tokenKid} from './receiver.mjs';
const now=1797210000, service='byeolharu', id='00000000-0000-4000-8000-000000000001',actor='00000000-0000-4000-8000-000000000002',target='00000000-0000-4000-8000-000000000003',asOf='2026-12-14T01:00:00.000000Z';
const fixture={contractVersion:'1',service,operation:'members.detail',requestId:id,input:{targetId:target}};
const row={id:target,createdAt:asOf,maskedEmail:'***@sample.invalid',emailConfirmedAt:null,lastSignInAt:null};
const expected={asOf,data:row};
async function setup({body=fixture,patch={},enabled=true,result=expected,failVerify=false,identity=service}={}){
  const raw=JSON.stringify(body);const payload={iss:'service-admin',aud:'service-admin:'+identity,sub:actor,jti:id,iat:now,nbf:now,exp:now+60,service:identity,operation:body.operation,scopes:body.operation==='overview'?['overview:read']:body.operation==='members.email'?['members:read','members:email']:['members:read'],bodySha256:await bodyHash(new TextEncoder().encode(raw)),contractVersion:'1',...patch};
  let calls=0;const used=new Set();const handle=createReceiver({service:identity,enabled:()=>enabled,verify:async()=>{if(failVerify)throw Error('private');return payload;},execute:async q=>{calls++;assert.equal(q.actorId,actor);if(used.has(q.requestId))return null;used.add(q.requestId);return result;},clock:()=>now});
  const req=(override={})=>new Request('https://fixture.invalid/read',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer test.test.test'},body:raw,...override});return {handle,req,calls:()=>calls};
}
test('disabled and non-server requests fail without DB calls',async()=>{
  const off=await setup({enabled:false});assert.equal((await off.handle(off.req())).status,503);assert.equal(off.calls(),0);
  const x=await setup();for(const request of [new Request('https://fixture.invalid/read'),new Request('https://fixture.invalid/read?email=x',{method:'POST'}),x.req({headers:{origin:'https://fixture.invalid','content-type':'application/json',authorization:'Bearer test.test.test'}}),x.req({headers:{'content-type':'application/json'}}),x.req({body:'x'.repeat(8193)})])assert.notEqual((await x.handle(request)).status,200);assert.equal(x.calls(),0);
});
test('signature header, audience, scope, expiry, body hash and target binding',async()=>{
  assert.equal(tokenKid({alg:'ES256',typ:'service-admin+jwt',kid:'active'}),'active');assert.equal(tokenKid({alg:'none',typ:'service-admin+jwt',kid:'active'}),null);assert.equal(tokenKid({alg:'ES256',typ:'service-admin+jwt',kid:'active',jku:'x'}),null);
  for(const patch of [{aud:'service-admin:insaengbook'},{service:'insaengbook'},{scopes:['members:email']},{exp:now},{bodySha256:'0'.repeat(64)},{jti:actor}]){const x=await setup({patch});assert.equal((await x.handle(x.req())).status,403);assert.equal(x.calls(),0);}
  const wrong=await setup({body:{...fixture,input:{targetId:'bad'}}});assert.equal((await wrong.handle(wrong.req())).status,403);assert.equal(wrong.calls(),0);
});
test('valid masked detail, no-store and replay rejection',async()=>{
  const x=await setup();const r=await x.handle(x.req());assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.deepEqual((await r.json()).data,row);assert.equal((await x.handle(x.req())).status,503);
});
test('provider errors and extra/unmasked data are sanitized',async()=>{
  for(const result of [null,{asOf,data:{...row,email:'extra'}},{asOf,data:{...row,maskedEmail:'raw'+'@sample.invalid'}},{asOf,data:{...row,id:actor}}]){const x=await setup({result});const r=await x.handle(x.req());assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'UNAVAILABLE'});}
  const x=await setup({failVerify:true});assert.equal((await x.handle(x.req())).status,503);assert.equal(x.calls(),0);
});
test('both service identities, overview and exact email output',async()=>{
  for(const identity of ['byeolharu','insaengbook']){
    const body={...fixture,service:identity,operation:'overview',input:{}};
    const zero={status:'available',value:0};const data={population:'current_non_anonymous_accounts',period:'rolling_168_hours',members:zero,confirmed:zero,newMembers:zero,activeUsers:{status:'unsupported',value:null}};
    const x=await setup({identity,body,result:{asOf,data}});const response=await x.handle(x.req());assert.equal(response.status,200);assert.equal((await response.json()).service,identity);
    const wrong=await setup({identity,body:{...body,service:identity==='byeolharu'?'insaengbook':'byeolharu'},result:{asOf,data}});assert.equal((await wrong.handle(wrong.req())).status,403);assert.equal(wrong.calls(),0);
    const invalid=await setup({identity,body,result:{asOf,data:{...data,activeUsers:zero}}});assert.equal((await invalid.handle(invalid.req())).status,503);
    const emailBody={...fixture,service:identity,operation:'members.email'};const email=await setup({identity,body:emailBody,result:{asOf,data:{id:target,email:null}}});assert.equal((await email.handle(email.req())).status,200);
    const missingScope=await setup({identity,body:emailBody,patch:{scopes:['members:read']}});assert.equal((await missingScope.handle(missingScope.req())).status,403);assert.equal(missingScope.calls(),0);
  }
});
test('search pages enforce service, ordering, limit, filter and cursor',async()=>{
  const body={...fixture,operation:'members.search',input:{service,search:'',filter:'all',limit:1,cursor:null}};
  const data={members:[row],nextCursor:{id:target,createdAt:asOf}};
  const good=await setup({body,result:{asOf,data}});assert.equal((await good.handle(good.req())).status,200);
  for(const patch of [{service:'insaengbook'},{limit:51},{filter:'other'},{search:'x'.repeat(129)}]){const x=await setup({body:{...body,input:{...body.input,...patch}}});assert.equal((await x.handle(x.req())).status,403);assert.equal(x.calls(),0);}
  for(const output of [{...data,members:[row,row]},{...data,nextCursor:{id:actor,createdAt:asOf}}]){const x=await setup({body,result:{asOf,data:output}});assert.equal((await x.handle(x.req())).status,503);}
  const x=await setup({body:{...body,input:{...body.input,filter:'confirmed'}},result:{asOf,data}});assert.equal((await x.handle(x.req())).status,503);
});

test('DB adapter binds the input object once after setting transaction timeouts', async () => {
  const identity = 'byeolharu';
  for (const [operation, input] of [
    ['metrics', {}],
    ['members.search', {service:identity, search:'', filter:'all', limit:2, cursor:{id, createdAt:asOf}}],
  ]) {
    const calls = [];
    const tx = Object.assign((parts, ...values) => {
      calls.push({statement:parts.join('?').trim(), values});
      return [{result:expected}];
    }, {json: value => ({jsonb:value})});
    const expiry = now + 60;
    const result = await executeRead(tx, {requestId:id, actorId:actor, expiresAt:expiry, service:identity, operation, input});
    assert.equal(calls.length, 3);
    assert.equal(calls[0].statement, "set local statement_timeout = '2500ms'");
    assert.equal(calls[1].statement, "set local lock_timeout = '750ms'");
    assert.deepEqual(calls[2].values, [id, actor, expiry, identity, operation, {jsonb:input}]);
    assert.equal(result, expected);
  }
});

test('DB adapter propagates a rejected timeout setting and never executes the read', async () => {
  let calls = 0;
  const tx = async () => {
    if (++calls === 2) throw Error('lock_timeout failed');
  };
  await assert.rejects(executeRead(tx, {}), /lock_timeout failed/);
  assert.equal(calls, 2);
});
