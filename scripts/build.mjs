import {createHash} from 'node:crypto';
import {mkdir,copyFile,cp,readFile,writeFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
let index=await readFile('index.html','utf8');
for(const asset of ['styles.css','app.js']){
  const bytes=await readFile(asset);
  const version=createHash('sha256').update(bytes).digest('hex').slice(0,12);
  index=index.replace(`"${asset}"`,`"${asset}?v=${version}"`);
  await writeFile(`dist/${asset}`,bytes);
}
await writeFile('dist/index.html',index);
for(const file of ['_routes.json','_headers','ab0327335ebef60c568b432188bec2d0.txt']) await copyFile(file,`dist/${file}`);
for(const directory of ['assets','admin']) await cp(directory,`dist/${directory}`,{recursive:true});
await mkdir('dist/data',{recursive:true});
await copyFile('data/accounts.json','dist/data/accounts.json');
// Deliberately exclude the manual investigation fixture, server source and credentials.
console.log('Built static assets into dist; dynamic data comes only from /api/updates.');
