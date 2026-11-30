import {z} from 'zod';
import {digest} from './auth.js';
import {requireThat} from './domain.js';

// The key and the created task commit together, including when CloudBase retries a CAS.
export async function createOnce(db,user,input,create){
 const {requestKey,...body}=input||{};
 if(requestKey===undefined)return create(db,user,body);
 const key=z.string().min(16).max(100).regex(/^[A-Za-z0-9_-]+$/).parse(requestKey);
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
  ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
 const hash=digest(JSON.stringify(canonical(body)));
 return db.transaction(async tx=>{
  const old=(await tx.query('SELECT digest,result FROM request_keys WHERE user_id=$1 AND key=$2',[user.id,key])).rows[0];
  if(old){requireThat(old.digest===hash,409,'该提交已处理，内容发生变化；请刷新核对原任务');return old.result;}
  const result=await create({...db,...tx,transaction:fn=>fn(tx)},user,body);
  await tx.query('INSERT INTO request_keys(user_id,key,digest,result) VALUES($1,$2,$3,$4)',[user.id,key,hash,JSON.stringify(result)]);
  return result;
 });
}
