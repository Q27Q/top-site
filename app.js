const $ = (selector) => document.querySelector(selector);
const mobile = matchMedia('(max-width:760px)');
const sections = ['latest', 'official', 'members'];
function navigate() {
  const view = sections.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'latest';
  document.body.dataset.view = view;
  document.querySelectorAll('.main-nav a').forEach(a => {
    const active = a.hash === `#${view}`;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
  });
}
addEventListener('hashchange', navigate);
mobile.addEventListener('change', navigate);
navigate();
document.querySelectorAll('.main-nav a').forEach(a => a.addEventListener('click', () => {
  document.body.dataset.view = a.hash.slice(1);
}));

const icons = {
  weibo:'<ellipse cx="11" cy="15" rx="8" ry="5"/><ellipse cx="10" cy="15" rx="3" ry="2"/><path d="M5 11c-2-7 4-7 5-3 5-5 8-1 5 3M17 3c4 0 6 3 5 7M17 6c2 0 3 1 2 3"/>',
  douyin:'<path d="M14 3v13a4 4 0 1 1-4-4M14 3c1 4 3 6 7 6"/>',
  kuaishou:'<rect x="3" y="11" width="12" height="10" rx="3"/><circle cx="6" cy="6" r="3"/><circle cx="14" cy="5" r="3"/><path d="m15 14 6-3v10l-6-3"/>',
  bilibili:'<rect x="3" y="7" width="18" height="14" rx="4"/><path d="m7 3 3 4m7-4-3 4M8 12v3m8-3v3"/>'
};
function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className=className; if (text) node.textContent=text; return node; }
function safeUrl(value) { try { const url=new URL(value); return url.protocol==='https:' && !url.username && !url.password ? url.href : null; } catch { return null; } }
export function isPostUrl(value, platform) {
  const safe=safeUrl(value); if (!safe) return false;
  const {hostname:h,pathname:p}=new URL(safe);
  return ({
    weibo: /^(www\.|m\.)?weibo\.(com|cn)$/.test(h) && (/^\/\d+\/[A-Za-z0-9]+\/?$/.test(p)||/^\/detail\/\d+\/?$/.test(p)),
    douyin: /^(www\.)?douyin\.com$/.test(h) && /^\/(video|note)\/\d+\/?$/.test(p),
    kuaishou: /^(www\.)?kuaishou\.com$/.test(h) && /^\/short-video\/[A-Za-z0-9_-]+\/?$/.test(p),
    bilibili: /^(www\.)?bilibili\.com$/.test(h) && /^\/video\/(BV[A-Za-z0-9]+|av\d+)\/?$/.test(p) || platform==='bilibili' && h==='t.bilibili.com' && /^\/\d+\/?$/.test(p)
  })[platform] || false;
}
function externalLink(url, text, className) { const a=el('a',className,text); a.href=url; a.target='_blank'; a.rel='noopener noreferrer'; return a; }
function renderAccount(account, platforms) {
  const card=el('article','account-card'), identity=el('div','identity');
  if (account.avatar) { const img=el('img','avatar'); img.src=account.avatar; img.alt=''; img.width=51; img.height=51; identity.append(img); }
  else { const avatar=el('span','avatar initial',account.name.slice(0,1)); avatar.setAttribute('aria-hidden','true'); identity.append(avatar); }
  const info=el('div'); info.append(el('h3','',account.name),el('p','',account.type==='official'?'组合官方账号':'成员个人账号')); identity.append(info); card.append(identity);
  const links=el('div','account-links');
  Object.entries(account.links).forEach(([platform,url]) => {
    if (!safeUrl(url)||!platforms[platform]) return;
    const a=externalLink(url,'','platform-link'); a.setAttribute('aria-label',`${account.name} · ${platforms[platform]}主页（新窗口打开）`);
    const icon=el('span',`platform-icon ${platform}`); icon.setAttribute('aria-hidden','true'); icon.innerHTML=`<svg viewBox="0 0 24 24">${icons[platform]||''}</svg>`;
    a.append(icon,el('span','',platforms[platform])); links.append(a);
  });
  card.append(links); return card;
}
const formatTime = value => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)) : null;
function empty(title,description) { const box=el('div','empty-state'); const symbol=el('span','empty-symbol','✧'); symbol.setAttribute('aria-hidden','true'); box.append(symbol,el('h3','',title),el('p','',description),el('p','empty-caption','GOOD THINGS ARE ON THEIR WAY')); $('#feed').replaceChildren(box); }
async function readJson(path) { const response=await fetch(path,{cache:'no-cache'}); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); }
async function init() {
  let config;
  try { config=await readJson('data/accounts.json'); if (!Array.isArray(config.accounts)||!config.platforms) throw new Error('Invalid accounts'); }
  catch { empty('账号资料暂时未能加载','请刷新页面后重试。'); ['#official-accounts','#member-accounts'].forEach(id=>$(id).append(el('p','account-note','账号资料加载失败，请刷新重试。'))); $('#feed').setAttribute('aria-busy','false'); return; }
  const accounts=new Map(config.accounts.map(a=>[a.id,a]));
  config.accounts.forEach(account=>{ $(account.type==='official'?'#official-accounts':'#member-accounts').append(renderAccount(account,config.platforms)); const option=el('option','',account.name); option.value=account.id; $('#account-filter').append(option); });
  let platform='all',accountId='all',cursor=null,sequence=0,items=[];
  async function load(append=false){
    const requestId=++sequence;
    $('#feed').setAttribute('aria-busy','true'); $('#load-more').disabled=true;
    const params=new URLSearchParams({platform,account:accountId});
    if(append&&cursor)params.set('cursor',cursor);
    try{
      const data=await readJson('/api/updates?'+params);
      if(requestId!==sequence)return;
      items=append?[...items,...data.items]:data.items;cursor=data.nextCursor;
      $('#feed').replaceChildren();$('#load-more').hidden=!cursor;
      if(!items.length)empty(platform==='all'&&accountId==='all'?'最新物料正在收集中 ✨':'暂时没有符合筛选的动态','这里还没有收录对应动态，不代表账号没有更新。可以通过账号入口查看原平台。');
      for(const item of items){
        if(!accounts.has(item.accountId)||!isPostUrl(item.url,item.platform))continue;
        const card=el('article','feed-card'),header=el('header');
        header.append(el('strong','',accounts.get(item.accountId).name),el('span','',config.platforms[item.platform]));card.append(header);
        const published=formatTime(item.publishedAt);
        if(published){const time=el('time','',`原帖发布于 ${published}（北京时间）`);time.dateTime=item.publishedAt;card.append(time);}
        card.append(el('h3','',item.text||'查看这条动态'),externalLink(item.url,'查看原帖 ↗','original-link'));$('#feed').append(card);
      }
    }catch{
      if(requestId!==sequence)return;
      if(!append){empty('动态暂时未能加载','请稍后刷新重试，仍可通过账号入口查看原平台。');$('#load-more').hidden=true;}
      else {$('#load-more').textContent='加载失败，点击重试';}
    }finally{if(requestId===sequence){$('#feed').setAttribute('aria-busy','false');$('#load-more').disabled=false;}}
  }
  document.querySelectorAll('[data-platform]').forEach(button=>button.addEventListener('click',()=>{platform=button.dataset.platform;cursor=null;document.querySelectorAll('[data-platform]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));load();}));
  $('#account-filter').addEventListener('change',event=>{accountId=event.target.value;cursor=null;load();});
  $('#load-more').addEventListener('click',()=>load(true));
  load();
  try{
    const data=await readJson('/api/status');
    const details=el('details');details.append(el('summary','','数据收录与检查状态'));
    for(const [id,name] of Object.entries(config.platforms)){
      const check=data.checks[id];
      details.append(el('p','',`${name} · ${check.enabled?'自动检查已启用':'自动检查未启用'} · 最近成功检查：${formatTime(check.lastSuccessAt)||'暂无记录'} · 最近失败：${formatTime(check.lastFailureAt)||'暂无记录'}`));
      if(check.lastFailureReason)details.append(el('p','',check.lastFailureReason));
    }
    details.append(el('p','',`${data.schedule}。检查时间与原帖发布时间分别记录，时间均为北京时间。`));$('#sync-status').append(details);
  }catch{$('#sync-status').append(el('p','','检查状态暂时无法读取，不影响账号导航。'));}
}
init();
