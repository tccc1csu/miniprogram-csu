// Private config stays in .data; no credential is printed or put into source.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {locateCli} from './cloud-cli.mjs';
const execute=promisify(execFile),root=fileURLToPath(new URL('../..',import.meta.url)),envId='cloud1-d2gd4994t925d1435',name='workbenchGateway';
const cli=await locateCli();
async function command(args,cwd=root){const {stdout}=await execute(process.execPath,[cli,...args,'-e',envId,'--json','--yes'],{cwd,windowsHide:true,timeout:180000,maxBuffer:4000000});return JSON.parse(stdout).data;}
const before=await command(['fn','detail',name]);
const runtime=JSON.parse(await readFile(new URL('../.data/wechat-runtime.json',import.meta.url),'utf8'));
if(runtime.WECHAT_APP_ID!==JSON.parse(await readFile(path.join(root,'project.config.json'),'utf8')).appid||runtime.WECHAT_GATEWAY_SECRET?.length<32)throw new Error('Invalid private WeChat configuration');
const directory=fileURLToPath(new URL('../.data/gateway-deploy/',import.meta.url));await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,'before.json'),JSON.stringify(before),{mode:0o600});
const vars={...Object.fromEntries((before.Environment?.Variables||[]).map(v=>[v.Key,v.Value])),...runtime};
const config={envId,functionRoot:path.join(root,'cloudfunctions'),functions:[{name,handler:before.Handler,runtime:before.Runtime,timeout:before.Timeout,memorySize:before.MemorySize,installDependency:false,envVariables:vars}]};
await writeFile(path.join(directory,'cloudbaserc.json'),JSON.stringify(config),{mode:0o600});
try{await command(['fn','deploy',name,'--force','--install-dependency','false'],directory);}catch{throw new Error('Gateway deploy failed; inspect cloud status. No credentials printed.');}
const after=await command(['fn','detail',name]);
const actual=Object.fromEntries((after.Environment?.Variables||[]).map(v=>[v.Key,v.Value]));
if(after.Status!=='Active'||actual.WECHAT_GATEWAY_SECRET!==vars.WECHAT_GATEWAY_SECRET)throw new Error('Gateway configuration did not become active');
console.log(JSON.stringify({envId,name,status:after.Status,runtime:after.Runtime,identityConfigured:true,codeSize:after.CodeSize}));
