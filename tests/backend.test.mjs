import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {validateMaterial,normalizePost} from '../server/validation.js';
import {saveMaterial,listMaterials,deleteMaterial} from '../server/store.js';
import {runSync,runScheduled,getSyncState} from '../server/sync.js';
import {handleApi} from '../server/api.js';
import {authenticate} from '../server/auth.js';
let mf,db;
const sample={platform:'bilibili',accountId:'official',url:'https://www.bilibili.com/video/BV1KXKw6TEkf',text:'真实作品测试',publishedAt:'2026-07-18T17:00:00+08:00'};
before(async()=>{mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("test")}}',d1Databases:['DB']}));db=await mf.getD1Database('DB');const sql=await readFile(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8');await db.exec(sql.replace(/\n/g,' ')); await db.exec((await readFile(new URL('../migrations/0002_sync_origin.sql',import.meta.url),'utf8')).replace(/\n/g,' '));await db.exec('ALTER TABLE materials ADD COLUMN cover_url TEXT');});
after(async()=>{await mf?.dispose();});
test('Profile links, unsafe schemes and wrong account/platform are rejected',()=>{
 for(const url of ['https://space.bilibili.com/3546657239075200','https://www.bilibili.com.evil.test/video/BV1KXKw6TEkf','javascript:alert(1)','https://me:password@www.bilibili.com/video/BV1KXKw6TEkf'])assert.throws(()=>validateMaterial({...sample,url}));
 assert.throws(()=>validateMaterial({...sample,accountId:'zhangji'}));assert.throws(()=>validateMaterial({...sample,publishedAt:'2026-07-18T17:00:00'}));
 assert.equal(normalizePost('weibo','https://weibo.com/123/z0JH2lOMb').externalId,normalizePost('weibo','https://m.weibo.cn/detail/3501756485200075').externalId);
 assert.deepEqual(normalizePost('weibo','https://weibo.com/6656507054/RuPxODErd?source=share'),{
  externalId:'5373479809450239',url:'https://weibo.com/6656507054/RuPxODErd'
 });
});
test('Unauthenticated admin, forged JWT, remote local-token bypass and CSRF fail closed',async()=>{
 assert.equal((await handleApi(new Request('https://test.example/api/admin/materials'),{DB:db})).status,503);
 await assert.rejects(authenticate(new Request('https://test.example/admin',{headers:{authorization:'Bearer test'}}),{APP_ENV:'local',LOCAL_DEV_TOKEN:'test'}));
 assert.equal((await handleApi(new Request('http://localhost/api/admin/materials',{method:'POST',headers:{authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify(sample)}),{DB:db,APP_ENV:'local',LOCAL_DEV_TOKEN:'test'})).status,403);
 await assert.rejects(authenticate(new Request('https://test.example/admin',{headers:{'cf-access-jwt-assertion':'forged'}}),{ACCESS_ISSUER:'https://test.cloudflareaccess.com',ACCESS_AUD:'app',ADMIN_EMAILS:'admin@example.com'}));
});
test('CRUD is immediate, duplicate-safe, revision checked and soft-delete prevents resurrection',async()=>{
 const saved=await saveMaterial(db,sample,'tester');const id=saved.item.id;
 assert.equal((await listMaterials(db,new URLSearchParams())).items[0].id,id);
 await assert.rejects(saveMaterial(db,{...sample,url:sample.url+'?tracking=1'},'tester'),e=>e.status===409);
 const same=await saveMaterial(db,{...sample,revision:1},'tester',id);assert.equal(same.changed,false);
 const edited=await saveMaterial(db,{...sample,text:'修改后的真实标题',revision:1},'tester',id);assert.equal(edited.item.revision,2);
 await assert.rejects(saveMaterial(db,{...sample,revision:1},'tester',id),e=>e.status===409);
 await deleteMaterial(db,id,2,'tester');assert.equal((await listMaterials(db,new URLSearchParams())).items.length,0);
 await assert.rejects(saveMaterial(db,sample,'tester'),e=>e.status===409);
});
test('Cursor pagination sorts ties and unknown times without duplicates, filters and caps limit',async()=>{
 for(let i=0;i<55;i++)await saveMaterial(db,{platform:'weibo',accountId:'zhangji',url:`https://m.weibo.cn/detail/${100000+i}`,text:'分页测试',publishedAt:i<3?null:'2026-01-01T00:00:00Z'},'test');
 const first=await listMaterials(db,new URLSearchParams({platform:'weibo',account:'zhangji',limit:'1000'}));assert.equal(first.items.length,50);assert.ok(first.nextCursor);
 const second=await listMaterials(db,new URLSearchParams({platform:'weibo',account:'zhangji',limit:'50',cursor:first.nextCursor}));assert.equal(second.items.length,5);assert.equal(new Set([...first.items,...second.items].map(i=>i.id)).size,55);assert.equal(second.items.at(-1).publishedAt,null);
 await assert.rejects(listMaterials(db,new URLSearchParams({platform:'bilibili',cursor:first.nextCursor})),e=>e.status===400);
});
test('Public reads never start sync; all production adapters disabled',async()=>{
 const beforeCount=await db.prepare('SELECT COUNT(*) AS n FROM sync_runs').first();
 for(const path of ['/api/updates?platform=weibo','/api/updates?sync=true','/api/status'])assert.equal((await handleApi(new Request('https://test.example'+path),{DB:db})).status,200);
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM sync_runs').first()).n,beforeCount.n);
 const results=await runScheduled(db);assert.ok(results.every(r=>r.status==='disabled'));const state=await getSyncState(db);assert.ok(Object.values(state.checks).every(c=>!c.enabled&&!c.lastSuccessAt));
});
test('Shared sync deduplicates, manual cooldown excludes cron, failures preserve data and success time',async()=>{
 await db.prepare("UPDATE platform_state SET enabled=1 WHERE platform='bilibili'").run();
 let called=0;const item={...sample,url:'https://www.bilibili.com/video/BV1rv6DYpEkq'};
 const adapters={bilibili:{verified:true,fetch:async()=>{called++;return {complete:true,items:[item,item,sample]};}}};
 const first=await runSync(db,'bilibili','manual',adapters);assert.equal(first.status,'success');assert.equal(first.added,1,'deleted original stays deleted');
 const cooldown=await runSync(db,'bilibili','manual',adapters);assert.equal(cooldown.status,'cooldown');assert.equal(called,1);
 const cron=await runSync(db,'bilibili','scheduled',adapters);assert.equal(cron.status,'success');assert.equal(cron.added,0);assert.equal(called,2);
 const success=(await getSyncState(db)).checks.bilibili.lastSuccessAt;
 const failed=await runSync(db,'bilibili','scheduled',{bilibili:{verified:true,fetch:async()=>{throw Error('sensitive upstream response');}}});assert.equal(failed.status,'failed');assert.ok(!failed.reason.includes('sensitive'));
 const state=(await getSyncState(db)).checks.bilibili;assert.equal(state.lastSuccessAt,success);assert.ok(state.lastFailureAt);assert.equal((await listMaterials(db,new URLSearchParams({platform:'bilibili'}))).items.length,1);
});
test('Concurrent checks share a platform lock',async()=>{
 let unblock;const wait=new Promise(resolve=>unblock=resolve);const adapters={bilibili:{verified:true,fetch:async()=>{await wait;return {complete:true,items:[]};}}};
 const running=runSync(db,'bilibili','scheduled',adapters);
 for(let i=0;i<100;i++){const row=await db.prepare("SELECT lock_token FROM platform_state WHERE platform='bilibili'").first();if(row.lock_token)break;await new Promise(r=>setTimeout(r,5));}
 const duplicate=await runSync(db,'bilibili','scheduled',adapters);assert.equal(duplicate.status,'running');unblock();assert.equal((await running).status,'success');
});

test('Cover-only edits persist, clear, increment revisions and reject unsafe URLs',async()=>{
 const item={...sample,url:'https://www.bilibili.com/video/BV1aaaaaaaaa',coverUrl:'https://i0.hdslb.com/cover.jpg'};
 const saved=await saveMaterial(db,item,'tester');
 const find=async()=>(await listMaterials(db,new URLSearchParams({platform:'bilibili'}))).items.find(i=>i.id===saved.item.id);
 assert.equal((await find()).coverUrl,item.coverUrl);
 const cleared=await saveMaterial(db,{...item,coverUrl:null,revision:1},'tester',saved.item.id);assert.equal(cleared.item.revision,2);assert.equal((await find()).coverUrl,null);
 await assert.rejects(saveMaterial(db,{...item,coverUrl:'javascript:alert(1)',revision:2},'tester',saved.item.id),e=>e.status===400);
});


test('Multi-account union filters compose with platform and stable pagination',async()=>{
 const saved=[];
 for(const [i,accountId] of ['official','zhuzhixin','suxinhao'].entries()){
  saved.push(await saveMaterial(db,{platform:'weibo',accountId,url:`https://m.weibo.cn/detail/${900000+i}`,text:'多选筛选测试',publishedAt:'2026-02-01T00:00:00Z'},'test'));
 }
 const first=await listMaterials(db,new URLSearchParams({platform:'weibo',account:'zhuzhixin,official',limit:'1'}));
 assert.equal(first.items.length,1);assert.ok(first.nextCursor);
 const second=await listMaterials(db,new URLSearchParams({platform:'weibo',account:'official,zhuzhixin,official',limit:'1',cursor:first.nextCursor}));
 assert.deepEqual(new Set([...first.items,...second.items].map(i=>i.accountId)),new Set(['official','zhuzhixin']));
 assert.equal(second.nextCursor,null);
 await assert.rejects(listMaterials(db,new URLSearchParams({account:'official',cursor:first.nextCursor})),e=>e.status===400);
 for(const account of ['official,unknown','all,official','official,'])await assert.rejects(listMaterials(db,new URLSearchParams({account})),e=>e.status===400);
 const bili=await listMaterials(db,new URLSearchParams({platform:'bilibili',account:'official,zhuzhixin'}));
 assert.ok(bili.items.every(i=>i.platform==='bilibili'&&i.accountId==='official'));
 for(const result of saved)await deleteMaterial(db,result.item.id,1,'test');
});
