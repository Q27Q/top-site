import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {classify, resolveBilibiliVideo} from '../server/resolve.js';
import {accounts} from '../server/validation.js';

const run = promisify(execFile);
const items = [];

for (const account of accounts.filter(account => account.links.bilibili)) {
  const uid = new URL(account.links.bilibili).pathname.split('/')[1];
  if (!/^\d+$/.test(uid)) throw new Error(`${account.name}的B站 UID 无效。`);
  const {stdout} = await run('bili', ['user-videos', uid, '-n', '5', '--json'], {timeout: 20000});
  const {ok, data} = JSON.parse(stdout);
  if (ok !== true || !Array.isArray(data) || !data.length || data.length > 5) {
    throw new Error(`${account.name}的投稿列表为空或无效。`);
  }

  for (const bvid of new Set(data.map(video => video.bvid))) {
    const link = classify(`https://www.bilibili.com/video/${bvid}`);
    const result = await resolveBilibiliVideo({...link, warnings: []});
    if (result.accountId !== account.id || !result.publishedAt) {
      throw new Error(`${account.name}的 ${bvid} 无法核实发布账号或发布时间。`);
    }
    items.push({
      account: account.name,
      accountId: account.id,
      platform: link.platform,
      publishedAt: result.publishedAt,
      url: link.url,
      text: result.text || '',
      coverUrl: result.coverUrl
    });
  }
}

items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
console.log(JSON.stringify({checkedAt: new Date().toISOString(), items}, null, 2));
