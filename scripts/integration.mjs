import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const origin='http://127.0.0.1:4174';
const vars=await readFile('.dev.vars','utf8'),token=vars.match(/^LOCAL_DEV_TOKEN=(.+)$/m)?.[1].trim();
assert.ok(token);
async function request(path,method='GET',body,auth=true){return fetch(origin+path,{method,headers:{'Content-Type':'application/json','Origin':origin,'X-Top-Admin':'1',...(auth?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});}
assert.equal((await request('/api/admin/materials','GET',null,false)).status,503);
const home=await fetch(origin);assert.equal(home.status,200);
const profile=await request('/api/admin/materials','POST',{platform:'bilibili',accountId:'official',url:'https://space.bilibili.com/3546657239075200'});assert.equal(profile.status,400);
const candidates=JSON.parse(await readFile('data/updates.json','utf8')).items;
for(const item of candidates){const r=await request('/api/admin/materials','POST',item);assert.ok([201,409].includes(r.status));}
const publicResult=await request('/api/updates','GET',null,false);assert.equal(publicResult.headers.get('cache-control'),'no-store');const data=await publicResult.json();assert.ok(data.items.length>=2);assert.ok(data.items[0].publishedAt>=data.items[1].publishedAt);
const item=data.items[0];const unchanged=await request(`/api/admin/materials/${item.id}`,'PUT',item);assert.equal(unchanged.status,200);assert.equal((await unchanged.json()).changed,false);
const sync=await request('/api/admin/sync/bilibili','POST',{});assert.equal(sync.status,422);assert.equal((await sync.json()).status,'disabled');
const status=await(await request('/api/status','GET',null,false)).json();assert.ok(Object.values(status.checks).every(c=>!c.enabled&&!c.lastSuccessAt));
console.log('PASS: real Pages Functions HTTP routing, public no-store reads, authentication, profile rejection, verified-material import, unchanged edit and disabled sync.');
