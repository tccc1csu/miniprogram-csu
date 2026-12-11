import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import request from 'supertest';
import {openDatabase} from '../server/db.js';
import {seed} from '../server/seed.js';
import {hashPassword} from '../server/auth.js';
import {identityMessage} from '../server/wechat-auth.js';
import {createApp} from '../server/app.js';
let db,api;const tokens=new Map();
const secret='test-only-'+randomUUID(),appId='wx1234567890abcdef',openId='wechat_test_identity_001';
before(async()=>{db=await openDatabase({memory:true,url:null});await seed(db);process.env.WECHAT_GATEWAY_SECRET=secret;process.env.WECHAT_APP_ID=appId;api=request(createApp(db,{quiet:true}));await db.query("INSERT INTO users(id,username,name,password_hash,role,payable) VALUES('teacher3','teacher3','替补老师',$1,'teacher',false)",[hashPassword('Youth2026!')]);});
after(async()=>{await db?.close();delete process.env.WECHAT_GATEWAY_SECRET;delete process.env.WECHAT_APP_ID;});
async function call(user,method,path,body,status=200,headers={}){if(user&&!tokens.has(user)){const r=await api.post('/api/v1/auth/login').set('X-Client','miniprogram').send({username:user,password:'Youth2026!'}).expect(200);tokens.set(user,r.body.token);}const req=api[method]('/api/v1'+path);if(user)req.set('Authorization','Bearer '+tokens.get(user));req.set(headers);if(body!==undefined)req.send(body);const r=await req;assert.equal(r.status,status,JSON.stringify(r.body));return r.body;}
const future=()=>new Date(Date.now()+86400000).toISOString();
test('当前老师改派保留内审和批注，旧老师与过期请求拒绝，已通过阶段锁定',async()=>{
 const t=await call('minister','post','/tasks',{kind:'publication',title:'审核改派场景',layoutType:'basic',deadline:future()},201);
 await call('minister','post',`/tasks/${t.id}/assign`,{assigneeId:'member',reviewerIds:['minister','minister2'],teacherIds:['teacher','teacher2']});
 const v=await call('member','post',`/tasks/${t.id}/versions`,{body:'审核稿件',previewHtml:'<p>审核稿件</p><img src="https://mmbiz.qpic.cn/test.png" style="width:80%;margin:12px auto"/>'},201);
 await call('minister','post',`/tasks/${t.id}/annotations`,{versionId:v.id,anchorType:'image',imageIndex:0,body:'图片留白'},201);
 await call('minister','post',`/tasks/${t.id}/reviews`,{versionId:v.id,stage:'internal',decision:'approve'});
 const route={teacherIds:['teacher3','teacher2'],expectedTeacherIds:['teacher','teacher2'],expectedVersionId:v.id,reason:'改由事项负责老师审核'};
 await call('teacher','put',`/tasks/${t.id}/teachers`,route);
 await call('teacher','post',`/tasks/${t.id}/reviews`,{versionId:v.id,stage:'teacher1',decision:'approve'},403);
 await call('minister','put',`/tasks/${t.id}/teachers`,route,409);
 const d=await call('teacher3','get',`/tasks/${t.id}`);assert.equal(d.task.state,'teacher1');assert.equal(d.annotations.length,1);assert.equal(d.reviews[0].stage,'internal');
 await call('teacher3','post',`/tasks/${t.id}/reviews`,{versionId:v.id,stage:'teacher1',decision:'approve'});
 await call('minister','put',`/tasks/${t.id}/teachers`,{...route,teacherIds:['teacher','teacher2'],expectedTeacherIds:['teacher3','teacher2']},409);
 assert.ok((await db.query("SELECT detail FROM events WHERE task_id=$1 AND action='调整两审老师'",[t.id])).rows[0].detail.includes(route.reason));
});
test('外部作者和多站，外部无工时，内部署名与工时归属独立',async()=>{
 const t=await call('editor','post','/tasks',{kind:'web_article',title:'多站外部作者',lines:[{title:'校外投稿',sites:['院网','学工网'],original:true,authorLabel:'来稿同学（校外）'}],reviewerIds:['editor']},201);
 await call('office','post',`/tasks/${t.id}/actions/assign`,{assigneeId:'office2'});
 await call('office2','post',`/tasks/${t.id}/actions/submit`,{body:'已挂网'});
 const d=await call('editor','get',`/tasks/${t.id}`);assert.equal(d.lines.length,2);assert.ok(d.lines.every(l=>l.author_name==='来稿同学（校外）'&&!l.author_id));
 await call('editor','post',`/tasks/${t.id}/actions/acceptance`,{versionId:d.task.version.id,decision:'approve'});
 const logs=(await db.query('SELECT * FROM worklogs WHERE task_id=$1',[t.id])).rows;assert.equal(logs.filter(l=>l.kind==='creator').length,0);assert.equal(logs.filter(l=>l.kind==='coordinator').length,2);
});
test('兄弟供稿先采编审核，待审不能派发，退回重交后只入列一次且不双计',async()=>{
 const t=await call('external','post','/tasks',{kind:'web_article',title:'兄弟组织挂网供稿',lines:[{title:'组织新闻',sites:['院网','升华网'],original:true,authorLabel:'学生会张同学'}]},201);
 await call('office','post',`/tasks/${t.id}/actions/assign`,{assigneeId:'office2'},409);
 const v=await call('external','post',`/tasks/${t.id}/source`,{body:'请审核原稿'},201);
 await call('office','post',`/tasks/${t.id}/actions/editorial`,{versionId:v.id,decision:'approve'},403);
 await call('editor','post',`/tasks/${t.id}/actions/editorial`,{versionId:v.id,decision:'reject',reason:'补充时间地点'});
 const second=await call('external','post',`/tasks/${t.id}/source`,{body:'补充后的新闻稿'},201);
 await call('editor','post',`/tasks/${t.id}/actions/editorial`,{versionId:second.id,decision:'approve'});
 await call('editor','post',`/tasks/${t.id}/actions/editorial`,{versionId:second.id,decision:'approve'},409);
 assert.equal((await db.query("SELECT * FROM outbox WHERE task_id=$1 AND event=$2 AND recipient_id='external'",[t.id,'source-approved:'+second.id])).rows.length,1);
 await call('office','post',`/tasks/${t.id}/actions/assign`,{assigneeId:'office2'});
 await call('office2','post',`/tasks/${t.id}/actions/submit`,{body:'两个网站完成'});
 const d=await call('editor','get',`/tasks/${t.id}`);assert.equal(d.task.version.number,3);assert.equal(d.task.state,'acceptance');
 await call('editor','post',`/tasks/${t.id}/actions/acceptance`,{versionId:d.task.version.id,decision:'approve'});
 assert.equal((await db.query('SELECT * FROM archives WHERE task_id=$1',[t.id])).rows.length,1);
 assert.equal((await db.query("SELECT * FROM worklogs WHERE task_id=$1 AND kind='creator'",[t.id])).rows.length,0);
 const outside=await call('external','get',`/tasks/${t.id}`);assert.equal(outside.lines[0].author_name,'学生会张同学');assert.deepEqual(outside.contributions,[]);
});
test('采编通过通知发起人，办公部无部长时提醒干事，管理员代审工时记入采编部长',async()=>{
 const t=await call('external','post','/tasks',{kind:'web_article',title:'代审归属场景',lines:[{title:'青志部新闻',sites:['院网'],original:true,authorLabel:'青志部同学'}]},201);
 const v=await call('external','post',`/tasks/${t.id}/source`,{body:'待代审稿件'},201);
 await db.query("UPDATE users SET active=false WHERE id='office'");
 try{
  await call('admin','post',`/tasks/${t.id}/actions/editorial`,{versionId:v.id,decision:'approve'});
 }finally{
  await db.query("UPDATE users SET active=true WHERE id='office'");
 }
 assert.equal((await call('editor','get',`/tasks/${t.id}`)).task.state,'awaiting_assignment');
 assert.ok((await db.query('SELECT 1 FROM outbox WHERE task_id=$1 AND event=$2 AND recipient_id=$3',[t.id,'editorial:'+v.id,'office2'])).rows.length);
 assert.ok((await db.query("SELECT 1 FROM outbox WHERE task_id=$1 AND event=$2 AND recipient_id='external'",[t.id,'source-approved:'+v.id])).rows.length);
 assert.ok((await db.query("SELECT 1 FROM events WHERE task_id=$1 AND action LIKE '管理员代审%' AND detail='采编部部长'",[t.id])).rows.length);
 await call('office','post',`/tasks/${t.id}/actions/assign`,{assigneeId:'office2'});
 await call('office2','post',`/tasks/${t.id}/actions/submit`,{body:'已挂网'});
 const d=await call('office','get',`/tasks/${t.id}`);
 await call('office','post',`/tasks/${t.id}/actions/acceptance`,{versionId:d.task.version.id,decision:'approve'});
 const logs=(await db.query("SELECT * FROM worklogs WHERE task_id=$1 AND kind='reviewer'",[t.id])).rows;
 assert.equal(logs.length,1);assert.equal(logs[0].user_id,'editor');
});
function signed(user,method,path,body={},identityValue={appId,openId}){const identity=Buffer.from(JSON.stringify(identityValue)).toString('base64url'),time=String(Date.now()),nonce=randomUUID();const signature=createHmac('sha256',secret).update(identityMessage({method:method.toUpperCase(),path,token:tokens.get(user)||'',identity,time,nonce,body})).digest('hex');return {'X-WX-Identity':identity,'X-WX-Time':time,'X-WX-Nonce':nonce,'X-WX-Signature':signature};}
test('微信绑定必须可信签名及密码，一微信一账号，防重放，失效账号不可登录',async()=>{
 await call('member','get','/auth/me');
 await call('member','post','/auth/wechat/bind',{openId,password:'Youth2026!'},403);
 const body={password:'Youth2026!'},headers=signed('member','post','/auth/wechat/bind',body);
 await call('member','post','/auth/wechat/bind',body,200,headers);
 await call('member','post','/auth/wechat/bind',body,403,headers);
 const result=await call(null,'post','/auth/wechat/login',{},200,signed(null,'post','/auth/wechat/login',{}));assert.equal(result.user.id,'member');assert.ok(result.token);
 await call('minister','get','/auth/me');await call('minister','post','/auth/wechat/bind',body,409,signed('minister','post','/auth/wechat/bind',body));
 await db.query("UPDATE users SET active=false WHERE id='member'");
 await call(null,'post','/auth/wechat/login',{},422,signed(null,'post','/auth/wechat/login',{}));
 await db.query("UPDATE users SET active=true WHERE id='member'");
 await call('member','post','/auth/wechat/unbind',body,200,signed('member','post','/auth/wechat/unbind',body));
 await call(null,'post','/auth/wechat/login',{},422,signed(null,'post','/auth/wechat/login',{}));
});
