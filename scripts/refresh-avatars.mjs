import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {imageUrl} from '../server/validation.js';
const file=new URL('../data/accounts.json',import.meta.url),config=JSON.parse(await readFile(file,'utf8'));
// Opt-in maintenance only. No cookies, login, scheduled refresh or video requests.
const apply=process.argv.includes('--apply');
for(const a of config.accounts){
 let avatar=null,source=null;
 for(const platform of ['weibo','bilibili']){
  if(!a.links[platform])continue;
  const uid=new URL(a.links[platform]).pathname.split('/').pop();
  const endpoint=platform==='weibo'?`https://m.weibo.cn/api/container/getIndex?type=uid&value=${uid}`:`https://api.bilibili.com/x/web-interface/card?mid=${uid}`;
  try{
   const r=await fetch(endpoint,{redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();
   const text=await r.text();if(text.length>524288)throw Error();const p=JSON.parse(text);
   const user=platform==='weibo'?p.data?.userInfo:p.data?.card;
   if(String(user?.id||user?.mid)!==uid)throw Error();
   avatar=imageUrl(user.avatar_hd||user.profile_image_url||user.face);if(!avatar)throw Error();
   source={platform,url:a.links[platform],imageUrl:avatar,label:platform==='weibo'?'微博已核实账号':'B站已核实账号',fetchedAt:new Date().toISOString()};break;
  }catch{console.log(`${a.name} ${platform}: anonymous profile unavailable`);}
 }
 if(avatar&&apply){
  try{const r=await fetch(avatar,{redirect:'error',signal:AbortSignal.timeout(10000)});const mime=r.headers.get('content-type')?.split(';')[0];const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mime];if(!r.ok||!ext||Number(r.headers.get('content-length'))>2000000)throw Error();const reader=r.body.getReader(),chunks=[];let n=0;while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>2000000){await reader.cancel();throw Error();}chunks.push(value);}await mkdir(new URL('../assets/avatars/',import.meta.url),{recursive:true});const path=`assets/avatars/${a.id}.${ext}`;await writeFile(new URL('../'+path,import.meta.url),Buffer.concat(chunks));a.avatar=path;a.avatarSource=source;console.log(`${a.name}: saved verified ${source.platform} avatar`);}catch{console.log(`${a.name}: image unavailable; existing avatar preserved`);}
 }else if(avatar)console.log(`${a.name}: verified ${source.platform} avatar available (use --apply)`);
}
if(apply)await writeFile(file,JSON.stringify(config,null,2)+'\n');
