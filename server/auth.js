import {createRemoteJWKSet,jwtVerify} from 'jose';
import {HttpError} from './validation.js';
const keySets=new Map();
export async function authenticate(request,env){
 const url=new URL(request.url);
 // This mode is usable only with explicit local vars and a loopback request.
 if(env.APP_ENV==='local'&&env.LOCAL_DEV_TOKEN&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)){
  const token=request.headers.get('authorization');
  if(token===`Bearer ${env.LOCAL_DEV_TOKEN}`)return 'local-test-admin';
 }
 if(!env.ACCESS_ISSUER||!env.ACCESS_AUD||!env.ADMIN_EMAILS)throw new HttpError(503,'管理员身份验证尚未配置，管理功能已关闭。');
 const issuer=env.ACCESS_ISSUER.replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer))throw new HttpError(503,'身份验证配置无效。');
 const token=request.headers.get('cf-access-jwt-assertion');if(!token)throw new HttpError(401,'请先通过管理员身份验证。');
 try{
  if(!keySets.has(issuer))keySets.set(issuer,createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)));
  const {payload}=await jwtVerify(token,keySets.get(issuer),{issuer,audience:env.ACCESS_AUD,algorithms:['RS256'],requiredClaims:['exp','iat','email','sub']});
  const allowed=env.ADMIN_EMAILS.split(',').map(s=>s.trim().toLowerCase());
  if(typeof payload.email!=='string'||!allowed.includes(payload.email.toLowerCase()))throw new Error('Not an administrator');
  return payload.email.toLowerCase();
 }catch{throw new HttpError(403,'管理员凭证无效、已过期或不在允许名单中。');}
}
export function requireSameOrigin(request){
 if(!['GET','HEAD'].includes(request.method)){
  const origin=request.headers.get('origin');
  if(origin!==new URL(request.url).origin||request.headers.get('x-top-admin')!=='1')throw new HttpError(403,'跨站管理请求已拒绝。');
 }
}
