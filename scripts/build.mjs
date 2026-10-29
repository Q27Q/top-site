import {mkdir,copyFile,cp} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
for(const file of ['index.html','styles.css','app.js','_routes.json','_headers','ab0327335ebef60c568b432188bec2d0.txt']) await copyFile(file,`dist/${file}`);
for(const directory of ['assets','admin']) await cp(directory,`dist/${directory}`,{recursive:true});
await mkdir('dist/data',{recursive:true});
await copyFile('data/accounts.json','dist/data/accounts.json');
// Deliberately exclude the manual investigation fixture, server source and credentials.
console.log('Built static assets into dist; dynamic data comes only from /api/updates.');
