import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:4174';
const token=(await readFile('.dev.vars','utf8')).match(/^LOCAL_DEV_TOKEN=(.+)$/m)[1].trim();
const before=await(await fetch(origin+'/api/updates')).json();
const r=await fetch(origin+'/api/admin/resolve',{method:'POST',headers:{Authorization:`Bearer ${token}`,Origin:origin,'X-Top-Admin':'1','Content-Type':'application/json'},body:JSON.stringify({text:'分享整段内容 https://www.bilibili.com/video/BV1Z8PLeGEzy 点击打开'})});
const data=await r.json();console.log(r.status,JSON.stringify(data));assert.equal(r.status,200);assert.equal(data.accountId,'official');assert.ok(data.text&&data.publishedAt);
const after=await(await fetch(origin+'/api/updates')).json();assert.deepEqual(after,before);
console.log('PASS: real local Pages resolver fetched live Bili metadata; no material written.');
