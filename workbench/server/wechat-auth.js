import {createHmac,timingSafeEqual} from 'node:crypto';
import {digest,createSession,verifyPassword} from './auth.js';
import {requireThat} from './domain.js';

// Identity only comes from the native Mini Program cloud-function context.
export function identityMessage({method,path,token='',identity,time,nonce,body}){
 return [method,path,digest(token),identity,time,nonce,digest(JSON.stringify(body??null))].join('\n');
}
export async function verifyWechatRequest(db,req){
 const secret=process.env.WECHAT_GATEWAY_SECRET;
 requireThat(secret?.length>=32,503,'微信关联尚未配置，请先使用账号密码登录');
 const identity=req.get('X-WX-Identity')||'',time=req.get('X-WX-Time')||'',nonce=req.get('X-WX-Nonce')||'',signature=req.get('X-WX-Signature')||'';
 requireThat(identity.length<1000&&/^\d{13}$/.test(time)&&Math.abs(Date.now()-Number(time))<120000&&/^[a-f0-9-]{36}$/.test(nonce)&&/^[a-f0-9]{64}$/.test(signature),403,'微信身份验证失败');
 const token=req.get('Authorization')?.replace(/^Bearer /,'')||'';
 const message=identityMessage({method:req.method,path:req.path,token,identity,time,nonce,body:req.body});
 const expected=createHmac('sha256',secret).update(message).digest();
 requireThat(timingSafeEqual(expected,Buffer.from(signature,'hex')),403,'微信身份验证失败');
 let person;try{person=JSON.parse(Buffer.from(identity,'base64url').toString());}catch{}
 requireThat(person&&person.appId===process.env.WECHAT_APP_ID&&/^wx[a-zA-Z0-9]{16}$/.test(person.appId)&&typeof person.openId==='string'&&/^[A-Za-z0-9_-]{10,128}$/.test(person.openId),403,'微信身份不属于当前小程序');
 await db.transaction(async tx=>{
  await tx.query('DELETE FROM wechat_nonces WHERE expires_at<now()');
  const inserted=await tx.query("INSERT INTO wechat_nonces(nonce,expires_at) VALUES($1,now()+interval '5 minutes') ON CONFLICT DO NOTHING RETURNING nonce",[nonce]);
  requireThat(inserted.rows.length,403,'微信请求已失效，请重试');
 });
 return person;
}
export async function wechatLogin(db,identity){
 return db.transaction(async tx=>{
  const u=(await tx.query(`SELECT u.*,d.name department FROM wechat_bindings b JOIN users u ON u.id=b.user_id LEFT JOIN departments d ON d.id=u.department_id
   WHERE b.app_id=$1 AND b.open_id=$2 AND u.active`,[identity.appId,identity.openId])).rows[0];
  requireThat(u,422,'当前微信尚未关联有效账号，请先用账号密码登录，在“我的”中关联');
  return createSession(tx,u);
 });
}
export async function wechatStatus(db,user,identity){
 const row=(await db.query('SELECT open_id FROM wechat_bindings WHERE app_id=$1 AND user_id=$2',[identity.appId,user.id])).rows[0];
 return {bound:!!row,currentWechat:row?.open_id===identity.openId};
}
export async function bindWechat(db,user,identity,input,unbind=false){
 requireThat(typeof input?.password==='string'&&input.password.length<=200,422,'请输入当前账号密码以确认微信关联');
 return db.transaction(async tx=>{
  const current=(await tx.query('SELECT * FROM users WHERE id=$1 AND active FOR UPDATE',[user.id])).rows[0];
  requireThat(current&&verifyPassword(input.password,current.password_hash),403,'账号密码不正确');
  if(unbind){
   const removed=await tx.query('DELETE FROM wechat_bindings WHERE app_id=$1 AND open_id=$2 AND user_id=$3 RETURNING user_id',[identity.appId,identity.openId,user.id]);
   requireThat(removed.rows.length,409,'只能解除当前微信与此账号的关联');
  }else{
   const existing=(await tx.query('SELECT * FROM wechat_bindings WHERE app_id=$1 AND (open_id=$2 OR user_id=$3)',[identity.appId,identity.openId,user.id])).rows;
   requireThat(existing.every(b=>b.user_id===user.id&&b.open_id===identity.openId),409,'此微信或账号已有其他关联，请先在原账号解除');
   await tx.query('INSERT INTO wechat_bindings(app_id,open_id,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[identity.appId,identity.openId,user.id]);
   const bound=(await tx.query('SELECT user_id FROM wechat_bindings WHERE app_id=$1 AND open_id=$2',[identity.appId,identity.openId])).rows[0];
   requireThat(bound?.user_id===user.id,409,'此微信已有其他关联，请先在原账号解除');
  }
  // No OpenID or password is written to the public task timeline.
  return {bound:!unbind,currentWechat:!unbind};
 });
}
