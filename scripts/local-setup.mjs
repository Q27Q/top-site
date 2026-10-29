import {randomBytes} from 'node:crypto';
import {writeFile,access} from 'node:fs/promises';
try{await access('.dev.vars');console.log('Existing local vars retained.');}
catch{await writeFile('.dev.vars',`APP_ENV=local\nLOCAL_DEV_TOKEN=${randomBytes(32).toString('hex')}\n`);console.log('Created ignored .dev.vars with a local-only token. Never upload it to Cloudflare.');}
