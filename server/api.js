import {HttpError,readBody} from './validation.js';
import {authenticate,requireSameOrigin} from './auth.js';
import {listMaterials,saveMaterial,deleteMaterial} from './store.js';
import {getSyncState,runSync} from './sync.js';
import {resolveMaterial,limitResolve} from './resolve.js';
export function json(value,status=200){return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
export async function handleApi(request,env){
 try{
  const url=new URL(request.url),path=url.pathname.replace(/\/$/,'');
  if(!env.DB)throw new HttpError(503,'数据库尚未配置。');
  // Public routes cannot import or invoke a source adapter through query parameters.
  if(path==='/api/updates'&&request.method==='GET')return json(await listMaterials(env.DB,url.searchParams));
  if(path==='/api/status'&&request.method==='GET')return json(await getSyncState(env.DB));
  if(!path.startsWith('/api/admin/'))throw new HttpError(404,'接口不存在。');
  const actor=await authenticate(request,env);requireSameOrigin(request);
  if(path==='/api/admin/session'&&request.method==='GET')return json({actor});
  if(path==='/api/admin/resolve'&&request.method==='POST'){
   const input=await readBody(request);await limitResolve(env.DB,actor);return json(await resolveMaterial(env.DB,input));
  }
  if(path==='/api/admin/status'&&request.method==='GET')return json(await getSyncState(env.DB,true));
  if(path==='/api/admin/materials'&&request.method==='GET')return json(await listMaterials(env.DB,url.searchParams));
  if(path==='/api/admin/materials'&&request.method==='POST')return json(await saveMaterial(env.DB,await readBody(request),actor),201);
  const match=path.match(/^\/api\/admin\/materials\/(\d+)$/);
  if(match&&['PUT','DELETE'].includes(request.method)){
   const id=Number(match[1]);if(!Number.isSafeInteger(id)||id<1)throw new HttpError(400,'物料ID无效。');const body=await readBody(request);
   return json(request.method==='PUT'?await saveMaterial(env.DB,body,actor,id):await deleteMaterial(env.DB,id,body.revision,actor));
  }
  const sync=path.match(/^\/api\/admin\/sync\/(weibo|douyin|kuaishou|bilibili)$/);
  if(sync&&request.method==='POST'){
   const result=await runSync(env.DB,sync[1]);return json(result,result.status==='cooldown'?429:result.status==='running'?409:result.status==='disabled'?422:result.status==='failed'?502:200);
  }
  throw new HttpError(404,'接口或请求方法不支持。');
 }catch(error){return json({error:error instanceof HttpError?error.message:'服务暂时不可用，请稍后重试。'},error instanceof HttpError?error.status:503);}
}
