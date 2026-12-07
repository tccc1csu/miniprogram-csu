import JSZip from 'jszip';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
const source=new URL('../../extensions/article-layout/',import.meta.url),zip=new JSZip();
for(const name of ['manifest.json','background.js','capture.js','bridge.js','popup.html','popup.css','popup.js','README.md'])zip.file(name,await readFile(new URL(name,source)),{date:new Date('2026-11-30T00:00:00Z')});
const output=new URL('../public/downloads/',import.meta.url);await mkdir(output,{recursive:true});
await writeFile(new URL('article-layout-extension.zip',output),await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));
console.log('Packaged article-layout-extension.zip (8 source files, no runtime credentials)');
