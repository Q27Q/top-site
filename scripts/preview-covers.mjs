import {readFile} from 'node:fs/promises';
// Local preview data only; refresh genuine Bili covers without touching production.
const origin='http://127.0.0.1:4174';
const token=(await readFile('.dev.vars','utf8')).match(/^LOCAL_DEV_TOKEN=(.+)$/m)[1].trim();
const {items}=await(await fetch(origin+'/api/updates')).json();
for(const item of items){if(item.platform!=='bilibili'||item.coverUrl)continue;
 const bvid=item.externalId.slice(6);const p=await(await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`)).json();
 if(p.code!==0||p.data?.bvid!==bvid||!p.data.pic)continue;
 const r=await fetch(origin+`/api/admin/materials/${item.id}`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,Origin:origin,'X-Top-Admin':'1','Content-Type':'application/json'},body:JSON.stringify({...item,coverUrl:p.data.pic.replace(/^http:/,'https:')})});if(!r.ok)throw Error(`HTTP ${r.status}`);console.log(`Updated local cover: ${bvid}`);
}
