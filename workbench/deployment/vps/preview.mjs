// Private SSH + local HTTPS preview. No public tunnel or credentials in code.
import {spawn,spawnSync} from 'node:child_process';
import {readFile,access,mkdir} from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
const directory=path.resolve('.data/vps-migration');
await mkdir(directory,{recursive:true});
const key=path.join(directory,'localhost.key'),cert=path.join(directory,'localhost.crt');
const windows=process.platform==='win32';
try{await access(key);await access(cert);}catch{
 const result=spawnSync(windows?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','30','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{encoding:'utf8'});
 if(result.status!==0)throw new Error('Cannot create local preview certificate: '+result.stderr);
}
const ssh=spawn(windows?'C:/Program Files/Git/usr/bin/ssh.exe':'ssh',['-N','-L','127.0.0.1:3301:127.0.0.1:3001','-o','BatchMode=yes','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=30','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+path.join(directory,'known_hosts'),'-i',path.join(directory,'id_ed25519'),'admin@47.117.50.100'],{stdio:['ignore','ignore','pipe']});
ssh.stderr.on('data',data=>process.stderr.write(data));
const server=https.createServer({key:await readFile(key),cert:await readFile(cert)},(request,response)=>{
 const upstream=http.request({hostname:'127.0.0.1',port:3301,path:request.url,method:request.method,headers:request.headers},result=>{response.writeHead(result.statusCode,result.headers);result.pipe(response);});
 upstream.on('error',()=>{if(!response.headersSent)response.writeHead(502,{'Content-Type':'text/plain; charset=utf-8'});response.end('SSH tunnel is not ready');});
 request.pipe(upstream);
});
server.listen(3443,'127.0.0.1',()=>console.log('Private preview: https://localhost:3443 (local self-signed certificate). Ctrl+C closes the preview; the VPS keeps running.'));
ssh.on('exit',code=>{server.close();process.exitCode=code||0;});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{ssh.kill();server.close();});
server.on('error',error=>{console.error(error.code);ssh.kill();process.exitCode=1;});
