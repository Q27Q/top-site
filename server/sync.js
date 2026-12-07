import {platforms,HttpError,validateMaterial} from './validation.js';
export const registry={
 weibo:{verified:false,reason:'匿名读取遇到访客页，尚未验证完整的新动态获取。'},
 douyin:{verified:false,reason:'只能读取主页，尚未验证具体新作品列表。'},
 kuaishou:{verified:false,reason:'匿名作品列表要求登录，尚未验证可用来源。'},
 bilibili:{verified:false,reason:'按官方 UID 获取投稿列表返回412；空动态列表不能证明检查成功。'}
};
export async function getSyncState(db,includeRuns=false,adapters=registry){
 const rows=(await db.prepare('SELECT * FROM platform_state').all()).results;
 const checks={};for(const row of rows){checks[row.platform]={enabled:!!row.enabled&&!!adapters[row.platform]?.verified,disabledReason:adapters[row.platform]?.reason||(!row.enabled?'尚未启用。':null),lastSuccessAt:row.last_success_at,lastFailureAt:row.last_failure_at,lastFailureReason:row.last_failure_reason,lastManualAt:row.last_manual_at,running:!!row.lock_token&&row.lock_until>new Date().toISOString()};}
 const runs=includeRuns?(await db.prepare('SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 30').all()).results.map(run=>{
  const state=rows.find(row=>row.platform===run.platform);
  return run.status==='running'&&(!state||state.lock_token!==run.id||state.lock_until<=new Date().toISOString())?{...run,status:'interrupted',reason:'执行已中断或超时，未确认本次检查成功。'}:run;
 }):undefined;
 return {checks,...(runs?{runs}:{}),schedule:'每天北京时间02:00、14:00（UTC 06:00、18:00）'};
}
export async function runSync(db,platform,trigger='manual',adapters=registry,clock=()=>new Date()){
 if(!platforms[platform])throw new HttpError(400,'平台无效。');
 const adapter=adapters[platform],now=clock().toISOString(),token=crypto.randomUUID();
 const state=await db.prepare('SELECT * FROM platform_state WHERE platform=?').bind(platform).first();
 if(!adapter?.verified||typeof adapter.fetch!=='function'||!state?.enabled){
  const reason=adapter?.reason||'平台未验证或未启用。';
  await db.prepare("INSERT INTO sync_runs(id,platform,trigger_kind,status,started_at,finished_at,reason) VALUES(?,?,?,'disabled',?,?,?)").bind(token,platform,trigger,now,now,reason).run();
  return {status:'disabled',added:0,reason};
 }
 const lockUntil=new Date(clock().getTime()+120000).toISOString(),cutoff=new Date(clock().getTime()-300000).toISOString();
 const lock=await db.prepare(`UPDATE platform_state SET lock_token=?,lock_until=?,last_manual_at=CASE WHEN ?='manual' THEN ? ELSE last_manual_at END WHERE platform=? AND (lock_token IS NULL OR lock_until<=?) AND (?!='manual' OR last_manual_at IS NULL OR last_manual_at<=?) RETURNING platform`).bind(token,lockUntil,trigger,now,platform,now,trigger,cutoff).all();
 if(!lock.results.length){
  const current=await db.prepare('SELECT * FROM platform_state WHERE platform=?').bind(platform).first();
  const running=!!current.lock_token&&current.lock_until>now;
  return {status:running?'running':'cooldown',added:0,reason:running?'该平台正在检查，未启动重复任务。':'同平台手动检查需间隔5分钟。',retryAt:running?current.lock_until:new Date(Date.parse(current.last_manual_at)+300000).toISOString()};
 }
 const abort=new AbortController();let timer;
 try{
  await db.prepare("INSERT INTO sync_runs(id,platform,trigger_kind,status,started_at) VALUES(?,?,?,'running',?)").bind(token,platform,trigger,now).run();
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{abort.abort();reject(new Error('请求超时（20秒）。'));},20000);});
  const data=await Promise.race([adapter.fetch({signal:abort.signal}),timeout]);
  if(data?.complete!==true||!Array.isArray(data.items)||data.items.length>100)throw new Error('来源未返回完整且有界的账号检查结果。');
  const unique=new Map();for(const input of data.items){if(input.platform!==platform)throw new Error('来源平台不匹配。');const m=validateMaterial(input);unique.set(m.externalId,m);}
  const finished=clock().toISOString();
  const inserts=[...unique.values()].map(m=>db.prepare(`INSERT INTO materials(platform,external_id,account_id,url,text,cover_url,published_at,sort_time,source,sync_run_id,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,'automatic',?,?,? WHERE EXISTS(SELECT 1 FROM platform_state WHERE platform=? AND lock_token=?) ON CONFLICT(platform,external_id) DO NOTHING`).bind(m.platform,m.externalId,m.accountId,m.url,m.text,m.coverUrl,m.publishedAt,m.publishedAt||'',token,finished,finished,platform,token));
  const results=await db.batch([...inserts,
   db.prepare("UPDATE sync_runs SET status='success',finished_at=?,added=(SELECT COUNT(*) FROM materials WHERE sync_run_id=?) WHERE id=? AND EXISTS(SELECT 1 FROM platform_state WHERE platform=? AND lock_token=?) RETURNING added").bind(finished,token,token,platform,token),
   db.prepare('UPDATE platform_state SET last_success_at=?,lock_token=NULL,lock_until=NULL WHERE platform=? AND lock_token=? RETURNING platform').bind(finished,platform,token)
  ]);
  if(!results.at(-1).results.length)throw new Error('检查锁已失效，本次结果未写入。');
  const added=results.at(-2).results[0].added;
  return {status:'success',added,checkedAt:finished};
 }catch(error){
  const finished=clock().toISOString();
  // Only reviewed adapters may supply a public reason; never expose raw HTTP bodies or credentials.
  const reason=error instanceof HttpError?'来源数据未通过作品校验。': ['请求超时（20秒）。','来源未返回完整且有界的账号检查结果。','来源平台不匹配。','检查锁已失效，本次结果未写入。'].includes(error.message)?error.message:'数据源或存储检查失败，已有物料保持不变。';
  await db.batch([
   db.prepare('UPDATE platform_state SET last_failure_at=?,last_failure_reason=?,lock_token=NULL,lock_until=NULL WHERE platform=? AND lock_token=?').bind(finished,reason,platform,token),
   db.prepare("UPDATE sync_runs SET status='failed',finished_at=?,reason=? WHERE id=?").bind(finished,reason,token)
  ]);
  return {status:'failed',added:0,reason,checkedAt:finished};
 }finally{clearTimeout(timer);abort.abort();}
}
export async function runScheduled(db){
 const results=[];for(const platform of Object.keys(platforms)){try{results.push({platform,...await runSync(db,platform,'scheduled')});}catch{results.push({platform,status:'failed',reason:'检查记录存储失败。'});}}
 // Bounded retention; audit history remains independent.
 await db.prepare("DELETE FROM sync_runs WHERE started_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days')").run();
 return results;
}
