import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {extractLink,resolveMaterial,limitResolve} from '../server/resolve.js';
import {handleApi} from '../server/api.js';
let mf,db;
const url='https://www.bilibili.com/video/BV1KXKw6TEkf';
const detail={code:0,data:{bvid:'BV1KXKw6TEkf',title:'真实标题',pubdate:1784365200,owner:{mid:3546657239075200,name:'登陆少年组合'}}};
const mock=async()=>Response.json(detail);
before(async()=>{mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("test")}}',d1Databases:['DB']}));db=await mf.getD1Database('DB');for(const file of ['0001_initial.sql','0002_sync_origin.sql','0003_resolve_limits.sql','0004_material_cover.sql'])await db.exec((await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')).replace(/\n/g,' '));});
after(async()=>{await mf?.dispose();});
test('Extract share text, normalize four platforms and reject ambiguity or unsafe links',()=>{
 assert.equal(extractLink(`0.12 口令 分享标题 ${url}?from=share 复制链接`).externalId,'video:BV1KXKw6TEkf');
 for(const [u,p] of [['https://weibo.com/123/z0JH2lOMb','weibo'],['https://www.douyin.com/video/123456789','douyin'],['https://www.kuaishou.com/short-video/abc123','kuaishou']])assert.equal(extractLink(`文案【${u}】`).platform,p);
 for(const u of ['https://127.0.0.1/','https://169.254.169.254/','https://www.bilibili.com.evil.test/video/BV1KXKw6TEkf','https://user@b23.tv/abc','http://b23.tv/abc','https://b23.tv:8443/abc','https://space.bilibili.com/123','https://www.douyin.com/user/123','https://www.kuaishou.com/profile/abc','https://weibo.com/u/123',`${url} https://v.douyin.com/abc/`])assert.throws(()=>extractLink(u));
});
test('Bili details match account, fill original date and never save or change sync state',async()=>{
 let calls=0;const r=await resolveMaterial(db,{text:`分享文案不可信 ${url}`},{fetcher:async(u,o)=>{calls++;assert.equal(u,'https://api.bilibili.com/x/web-interface/view?bvid=BV1KXKw6TEkf');assert.equal(o.redirect,'manual');return mock();}});
 assert.equal(r.accountId,'official');assert.equal(r.text,'真实标题');assert.equal(r.metadataStatus,'available');assert.equal(r.publishedAt,new Date(detail.data.pubdate*1000).toISOString());assert.equal(calls,1);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM materials').first()).n,0);assert.equal((await db.prepare('SELECT COUNT(*) n FROM sync_runs').first()).n,0);
});
test('Unknown and missing authors stay unassigned; upstream failures preserve manual fallback',async()=>{
 const unknown=await resolveMaterial(db,{text:url},{fetcher:async()=>Response.json({...detail,data:{...detail.data,owner:{mid:123,name:'其他作者'}}})});assert.equal(unknown.accountId,null);assert.ok(unknown.warnings.length);
 for(const fetcher of [async()=>new Response('',{status:412}),async()=>{throw Error('secret');},async()=>Response.json({code:0,data:{bvid:'BV1KXKw6TEkf'}}),async()=>Response.json({...detail,data:{...detail.data,bvid:'wrong'}})]){const r=await resolveMaterial(db,{text:url},{fetcher});assert.equal(r.accountId,null);assert.equal(r.text,'');assert.equal(r.publishedAt,null);assert.ok(r.warnings.length);assert.ok(!JSON.stringify(r).includes('secret'));}
 const other=await resolveMaterial(db,{text:'分享文案 https://www.douyin.com/video/123456789'},{fetcher:()=>{throw Error('Must not fetch unverified source');}});assert.equal(other.text,'');assert.equal(other.accountId,null);assert.equal(other.metadataStatus,'unavailable');
});
test('Safe short redirects; reject internal hosts, cross-platform jumps, loops and API redirects',async()=>{
 const result=await resolveMaterial(db,{text:'分享 https://b23.tv/abcdef/'},{fetcher:async(u)=>u.includes('b23.tv')?new Response(null,{status:302,headers:{location:url}}):mock()});assert.equal(result.accountId,'official');
 for(const location of ['http://127.0.0.1/','https://169.254.169.254/','https://evil.test/','https://www.douyin.com/video/123','https://b23.tv/abcdef/']){let calls=0;await assert.rejects(resolveMaterial(db,{text:'https://b23.tv/abcdef/'},{fetcher:async()=>{calls++;return new Response(null,{status:302,headers:{location}});}}));assert.ok(calls<=4);}
 let calls=0;const redirected=await resolveMaterial(db,{text:url},{fetcher:async()=>{calls++;return new Response(null,{status:302,headers:{location:'https://evil.test/'}});}});assert.equal(calls,1);assert.equal(redirected.metadataStatus,'unavailable');
});
test('Oversized streamed or declared response and timeouts cannot fill metadata',async()=>{
 for(const response of [new Response('x',{headers:{'content-length':'9999999'}}),new Response('x'.repeat(524289))]){const r=await resolveMaterial(db,{text:url},{fetcher:async()=>response});assert.equal(r.metadataStatus,'unavailable');assert.equal(r.text,'');}
 const r=await resolveMaterial(db,{text:url},{timeout:5,fetcher:async(u,{signal})=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>resolve(mock()),100);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);});})});assert.equal(r.metadataStatus,'unavailable');
});
test('Resolve auth, CSRF, cooldown and duplicates including tombstones',async()=>{
 const path='http://localhost/api/admin/resolve',env={DB:db,APP_ENV:'local',LOCAL_DEV_TOKEN:'test'};
 assert.equal((await handleApi(new Request(path,{method:'POST'}),env)).status,503);
 assert.equal((await handleApi(new Request(path,{method:'POST',headers:{Authorization:'Bearer test'}}),env)).status,403);
 await limitResolve(db,'test');await assert.rejects(limitResolve(db,'test'),e=>e.status===429);
 await db.prepare(`INSERT INTO materials(platform,external_id,account_id,url,text,published_at,sort_time,source,created_at,updated_at,deleted_at) VALUES('bilibili','video:BV1KXKw6TEkf','official',?,'',NULL,'','manual','now','now',NULL)`).bind(url).run();
 for(const deleted of [false,true]){if(deleted)await db.prepare("UPDATE materials SET deleted_at='now'").run();await assert.rejects(resolveMaterial(db,{text:url},{fetcher:()=>{throw Error('duplicate must not fetch');}}),e=>e.status===409);}
});
