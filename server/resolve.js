import {accounts,normalizePost,HttpError,imageUrl} from './validation.js';

// Exact host allowlist. User URLs are never forwarded to a generic proxy.
const hosts={
 'bilibili.com':'bilibili','www.bilibili.com':'bilibili','m.bilibili.com':'bilibili','t.bilibili.com':'bilibili','b23.tv':'bilibili',
 'weibo.com':'weibo','www.weibo.com':'weibo','m.weibo.cn':'weibo','weibo.cn':'weibo','t.cn':'weibo',
 'douyin.com':'douyin','www.douyin.com':'douyin','v.douyin.com':'douyin','www.iesdouyin.com':'douyin',
 'kuaishou.com':'kuaishou','www.kuaishou.com':'kuaishou','v.kuaishou.com':'kuaishou'
};
const shortHosts=new Set(['b23.tv','t.cn','v.douyin.com','v.kuaishou.com']);
export function classify(value){
 let u;try{u=new URL(value);}catch{throw new HttpError(400,'链接格式无效。');}
 const platform=hosts[u.hostname];
 if(!platform||u.protocol!=='https:'||u.username||u.password||u.port||value.length>2048)throw new HttpError(400,'仅支持四个平台的 HTTPS 作品链接，不接受其他域名、端口或登录凭据。');
 if(shortHosts.has(u.hostname)){
  if(!/^\/[A-Za-z0-9_-]{3,100}\/?$/.test(u.pathname))throw new HttpError(400,'分享短链格式无效。');
  // Tracking parameters cannot influence the redirect target sent upstream.
  return {platform,short:true,url:`https://${u.hostname}${u.pathname}`};
 }
 if(u.hostname==='www.iesdouyin.com'){
  const m=u.pathname.match(/^\/share\/video\/(\d+)\/?$/);if(!m)throw new HttpError(400,'抖音链接不是具体作品。');
  return {platform,...normalizePost(platform,`https://www.douyin.com/video/${m[1]}`)};
 }
 if(u.hostname==='m.bilibili.com')u.hostname='www.bilibili.com';
 return {platform,...normalizePost(platform,u.href)};
}
export function extractLink(text){
 if(typeof text!=='string'||text.length>8000)throw new HttpError(400,'请粘贴不超过8000字的分享文案或链接。');
 const urls=[...new Set((text.match(/https?:\/\/[^\s<>"'\u3000-\u303f\uff00-\uffef]+/g)||[]).map(s=>s.replace(/[.,!;:?)\]}]+$/,'')))];
 if(urls.length!==1)throw new HttpError(400,urls.length?'检测到多个链接，请只保留一个作品链接以免选错。':'未找到完整链接，请粘贴包含 HTTPS 链接的分享内容。');
 return classify(urls[0]);
}
async function boundedText(response,signal,max=524288){
 if(Number(response.headers.get('content-length'))>max){await response.body?.cancel();throw new Error('响应过大');}
 const reader=response.body?.getReader();if(!reader)throw new Error('响应为空');
 const chunks=[];let size=0;
 try{while(true){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw new Error('响应过大');chunks.push(value);}}
 catch(e){await reader.cancel();throw e;}
 const out=new Uint8Array(size);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length;}return new TextDecoder().decode(out);
}
export async function resolveShort(link,fetcher,signal){
 const platform=link.platform;
 for(let hops=0;link.short;hops++){
  if(hops>=4)throw new HttpError(400,'短链接跳转超过4次，请从浏览器复制最终作品链接。');
  const response=await fetcher(link.url,{redirect:'manual',signal,headers:{Accept:'text/html'}});
  await response.body?.cancel();
  if(![301,302,303,307,308].includes(response.status))throw new HttpError(422,'短链未返回可验证的跳转，请手动展开后粘贴作品永久链接。');
  const location=response.headers.get('location');if(!location)throw new HttpError(422,'短链缺少跳转地址。');
  link=classify(new URL(location,link.url).href);
  if(link.platform!==platform)throw new HttpError(400,'短链跳转至其他平台，已拒绝。');
 }
 return link;
}
export async function resolveMaterial(db,input,{fetcher=fetch,timeout=10000}={}){
 const signal=AbortSignal.timeout(timeout);let link=extractLink(input?.text);
 try{link=await resolveShort(link,fetcher,signal);}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(422,'短链请求失败或超时，请展开为作品永久链接后重试；也可使用手动填写。');}
 const duplicate=await db.prepare('SELECT id,deleted_at FROM materials WHERE platform=? AND external_id=?').bind(link.platform,link.externalId).first();
 if(duplicate)throw new HttpError(409,duplicate.deleted_at?'这条作品已删除并保留去重记录，不能重复添加。':'这条作品已收录，请在已收录列表中编辑。');
 const result={...link,text:'',publishedAt:null,accountId:null,author:null,coverUrl:null,images:[],warnings:[],metadataStatus:'unavailable'};
 if(link.platform==='weibo'){await resolveWeibo(result,fetcher,signal);return result;}
 if(['douyin','kuaishou'].includes(link.platform)){await resolvePublicCover(result,fetcher,signal);return result;}
 if(link.platform!=='bilibili'||!link.externalId.startsWith('video:')){
  result.warnings.push('已识别作品链接和ID；此类型的真实文案、时间和作者获取尚未验证，请手动核对填写。');return result;
 }
 return resolveBilibiliVideo(result,{fetcher,signal});
}

export async function resolveBilibiliVideo(result,{fetcher=fetch,signal=AbortSignal.timeout(10000)}={}){
 if(result.platform!=='bilibili'||!/^video:BV[A-Za-z0-9]{10}$/.test(result.externalId))throw new Error('无效的B站视频标识。');
 try{
  // Fixed API and path, only a validated BV identifier is inserted. No API redirects.
  const bvid=result.externalId.slice(6);
  const response=await fetcher(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`,{redirect:'manual',signal,headers:{Accept:'application/json'}});
  if(!response.ok){await response.body?.cancel();throw new Error(`HTTP ${response.status}`);}
  const payload=JSON.parse(await boundedText(response,signal));
  const d=payload.data;
  if(payload.code!==0||d?.bvid!==bvid)throw new Error('平台未返回匹配的作品详情');
  result.coverUrl=imageUrl(typeof d.pic==='string'?d.pic.replace(/^http:/,'https:'):null);
  if(!result.coverUrl)result.warnings.push('平台未提供可用封面，可手动补充。');
  if(typeof d.title==='string'&&d.title.trim())result.text=d.title.trim().slice(0,5000);
  if(Number.isSafeInteger(d.pubdate)&&d.pubdate>0&&d.pubdate*1000<=Date.now())result.publishedAt=new Date(d.pubdate*1000).toISOString();
  if(Number.isSafeInteger(d.owner?.mid)&&d.owner.mid>0){
   result.author={id:String(d.owner.mid),name:typeof d.owner.name==='string'?d.owner.name.slice(0,200):''};
   result.accountId=accounts.find(a=>a.links.bilibili&&new URL(a.links.bilibili).pathname.replace(/\/$/,'')===`/${d.owner.mid}`)?.id||null;
  }
  result.metadataStatus=result.text&&result.publishedAt&&result.author?'available':'partial';
  if(!result.text)result.warnings.push('平台没有提供可用标题，请手动填写。');
  if(!result.publishedAt)result.warnings.push('无法确认原帖发布时间，请核实后填写或留空。');
  if(!result.accountId)result.warnings.push('发布账号未匹配已配置账号，请核实作者后手动选择；不得随意归属。');
 }catch(e){
  result.warnings.push(`B站详情获取失败${/^HTTP \d+$/.test(e.message)?`（${e.message}）`:''}，可能为接口限制、超时或无效响应；链接已识别，可手动补充。`);
 }
 return result;
}

export async function limitResolve(db,actor){
 const now=Date.now();
 const r=await db.prepare(`INSERT INTO resolve_limits(actor,last_at) VALUES(?,?) ON CONFLICT(actor) DO UPDATE SET last_at=excluded.last_at WHERE resolve_limits.last_at<=?`).bind(actor,now,now-10000).run();
 if(!r.meta.changes)throw new HttpError(429,'解析过于频繁，请等待10秒后重试。');
}

function decodeHtml(s){return s.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '})[x]);}
function plain(s){return typeof s==='string'?decodeHtml(s.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'')).slice(0,5000):'';}
async function publicText(url,fetcher,signal){
 const r=await fetcher(url,{redirect:'manual',signal,headers:{Accept:'application/json,text/html'}});
 if(!r.ok){await r.body?.cancel();throw Error('upstream');}return boundedText(r,signal);
}
async function resolveWeibo(result,fetcher,signal){
 try{
  const payload=JSON.parse(await publicText(`https://m.weibo.cn/statuses/show?id=${result.externalId}`,fetcher,signal));
  const d=payload.data;if(payload.ok!==1||String(d?.idstr||d?.id)!==result.externalId)throw Error('mismatch');
  result.text=plain(d.longText?.longTextContent||d.text);
  const stamp=typeof d.created_at==='string'?Date.parse(d.created_at):NaN;
  if(Number.isFinite(stamp)&&/[+-]\d{4}/.test(d.created_at)&&stamp<=Date.now())result.publishedAt=new Date(stamp).toISOString();
  const uid=String(d.user?.idstr||d.user?.id||'');
  if(/^\d+$/.test(uid)){result.author={id:uid,name:typeof d.user.screen_name==='string'?d.user.screen_name.slice(0,200):''};result.accountId=accounts.find(a=>a.links.weibo&&new URL(a.links.weibo).pathname===`/u/${uid}`)?.id||null;}
  result.images=(Array.isArray(d.pics)?d.pics:[]).map(p=>imageUrl(p.large?.url||p.url)).filter(Boolean).slice(0,18);
  result.coverUrl=imageUrl(d.page_info?.page_pic?.url)||result.images[0]||null;
  result.metadataStatus=result.text&&result.publishedAt&&result.author?'available':'partial';
 }catch{result.warnings.push('微博公开接口未返回可验证的作品详情（可能为访客验证、限流或内容不可见），请手动补充。');}
 if(!result.accountId)result.warnings.push('作者未匹配配置账号，请核对后选择。');
 if(!result.publishedAt)result.warnings.push('未获取原帖发布时间，请核实后填写或留空。');
 if(!result.coverUrl)result.warnings.push('未获取作品图片或封面，可手动填写封面链接。');
}
async function resolvePublicCover(result,fetcher,signal){
 try{
  const html=await publicText(result.url,fetcher,signal),meta={};
  for(const tag of html.match(/<meta\b[^>]*>/gi)||[]){const attrs={};for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs))attrs[m[1].toLowerCase()]=decodeHtml(m[3]);const key=attrs.property||attrs.name;if(key)meta[key.toLowerCase()]=attrs.content;}
  // Generic login/share images must never be mistaken for a work's cover.
  const canonical=meta['og:url'];const matched=canonical&&classify(canonical);
  if(!matched||matched.platform!==result.platform||matched.externalId!==result.externalId)throw Error('unverified');
  result.coverUrl=imageUrl(meta['og:image']);if(result.coverUrl)result.metadataStatus='partial';
 }catch{}
 result.warnings.push(result.coverUrl?'封面来自匹配作品的公开网页，作者、正文和原帖时间仍需人工核实。':'公开页面未提供可验证的作品封面，请手动补充封面、作者、正文及原帖时间。');
}
