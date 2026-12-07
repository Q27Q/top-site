import config from '../data/accounts.json' with {type:'json'};
export const accounts=config.accounts;
export const platforms=config.platforms;
export class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
const fail = message => {throw new HttpError(400,message);};
function weiboId(value){
 if(/^\d+$/.test(value))return value;
 const chars='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
 const parts=[];
 for(let end=value.length;end>0;end-=4){let n=0;for(const c of value.slice(Math.max(0,end-4),end))n=n*62+chars.indexOf(c);parts.unshift(String(n));}
 return parts.map((x,i)=>i?x.padStart(7,'0'):x).join('');
}
export function normalizePost(platform,value){
 let url;try{url=new URL(value);}catch{fail('请输入完整的 HTTPS 作品链接。');}
 if(url.protocol!=='https:'||url.username||url.password||url.port)fail('仅接受不含凭据的 HTTPS 平台作品链接。');
 const h=url.hostname,p=url.pathname;let match,id,canonical;
 if(platform==='bilibili'){
  if(/^(www\.)?bilibili\.com$/.test(h)&&(match=p.match(/^\/video\/(BV[0-9A-Za-z]{10})\/?$/))){id=`video:${match[1]}`;canonical=`https://www.bilibili.com/video/${match[1]}`;}
  else if(h==='t.bilibili.com'&&(match=p.match(/^\/(\d+)\/?$/))){id=`dynamic:${match[1]}`;canonical=`https://t.bilibili.com/${match[1]}`;}
 }else if(platform==='weibo'&&/^(www\.|m\.)?weibo\.(com|cn)$/.test(h)){
  if((match=p.match(/^\/(\d+)\/([0-9A-Za-z]+)\/?$/))){id=weiboId(match[2]);canonical=`https://weibo.com/${match[1]}/${match[2]}`;}
  else if((match=p.match(/^\/(?:detail|status)\/(\d+)\/?$/))){id=match[1];canonical=`https://m.weibo.cn/detail/${id}`;}
 }else if(platform==='douyin'&&/^(www\.)?douyin\.com$/.test(h)&&(match=p.match(/^\/(video|note)\/(\d+)\/?$/))){id=match[2];canonical=`https://www.douyin.com/${match[1]}/${match[2]}`;
 }else if(platform==='kuaishou'&&/^(www\.)?kuaishou\.com$/.test(h)&&(match=p.match(/^\/short-video\/([0-9A-Za-z_-]+)\/?$/))){id=match[1];canonical=`https://www.kuaishou.com/short-video/${id}`;}
 if(!id)fail('链接不是受支持的具体作品。请展开分享短链；B站视频请使用 BV 链接，不能填写账号主页。');
 return {externalId:id,url:canonical};
}
export function imageUrl(value){
 if(!value)return null;
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||value.length>2048||u.hostname==='localhost'||!u.hostname.includes('.')||/^[\d.]+$/.test(u.hostname)||u.hostname.includes(':')||/\.(local|internal|localhost)$/.test(u.hostname))return null;return u.href;}catch{return null;}
}
export function validateMaterial(input){
 if(!input||typeof input!=='object')fail('物料格式无效。');
 const account=accounts.find(a=>a.id===input.accountId);
 if(!account?.links[input.platform])fail('请选择已配置的账号及其平台。');
 if(typeof input.url!=='string'||input.url.length>2048)fail('作品链接无效或过长。');
 const post=normalizePost(input.platform,input.url.trim());
 const text=input.text??'';if(typeof text!=='string'||text.length>5000)fail('文案最多5000字。');
 let publishedAt=null;
 if(input.publishedAt){
  if(typeof input.publishedAt!=='string'||!/(Z|[+-]\d{2}:\d{2})$/.test(input.publishedAt)||!Number.isFinite(Date.parse(input.publishedAt)))fail('发布时间须为含时区的有效日期。');
  publishedAt=new Date(input.publishedAt).toISOString();
 }
 const coverUrl=imageUrl(input.coverUrl);if(input.coverUrl&&!coverUrl)fail('封面须为不含凭据的公开 HTTPS 图片链接（最多2048字符）。');
 return {platform:input.platform,accountId:account.id,...post,text:text.trim(),publishedAt,coverUrl};
}
export async function readBody(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'仅接受JSON请求。');
 const reader=request.body?.getReader();if(!reader)fail('请求内容为空。');let size=0;const chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>24000){await reader.cancel();throw new HttpError(413,'请求内容过大。');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 try{return JSON.parse(new TextDecoder().decode(bytes));}catch{fail('JSON格式无效。');}
}
