import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {openDatabase} from '../server/db.js';
import {seed} from '../server/seed.js';
import {createApp} from '../server/app.js';
import {articleUrl,importArticle,parseArticle} from '../server/article-import.js';
import {importDirectory} from '../deployment/import-directory.mjs';
import {verifyPassword} from '../server/auth.js';

let db,api;const tokens=new Map();
const article='<html><div id="js_content"><p>正文测试<script>alert(1)</script></p><img data-src="https://mmbiz.qpic.cn/a.png"><img src="http://localhost/a"><a href="javascript:alert(1)">文字</a></div></html>';
before(async()=>{db=await openDatabase({memory:true,url:null});await seed(db);api=request(createApp(db,{quiet:true,articleFetcher:async()=>new Response(article,{headers:{'content-type':'text/html'}})}));});
after(async()=>db?.close());
async function call(user,method,path,body,status=200){
 if(!tokens.has(user)){const login=await api.post('/api/v1/auth/login').set('X-Client','miniprogram').send({username:user,password:'Youth2026!'}).expect(200);tokens.set(user,login.body.token);}
 const req=api[method]('/api/v1'+path).set('Authorization','Bearer '+tokens.get(user));if(body!==undefined)req.send(body);
 const result=await req;assert.equal(result.status,status,JSON.stringify(result.body));return result.body;
}
const future=()=>new Date(Date.now()+86400000).toISOString();
const publication=()=>({kind:'publication',title:'老师紧急转载',layoutType:'repost',deadline:future(),reminderHours:0.5,sourceUrl:'https://mp.weixin.qq.com/s/article'});
test('教师发起四类需求，禁止工时及内部挂网；半小时校验',async()=>{
 for(const body of [publication(),{kind:'photo',title:'老师拍摄需求',deadline:future(),location:'报告厅',contact:'老师'},{kind:'design',title:'老师海报需求',complexity:'basic'},{kind:'request',title:'老师原创需求',departmentId:'original'}])await call('teacher','post','/tasks',body,201);
 await call('teacher','post','/tasks',{kind:'work_entry',title:'非法计酬',week:1,personId:'member',hours:2},403);
 await call('teacher','post','/tasks',{...publication(),reminderHours:0.1},422);
});
test('创建相同请求重试返回原ID，不同内容拒绝，同派发和同稿不重复',async()=>{
 const body={...publication(),requestKey:'test-request-unique-key'};
 const a=await call('teacher','post','/tasks',body,201),b=await call('teacher','post','/tasks',body,201);assert.equal(a.id,b.id);
 await call('teacher','post','/tasks',{...body,title:'不同标题'},409);
 const assign={assigneeId:'member',reviewerIds:['minister','minister2'],teacherIds:['teacher','teacher2']};
 await call('minister','post',`/tasks/${a.id}/assign`,assign);await call('minister','post',`/tasks/${a.id}/assign`,assign);
 assert.equal((await db.query("SELECT * FROM events WHERE task_id=$1 AND action='安排排版'",[a.id])).rows.length,1);
 const v=await call('member','post',`/tasks/${a.id}/versions`,{body:'一样的稿件'},201);
 const duplicate=await call('member','post',`/tasks/${a.id}/versions`,{body:'一样的稿件'},201);assert.equal(v.id,duplicate.id);
 const next=await call('member','post',`/tasks/${a.id}/versions`,{body:'真实修改稿件'},201);assert.notEqual(next.id,v.id);
});
test('公众号白名单、跳转重验、大小限制与清洗',async()=>{
 for(const url of ['http://mp.weixin.qq.com/s/a','https://mp.weixin.qq.com.evil.test/s/a','https://127.0.0.1/s/a','https://x:pass@mp.weixin.qq.com/s/a','https://mp.weixin.qq.com:9999/s/a'])assert.throws(()=>articleUrl(url));
 const p=parseArticle(article,'https://mp.weixin.qq.com/s/a');assert.ok(p.previewHtml.includes('mmbiz.qpic.cn'));assert.ok(!p.previewHtml.includes('script'));assert.ok(!p.previewHtml.includes('localhost'));assert.ok(!p.previewHtml.includes('javascript:'));
 await assert.rejects(importArticle('https://mp.weixin.qq.com/s/a',{fetcher:async()=>new Response(null,{status:302,headers:{location:'http://127.0.0.1/private'}})}));
 await assert.rejects(importArticle('https://mp.weixin.qq.com/s/a',{fetcher:async()=>new Response('x'.repeat(2100000),{headers:{'content-type':'text/html'}})}));
 assert.throws(()=>parseArticle('<p>需要验证</p>','https://mp.weixin.qq.com/s/a'));
});
test('公众号查询参数链接可读取，微信验证跳转不误报输入格式且不请求验证页',async()=>{
 const url='https://mp.weixin.qq.com/s?__biz=fixture&tempkey=test-preview&chksm=fixture';
 assert.equal(articleUrl(url),url);
 const imported=await importArticle(url,{fetcher:async requested=>{
  assert.equal(requested,url);return new Response(article,{headers:{'content-type':'text/html'}});
 }});
 assert.match(imported.body,/正文测试/);
 let requests=0;
 await assert.rejects(importArticle(url,{fetcher:async()=>{
  requests++;return new Response(null,{status:302,headers:{location:'/mp/wappoc_appmsgcaptcha?poc_token=fixture'}});
 }}),error=>error.status===422&&error.code==='ARTICLE_WECHAT_VERIFICATION'&&/微信.*验证/.test(error.message)&&!/仅支持/.test(error.message));
 assert.equal(requests,1,'verification page must not be requested');
 assert.throws(()=>parseArticle('<html><h1>环境异常</h1><p>请完成安全验证</p></html>',url),error=>error.code==='ARTICLE_WECHAT_VERIFICATION');
 assert.throws(()=>parseArticle('<html><p>预览链接已过期</p></html>',url),error=>error.code==='ARTICLE_LINK_EXPIRED');
 const redirected=await importArticle(url,{fetcher:async requested=>requested===url
  ?new Response(null,{status:302,headers:{location:'/s/readable-article'}})
  :new Response(article,{headers:{'content-type':'text/html'}})});
 assert.equal(redirected.url,'https://mp.weixin.qq.com/s/readable-article');
 let unsafeRequests=0;
 await assert.rejects(importArticle(url,{fetcher:async()=>{
  unsafeRequests++;return new Response(null,{status:302,headers:{location:'https://evil.test/mp/wappoc_appmsgcaptcha'}});
 }}),error=>error.code==='ARTICLE_UNSAFE_REDIRECT');
 assert.equal(unsafeRequests,1,'untrusted redirect must not be fetched');
});
test('已有链接版读取为正文，批注存在时禁止替换',async()=>{
 const task=await call('teacher','post','/tasks',publication(),201);
 await call('minister','post',`/tasks/${task.id}/assign`,{assigneeId:'member',reviewerIds:['minister','minister2']});
 const v=await call('member','post',`/tasks/${task.id}/versions`,{body:'https://mp.weixin.qq.com/s/article'},201);
 await call('teacher','post',`/tasks/${task.id}/preview`,{versionId:v.id});
 const saved=(await db.query('SELECT * FROM versions WHERE id=$1',[v.id])).rows[0];assert.ok(saved.preview_html.includes('正文测试'));
 await call('minister','post',`/tasks/${task.id}/annotations`,{versionId:v.id,start:0,end:4,quote:'正文测试',body:'修改意见'},201);
 await call('teacher','post',`/tasks/${task.id}/preview`,{versionId:v.id},409);
});
test('批量核定撤销保留工时与封存；越权整批回滚',async()=>{
 const ops=await call('member','post','/tasks',{kind:'work_entry',title:'测试补登工时',personId:'member',week:1,hours:3},201);
 const photo=await call('photo','post','/tasks',{kind:'work_entry',title:'摄制补登工时',personId:'photo',week:1,hours:2},201);
 const logs=(await db.query('SELECT * FROM worklogs WHERE task_id=ANY($1::text[])',[[ops.id,photo.id]])).rows;
 await call('minister','post','/worklogs/confirmation',{ids:logs.map(l=>l.id),confirmed:true},403);
 assert.ok((await db.query('SELECT * FROM worklogs WHERE task_id=ANY($1::text[])',[[ops.id,photo.id]])).rows.every(l=>!l.confirmed));
 const own=logs.find(l=>l.task_id===ops.id);
 await call('minister','post','/worklogs/confirmation',{ids:[own.id],confirmed:true});
 const seal=await call('office','post','/reports/seals',{name:'核定测试封存',from:'2020-01-01',to:'2099-12-31'},201);
 const before=(await db.query('SELECT data FROM seal_rows WHERE seal_id=$1 ORDER BY source_id',[seal.id])).rows;
 await call('minister','post','/worklogs/confirmation',{ids:[own.id],confirmed:false});
 const row=(await db.query('SELECT * FROM worklogs WHERE id=$1',[own.id])).rows[0];assert.equal(row.confirmed,false);assert.equal(row.effective_units,own.effective_units);
 assert.deepEqual((await db.query('SELECT data FROM seal_rows WHERE seal_id=$1 ORDER BY source_id',[seal.id])).rows,before);
 assert.equal((await db.query('SELECT * FROM adjustments WHERE log_id=$1',[own.id])).rows.length,2);
});
test('通讯录开户dry-run、重跑和冲突不覆盖，使用用户指定初始密码',async()=>{
 const people=[{username:'2099000001',name:'导入测试',role:'minister',department_id:'office',position:'主任'}];
 const dry=await importDirectory(db,people);assert.equal(dry.planned.length,1);
 assert.equal((await db.query('SELECT 1 FROM users WHERE username=$1',[people[0].username])).rows.length,0);
 const first=await importDirectory(db,people,{apply:true});assert.equal(first.created.length,1);
 const row=(await db.query('SELECT * FROM users WHERE username=$1',[people[0].username])).rows[0];assert.ok(verifyPassword('123456',row.password_hash));assert.equal(row.role,'minister');
 assert.equal((await importDirectory(db,people,{apply:true,password:'will-not-reset'})).existing.length,1);
 const conflict=await importDirectory(db,[{...people[0],role:'admin'}],{apply:true});assert.equal(conflict.conflicts.length,1);
 assert.equal((await db.query('SELECT password_hash FROM users WHERE id=$1',[row.id])).rows[0].password_hash,row.password_hash);
});
