import {readFile} from 'node:fs/promises';
import {validateMaterial} from '../server/validation.js';

// Intentionally restricted to local Pages preview. Never writes remote D1.
const origin = process.argv[2] || 'http://127.0.0.1:4176';
const target = new URL(origin);
if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || target.pathname !== '/') throw Error('Local preview origin required');
const evidence = JSON.parse(await readFile('docs/weekly-preview-2026-10-31.json', 'utf8'));
const items = evidence.items.map(item => validateMaterial(item));
const token = (await readFile('.dev.vars', 'utf8')).match(/^LOCAL_DEV_TOKEN=(.+)$/m)?.[1].trim();
if (!token) throw Error('Local development token missing');
for (const item of items) {
  const response = await fetch(`${target.origin}/api/admin/materials`, {
    method:'POST',
    headers:{Authorization:`Bearer ${token}`, Origin:target.origin, 'X-Top-Admin':'1', 'Content-Type':'application/json'},
    body:JSON.stringify(item)
  });
  if (!response.ok && response.status !== 409) throw Error(`${item.accountId}: HTTP ${response.status}`);
  console.log(`${item.accountId}: ${response.status === 409 ? 'already present' : 'added'}`);
}
