import {accounts,platforms,HttpError,validateMaterial} from './validation.js';
const fields='id,platform,external_id AS externalId,account_id AS accountId,url,text,cover_url AS coverUrl,published_at AS publishedAt,source,revision,sort_time AS sortTime';
export async function listMaterials(db,params){
 const platform=params.get('platform')||'all',rawAccounts=params.get('account')||'all';
 if(rawAccounts.length>512)throw new HttpError(400,'筛选条件无效。');
 const selected=rawAccounts==='all'?[]:[...new Set(rawAccounts.split(','))].sort();
 if(platform!=='all'&&!platforms[platform]||selected.some(id=>!accounts.some(a=>a.id===id)))throw new HttpError(400,'筛选条件无效。');
 const account=selected.join(',')||'all';
 const rawLimit=params.get('limit')||'20';if(!/^\d+$/.test(rawLimit))throw new HttpError(400,'分页大小无效。');
 const limit=Math.max(1,Math.min(50,Number(rawLimit))),where=['deleted_at IS NULL'],values=[];
 if(platform!=='all'){where.push('platform=?');values.push(platform);}if(selected.length){where.push(`account_id IN (${selected.map(()=>'?').join(',')})`);values.push(...selected);}
 if(params.get('cursor')){
  try{const c=JSON.parse(atob(params.get('cursor')));if(c.platform!==platform||c.account!==account||typeof c.time!=='string'||c.time.length>30||!Number.isSafeInteger(c.id)||c.id<1)throw Error();where.push('(sort_time,id)<(?,?)');values.push(c.time,c.id);}catch{throw new HttpError(400,'分页游标无效，请刷新列表。');}
 }
 const result=await db.prepare(`SELECT ${fields} FROM materials WHERE ${where.join(' AND ')} ORDER BY sort_time DESC,id DESC LIMIT ?`).bind(...values,limit+1).all();
 const rows=result.results,hasMore=rows.length>limit,items=rows.slice(0,limit),last=items.at(-1);
 const nextCursor=hasMore?btoa(JSON.stringify({time:last.sortTime,id:last.id,platform,account})):null;
 return {items:items.map(({sortTime,...item})=>item),nextCursor};
}
export async function saveMaterial(db,input,actor,id=null){
 const m=validateMaterial(input),now=new Date().toISOString();
 if(id!==null&&(!Number.isSafeInteger(input.revision)||input.revision<1))throw new HttpError(400,'编辑必须包含版本号。');
 try{
  if(id===null){
   const results=await db.batch([
    db.prepare('INSERT INTO materials(platform,external_id,account_id,url,text,cover_url,published_at,sort_time,source,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id,revision').bind(m.platform,m.externalId,m.accountId,m.url,m.text,m.coverUrl,m.publishedAt,m.publishedAt||'','manual',now,now),
    db.prepare("INSERT INTO audit_log(actor,action,material_id,happened_at) VALUES(?,'create',last_insert_rowid(),?)").bind(actor,now)
   ]);return {item:results[0].results[0],changed:true};
  }
  const results=await db.batch([
   db.prepare(`UPDATE materials SET platform=?,external_id=?,account_id=?,url=?,text=?,cover_url=?,published_at=?,sort_time=?,manually_edited=1,updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND deleted_at IS NULL AND (platform!=? OR external_id!=? OR account_id!=? OR url!=? OR text!=? OR cover_url IS NOT ? OR published_at IS NOT ?) RETURNING id,revision`).bind(m.platform,m.externalId,m.accountId,m.url,m.text,m.coverUrl,m.publishedAt,m.publishedAt||'',now,id,input.revision,m.platform,m.externalId,m.accountId,m.url,m.text,m.coverUrl,m.publishedAt),
   db.prepare("INSERT INTO audit_log(actor,action,material_id,happened_at) SELECT ?,'edit',?,? WHERE changes()=1").bind(actor,id,now)
  ]);
  if(results[0].results.length)return {item:results[0].results[0],changed:true};
  const current=await db.prepare('SELECT revision FROM materials WHERE id=? AND deleted_at IS NULL').bind(id).first();
  if(!current)throw new HttpError(404,'物料不存在或已删除。');
  if(current.revision!==input.revision)throw new HttpError(409,'物料已被其他操作修改，请刷新后重试。');
  return {item:{id,revision:current.revision},changed:false};
 }catch(e){if(String(e.message).includes('UNIQUE constraint'))throw new HttpError(409,'该作品已收录或已被删除，不能重复添加。');throw e;}
}
export async function deleteMaterial(db,id,revision,actor){
 if(!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'删除必须包含版本号。');
 const now=new Date().toISOString();
 const results=await db.batch([
  db.prepare('UPDATE materials SET deleted_at=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND deleted_at IS NULL RETURNING id').bind(now,now,id,revision),
  db.prepare("INSERT INTO audit_log(actor,action,material_id,happened_at) SELECT ?,'delete',?,? WHERE changes()=1").bind(actor,id,now)
 ]);
 if(!results[0].results.length)throw new HttpError(409,'物料不存在、已删除或版本已变化，请刷新。');
 return {deleted:true};
}
