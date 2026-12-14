import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {openDatabase} from '../server/db.js';
import {restoreBackup} from '../deployment/vps/restore.mjs';
import {runtimeConfig} from '../server/runtime-config.js';
const hash=x=>createHash('sha256').update(x).digest('hex');
test('production explicitly chooses database and bounded pool; preview disables jobs',()=>{
 assert.throws(()=>runtimeConfig({NODE_ENV:'production'}));
 assert.throws(()=>runtimeConfig({NODE_ENV:'production',DATABASE_PROVIDER:'postgres'}));
 assert.throws(()=>runtimeConfig({NODE_ENV:'production',DATABASE_PROVIDER:'local'}));
 assert.throws(()=>runtimeConfig({DATABASE_POOL_MAX:'100'}));
 assert.throws(()=>runtimeConfig({BACKGROUND_JOBS_ENABLED:'no'}));
 assert.equal(runtimeConfig({NODE_ENV:'production',DATABASE_PROVIDER:'postgres',DATABASE_URL:'postgresql:///x',BACKGROUND_JOBS_ENABLED:'false'}).jobsEnabled,false);
 assert.equal(runtimeConfig({NODE_ENV:'production',DATABASE_PROVIDER:'cloudbase-http'}).jobsEnabled,true);
});
test('migration integrity, FK rollback, attachment restoration, identity and nonempty guard',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'workbench-migration-'));
 const db=await openDatabase({memory:true,url:null}),source=await openDatabase({memory:true,url:null});
 try{
  const bytes=Buffer.from('排版附件验收');
  await source.query("INSERT INTO departments VALUES('office','办公部')");
  await source.query("INSERT INTO users(id,username,name,password_hash,role,department_id,payable) VALUES('original-user','member','原账号','retained-hash','member','office',true)");
  await source.query('UPDATE workflow_policy SET version=7');
  await source.query("INSERT INTO tasks(id,number,title,creator_id,department_id,layout_type,deadline,kind,config_version) VALUES('task','001','原任务','original-user','office',null,null,'design',7)");
  await source.query("INSERT INTO files(id,task_id,owner_id,name,size,sha256,storage_name) VALUES('attachment-1','task','original-user','test.txt',$1,$2,'old-key')",[bytes.length,hash(bytes)]);
  await source.query("INSERT INTO sessions VALUES('old-token','original-user','2027-01-01T00:00:00Z')");
  await source.query("INSERT INTO wechat_bindings(app_id,open_id,user_id) VALUES('app','openid','original-user')");
  await source.query("INSERT INTO worklogs(id,task_id,user_id,department_id,kind,rule_name,base_units,effective_units,rate_cents,rule_version) VALUES('log','task','original-user','office','design','核定样例',30000,40000,1000,7)");
  await source.query("INSERT INTO report_seals(id,name,created_by,start_date,end_date) VALUES('seal','原封存','original-user','2026-12-01','2026-12-31')");
  await source.query("INSERT INTO seal_rows VALUES('seal','log','{\"effective_units\":30000}'::jsonb)");
  await source.query("INSERT INTO adjustments(id,log_id,old_units,new_units,reason,actor_id) VALUES('adjustment','log',30000,40000,'核定原因','original-user')");
  const tables={};for(const {tablename} of (await source.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename!='schema_migrations' ORDER BY tablename")).rows)tables[tablename]=(await source.query('SELECT to_jsonb(t) data FROM "'+tablename+'" t')).rows.map(r=>r.data);
  await mkdir(path.join(directory,'files'));await writeFile(path.join(directory,'files','attachment-1'),bytes);
  async function save(){const snapshot={revision:3,tables};await writeFile(path.join(directory,'database.json'),JSON.stringify({format:'youth-workbench-backup-v1',snapshot,sha256:hash(JSON.stringify(snapshot))}));}
  await save();
  const original=await readSeed();
  await db.query('UPDATE workflow_policy SET urgent_factor=16000');await assert.rejects(restoreBackup(db,directory),/modified seed/);await db.query('UPDATE workflow_policy SET urgent_factor=15000');
  const oldUnits=(await db.query('SELECT units FROM labor_rules WHERE id=1')).rows[0].units;await db.query('UPDATE labor_rules SET units=90001 WHERE id=1');await assert.rejects(restoreBackup(db,directory),/modified labor/);await db.query('UPDATE labor_rules SET units=$1 WHERE id=1',[oldUnits]);
  const valid=JSON.parse(await readFile(path.join(directory,'database.json'),'utf8'));valid.sha256='0'.repeat(64);
  await writeFile(path.join(directory,'database.json'),JSON.stringify(valid));await assert.rejects(restoreBackup(db,directory),/checksum/);assert.deepEqual(await readSeed(),original);await save();
  await rm(path.join(directory,'files','attachment-1'));await assert.rejects(restoreBackup(db,directory),/ENOENT/);assert.deepEqual(await readSeed(),original);await writeFile(path.join(directory,'files','attachment-1'),bytes);
  tables.wechat_bindings[0].user_id='missing-user';await save();await assert.rejects(restoreBackup(db,directory));assert.deepEqual(await readSeed(),original);
  tables.wechat_bindings[0].user_id='original-user';await save();
  await writeFile(path.join(directory,'files','attachment-1'),'corrupt');await assert.rejects(restoreBackup(db,directory),/integrity/);assert.deepEqual(await readSeed(),original);
  await writeFile(path.join(directory,'files','attachment-1'),bytes);
  const result=await restoreBackup(db,directory);assert(result.verified);assert.equal(result.files,1);
  assert.equal((await db.query('SELECT password_hash FROM users')).rows[0].password_hash,'retained-hash');
  assert.equal((await db.query('SELECT * FROM sessions')).rows.length,0);
  assert.equal((await db.query('SELECT * FROM wechat_bindings')).rows.length,1);
  assert.equal((await db.query('SELECT data FROM seal_rows')).rows[0].data.effective_units,30000);
  assert.equal((await db.query('SELECT effective_units FROM worklogs')).rows[0].effective_units,40000);
  assert.equal((await db.query('SELECT reason FROM adjustments')).rows[0].reason,'核定原因');
  assert.equal((await db.query("SELECT nextval(pg_get_serial_sequence('workflow_policy','version')) n")).rows[0].n,8);
  assert.equal((await db.query("SELECT count(*)::int n FROM pg_constraint WHERE contype='f' AND condeferrable")).rows[0].n,0);
  await assert.rejects(restoreBackup(db,directory),/not empty/);
  async function readSeed(){return (await db.query('SELECT version FROM workflow_policy')).rows;}
 }finally{await db.close();await source.close();await rm(directory,{recursive:true,force:true});}
});
