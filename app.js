const $ = (selector) => document.querySelector(selector);
const mobile = matchMedia('(max-width:760px)');
const sections = ['latest', 'accounts'];
const releaseSlots = [...document.querySelectorAll('.release-slot')].map(slot => ({
  weekday: Number(slot.dataset.weekday),
  hour: Number(slot.dataset.hour),
  countdown: slot.querySelector('.release-countdown')
}));

function updateCountdowns() {
  const now = Date.now();
  const beijingOffset = 8 * 60 * 60 * 1000;
  const beijing = new Date(now + beijingOffset);
  for (const {weekday, hour, countdown} of releaseSlots) {
    const daysAhead = (weekday - beijing.getUTCDay() + 7) % 7;
    const target = Date.UTC(beijing.getUTCFullYear(), beijing.getUTCMonth(), beijing.getUTCDate() + daysAhead, hour) - beijingOffset;
    const next = target > now ? target : target + 7 * 24 * 60 * 60 * 1000;
    const seconds = Math.ceil((next - now) / 1000);
    if(next - now <= 3600000){
      countdown.textContent=`${Math.floor(seconds / 60)}分 ${seconds % 60}秒`;
    }else{
      const minutes=Math.ceil(seconds / 60);
      countdown.textContent=`${Math.floor(minutes / 1440)}天 ${Math.floor(minutes / 60) % 24}时 ${minutes % 60}分`;
    }
  }
}

updateCountdowns();
setInterval(updateCountdowns, 1000);

