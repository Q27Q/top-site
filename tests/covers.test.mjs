import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveMaterial} from '../server/resolve.js';
import {imageUrl} from '../server/validation.js';
const db={prepare:()=>({bind:()=>({first:async()=>null})})};
test('Weibo matches work id, extracts own author/time/images and strips HTML',async()=>{
 const data={idstr:'123456789',text:'正文<br>第二行 &amp; 文字',created_at:'Fri Sep 06 12:00:00 +0800 2024',user:{id:7449707763,screen_name:'TOP登陆少年-朱志鑫'},pics:[{large:{url:'https://wx1.sinaimg.cn/large/real.jpg'}}]};
 const r=await resolveMaterial(db,{text:'https://m.weibo.cn/detail/123456789'},{fetcher:async()=>Response.json({ok:1,data})});
 assert.equal(r.accountId,'zhuzhixin');assert.equal(r.text,'正文\n第二行 & 文字');assert.equal(r.publishedAt,'2024-09-06T04:00:00.000Z');assert.equal(r.coverUrl,data.pics[0].large.url);assert.equal(r.images.length,1);
 const wrong=await resolveMaterial(db,{text:'https://m.weibo.cn/detail/123456789'},{fetcher:async()=>Response.json({ok:1,data:{...data,idstr:'999'}})});assert.equal(wrong.coverUrl,null);assert.equal(wrong.author,null);
 const blocked=await resolveMaterial(db,{text:'https://m.weibo.cn/detail/123456789'},{fetcher:async()=>new Response('<html>visitor</html>')});assert.equal(blocked.metadataStatus,'unavailable');assert.ok(blocked.warnings.length);
});
test('Bili authentic pic is HTTPS; invalid image schemes never returned',async()=>{
 for(const pic of ['http://i0.hdslb.com/bfs/archive/real.jpg','javascript:alert(1)']){
 const r=await resolveMaterial(db,{text:'https://www.bilibili.com/video/BV1KXKw6TEkf'},{fetcher:async()=>Response.json({code:0,data:{bvid:'BV1KXKw6TEkf',pic}})});assert.equal(r.coverUrl,pic.startsWith('http:')?pic.replace('http:','https:'):null);
 }
 for(const url of ['http://example.com/a.jpg','https://127.0.0.1/a','https://user:pass@example.com/a','https://localhost/a','data:image/png;base64,AA'])assert.equal(imageUrl(url),null);
});
test('Public HTML cover requires matching work URL and refuses generic login images',async()=>{
 for(const platform of ['douyin','kuaishou']){
 const url=platform==='douyin'?'https://www.douyin.com/video/123456789':'https://www.kuaishou.com/short-video/abc123';
 for(const match of [true,false]){const r=await resolveMaterial(db,{text:url},{fetcher:async()=>new Response(`<meta property="og:image" content="https://example.com/cover.jpg"><meta content="${match?url:'https://www.douyin.com/'}" property="og:url">`)});assert.equal(r.coverUrl,match?'https://example.com/cover.jpg':null);assert.equal(r.author,null);}
 }
});
