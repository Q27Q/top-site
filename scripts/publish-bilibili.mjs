import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {validateMaterial} from '../server/validation.js';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const since = Date.parse(process.argv[2] || '');
if (!Number.isFinite(since) || !/T.*(?:Z|[+-]\d\d:\d\d)$/.test(process.argv[2])) {
  throw new Error('用法：node scripts/publish-bilibili.mjs <带时区的最早发布时间>');
}

const {stdout} = await run(process.execPath, ['scripts/check-bilibili.mjs'], {cwd: root, timeout: 120000})
  .catch(error => {
    throw new Error('B站投稿检查失败，本次未写入数据库。', {cause: error.message.split('\n')[0]});
  });
const {checkedAt, items} = JSON.parse(stdout);
const candidates = items.filter(item => Date.parse(item.publishedAt) >= since).map(validateMaterial);
const added = [];

if (candidates.length) {
  const quote = value => value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`;
  const values = candidates.map(item => `(${[
    item.platform, item.externalId, item.accountId, item.url, item.text.slice(0, 300), item.coverUrl,
    item.publishedAt, item.publishedAt, 'automatic', checkedAt, checkedAt
  ].map(quote).join(',')})`);
  const sql = `INSERT INTO materials
    (platform,external_id,account_id,url,text,cover_url,published_at,sort_time,source,created_at,updated_at)
    VALUES ${values.join(',')}
    ON CONFLICT(platform,external_id) DO NOTHING
    RETURNING url, text, published_at AS publishedAt`;
  const {stdout: response} = await run(process.execPath, [
    wrangler, 'd1', 'execute', 'DB', '--remote', '--json',
    '--config', '.wrangler/release-cloud/production.toml', '--command', sql
  ], {
    cwd: root,
    timeout: 45000,
    env: {
      ...process.env,
      XDG_CONFIG_HOME: fileURLToPath(new URL('../.wrangler/local-config', import.meta.url)),
      WRANGLER_LOG_PATH: fileURLToPath(new URL('../.wrangler/logs', import.meta.url))
    }
  });
  const [result] = JSON.parse(response);
  if (result?.success !== true || !Array.isArray(result.results)) throw new Error('D1 写入未确认成功。');
  added.push(...result.results);
}

console.log(JSON.stringify({checkedAt, checked: items.length, candidates: candidates.length, added}, null, 2));
