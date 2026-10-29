import {authenticate} from '../../server/auth.js';
export async function onRequest({request,env,next}){
 try{
  // Local browser testing still requires the server token on every admin API request.
  const local=env.APP_ENV==='local'&&['localhost','127.0.0.1','[::1]'].includes(new URL(request.url).hostname);
  if(!local)await authenticate(request,env);
  const response=await next();const headers=new Headers(response.headers);headers.set('Cache-Control','no-store');headers.set('X-Robots-Tag','noindex, nofollow');return new Response(response.body,{status:response.status,headers});
 }catch(error){return new Response('管理员身份验证未通过或尚未配置。请通过 Cloudflare Access 登录。',{status:error.status||403,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});}
}