function navigate() {
  const hash=location.hash.slice(1);
  const view = ['official','members'].includes(hash)?'accounts':sections.includes(hash)?hash:'latest';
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

const magneticPointer=matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
let queuedHover;
let hoverFrame;
document.addEventListener('pointermove',event=>{
  if(!magneticPointer.matches||event.pointerType!=='mouse')return;
  const card=event.target.closest('.feed-card,.release-slot,.account-row-link');
  if(!card)return;
  queuedHover={card,x:event.clientX,y:event.clientY};
  if(hoverFrame)return;
  hoverFrame=requestAnimationFrame(()=>{
    hoverFrame=undefined;
    const {card,x,y}=queuedHover;
    const rect=card.getBoundingClientRect();
    const horizontal=Math.min(1,Math.max(0,(x-rect.left)/rect.width));
    const vertical=Math.min(1,Math.max(0,(y-rect.top)/rect.height));
    card.style.setProperty('--pull-x',`${(horizontal-.5)*4}px`);
    card.style.setProperty('--pull-y',`${(vertical-.5)*2}px`);
  });
},{passive:true});

let clickRing;
let clickAnimation;
document.addEventListener('pointerdown',event=>{
  if(!magneticPointer.matches||event.pointerType!=='mouse'||event.button!==0)return;
  if(!clickRing){
    clickRing=el('span','mouse-click-ring');
    clickRing.setAttribute('aria-hidden','true');
    document.body.append(clickRing);
  }
  clickAnimation?.cancel();
  clickRing.style.left=`${event.clientX}px`;
  clickRing.style.top=`${event.clientY}px`;
  clickAnimation=clickRing.animate([
    {transform:'scale(.65)',opacity:.78},
    {transform:'scale(1.75)',opacity:0}
  ],{duration:260,easing:'cubic-bezier(.2,.7,.35,1)'});
},{passive:true});

function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className=className; if (text) node.textContent=text; return node; }
function platformBadge(platform,label=''){
  const badge=el('span','platform-badge'),logo=el('img');
  logo.src=`assets/platforms/${platform}.svg`;logo.alt=label;badge.append(logo);
  return badge;
}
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
const platformOrder=['bilibili','douyin','weibo','kuaishou'];
const accountOrder=['official','zhuzhixin','zhangzeyu','zhangji','zuohang','suxinhao'];
function avatarImage(src){
  const fallback=()=>{const icon=el('span','avatar initial','✧');icon.setAttribute('aria-hidden','true');return icon;};
  if(!src)return fallback();
  const image=el('img','avatar');image.alt='';image.width=40;image.height=40;image.loading='lazy';image.referrerPolicy='no-referrer';
  image.addEventListener('error',()=>image.replaceWith(fallback()),{once:true});
  image.src=src;return image;
}
function renderAccountRow(account, platform, platforms) {
  const row=el('li','account-row'),link=externalLink(account.links[platform],'','account-row-link');
  const profile=account.profiles?.[platform]||{};
  const displayName=profile.name||account.verification?.[platform]?.name||account.name;
  link.setAttribute('aria-label',`${displayName} · ${platforms[platform]}主页（新窗口打开）`);
  const nativeAvatar=profile.avatar,avatar=nativeAvatar||account.avatar;
  const source=nativeAvatar?profile.avatarSource:account.avatarSource;
  const info=el('span','account-row-info'),name=el('span','account-row-name',displayName);
  info.append(name);
  if(avatar&&source?.platform!==platform)link.title=`头像来源：${platforms[source?.platform]||'已核实账号'}`;
  link.append(avatarImage(avatar));
  link.append(info);row.append(link);return row;
}
function renderAccountNavigation(config){
 const root=$('#platform-accounts');root.replaceChildren();
 for(const platform of platformOrder){
  const accounts=config.accounts.filter(a=>safeUrl(a.links[platform])).sort((a,b)=>accountOrder.indexOf(a.id)-accountOrder.indexOf(b.id));
  const group=el('section',`account-platform account-platform-${platform}`),heading=el('h3','account-platform-title');heading.id=`nav-${platform}`;group.setAttribute('aria-labelledby',heading.id);
  heading.append(platformBadge(platform),el('span','',config.platforms[platform]));
  const list=el('ul','account-list');for(const account of accounts)list.append(renderAccountRow(account,platform,config.platforms));
  group.append(heading,list);if(!accounts.length)group.append(el('p','account-note','暂无已确认账号'));root.append(group);
 }
 root.setAttribute('aria-busy','false');
}
const publicationFormat=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'numeric',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function publicationParts(value){
  if(!value||!Number.isFinite(Date.parse(value)))return null;
  return Object.fromEntries(publicationFormat.formatToParts(new Date(value)).map(({type,value})=>[type,value]));
}
function createDayGroup(date){
  const group=el('section','feed-day');
  const badge=el('h3','feed-date');
  if(date){
    badge.id=`feed-day-${date.year}-${date.month}-${date.day}`;
    badge.setAttribute('aria-label',`${date.year}年${date.month}月${date.day}日`);
    badge.append(el('span','',`${date.month}月`),el('strong','',date.day));
  }else{
    badge.id='feed-day-unknown';badge.textContent='日期未知';
  }
  group.setAttribute('aria-labelledby',badge.id);
  const posts=el('div','feed-day-posts');
  group.append(badge,posts);$('#feed').append(group);
  return posts;
}
function empty(title,description) { const box=el('div','empty-state'); const symbol=el('span','empty-symbol','✧'); symbol.setAttribute('aria-hidden','true'); box.append(symbol,el('h3','',title));if(description)box.append(el('p','',description)); $('#feed').replaceChildren(box); }
async function readJson(path) { const response=await fetch(path,{cache:'no-cache'}); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); }
async function init() {
  let config;
  try { config=await readJson('data/accounts.json'); if (!Array.isArray(config.accounts)||!config.platforms) throw new Error('Invalid accounts'); }
  catch { empty('账号资料暂时未能加载','请刷新页面后重试。'); $('#platform-accounts').append(el('p','account-note','账号资料加载失败，请刷新重试。'));$('#platform-accounts').setAttribute('aria-busy','false'); $('#feed').setAttribute('aria-busy','false'); return; }
  const accounts=new Map(config.accounts.map(a=>[a.id,a]));
  renderAccountNavigation(config);
  [...config.accounts].sort((a,b)=>accountOrder.indexOf(a.id)-accountOrder.indexOf(b.id)).forEach(account=>{ const option=el('button','',account.name); option.type='button';option.dataset.account=account.id;option.setAttribute('aria-pressed','false');$('#account-filter').append(option); });
  const selectedAccounts=new Set();
  let platform='all',cursor=null,sequence=0,items=[];
  async function load(append=false){
    const requestId=++sequence;
    $('#feed').setAttribute('aria-busy','true'); $('#load-more').disabled=true;
    const params=new URLSearchParams({platform,account:[...selectedAccounts].sort().join(',')||'all'});
    if(append&&cursor)params.set('cursor',cursor);
    try{
      const data=await readJson('/api/updates?'+params);
      if(requestId!==sequence)return;
      items=append?[...items,...data.items]:data.items;cursor=data.nextCursor;
      $('#feed').replaceChildren();$('#load-more').hidden=!cursor;
      if(!items.length)empty(platform==='all'&&!selectedAccounts.size?'最新物料正在收集中 ✨':'暂时没有符合筛选的动态','');
      const days=new Map();
      for(const item of items){
        if(!accounts.has(item.accountId)||!isPostUrl(item.url,item.platform))continue;
        const date=publicationParts(item.publishedAt);
        const day=date?`${date.year}-${date.month}-${date.day}`:'unknown';
        if(!days.has(day))days.set(day,createDayGroup(date));
        const account=accounts.get(item.accountId);
        const profile=account.profiles?.[item.platform];
        const avatar=avatarImage(profile?.avatar||(account.avatarSource?.platform===item.platform?account.avatar:null));
        const coverUrl=safeUrl(item.coverUrl);
        const card=externalLink(item.url,'','feed-card timeline-card');
        const badge=platformBadge(item.platform,config.platforms[item.platform]);
        badge.classList.add('feed-platform');
        const content=el('div','feed-card-content');
        const postTitle=item.platform==='bilibili'?(item.text||'').trim():'';
        const header=el('div','timeline-card-header');
        const byline=el(postTitle?'div':'h4','feed-byline');
        const name=el('span','feed-name',account.name);
        byline.append(name,badge);header.append(byline);
        if(date){const time=el('time','feed-time',`${date.hour}:${date.minute}`);time.dateTime=item.publishedAt;header.append(time);}
        content.append(header);
        const title=postTitle?el('h4','card-title-text',postTitle):name;
        title.id=`material-title-${item.id}`;
        card.setAttribute('aria-labelledby',title.id);
        if(postTitle)content.append(title);
        if(!postTitle&&item.text?.trim())content.append(el('p','feed-excerpt',item.text));
        if(coverUrl){
          const media=el('div','feed-media timeline-cover');
          const cover=el('img','material-cover');cover.alt='';cover.loading='lazy';cover.referrerPolicy='no-referrer';
          cover.addEventListener('error',()=>media.remove(),{once:true});
          cover.src=coverUrl;media.append(cover);content.append(media);
        }
        card.append(avatar,content);days.get(day).append(card);
      }
    }catch{
      if(requestId!==sequence)return;
      if(!append){empty('动态暂时未能加载','请稍后刷新重试，仍可通过账号入口查看原平台。');$('#load-more').hidden=true;}
      else {$('#load-more').textContent='加载失败，点击重试';}
    }finally{if(requestId===sequence){$('#feed').setAttribute('aria-busy','false');$('#load-more').disabled=false;}}
  }
  document.querySelectorAll('[data-platform]').forEach(button=>button.addEventListener('click',()=>{platform=button.dataset.platform;cursor=null;document.querySelectorAll('[data-platform]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));load();}));
  function updateAccountFilter(){
    document.querySelectorAll('[data-account]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.account==='all'?!selectedAccounts.size:selectedAccounts.has(b.dataset.account))));
    cursor=null;load();
  }
  $('#account-filter').addEventListener('click',event=>{
    const button=event.target.closest('button[data-account]');if(!button)return;
    const id=button.dataset.account;
    if(id==='all')selectedAccounts.clear();
    else if(selectedAccounts.has(id))selectedAccounts.delete(id);
    else selectedAccounts.add(id);
    updateAccountFilter();
  });
  $('#clear-accounts').addEventListener('click',()=>{selectedAccounts.clear();updateAccountFilter();});
  $('#load-more').addEventListener('click',()=>load(true));
  load();
}
init();
