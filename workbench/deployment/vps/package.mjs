// Build locally first. A small allowlist, never a copy of the workspace.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
const inputs=['package.json','package-lock.json','server','dist','deployment/vps'];
await readFile('dist/index.html');
await mkdir('.data/vps-migration',{recursive:true});
const archive=path.resolve('.data/vps-migration/workbench-release.tgz');
const packed=spawnSync('tar',['-czf',archive,...inputs],{encoding:'utf8'});
if(packed.status!==0)throw new Error(packed.stderr||'Packaging failed');
const listing=spawnSync('tar',['-tzf',archive],{encoding:'utf8'});if(listing.status!==0)throw new Error('Cannot inspect archive');
const entries=listing.stdout.trim().split(/\r?\n/);
for(const entry of entries){if(entry.split('/').some(p=>p==='..'||p==='.data'||p==='.env'||p==='node_modules'||p==='.git')||/\.(pem|key|pfx)$/.test(entry)||!inputs.some(p=>entry===p||entry.startsWith(p+'/')))throw new Error('Unsafe package entry '+entry);}
const sha256=createHash('sha256').update(await readFile(archive)).digest('hex');
await writeFile(archive+'.sha256',sha256+'  workbench-release.tgz\n');
console.log(JSON.stringify({archive,sha256,entries:entries.length,allowlist:inputs}));
