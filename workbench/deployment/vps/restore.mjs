import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {openDatabase} from '../../server/db.js';
const hash=x=>createHash('sha256').update(x).digest('hex');
const quote=x=>'"'+x.replaceAll('"','""')+'"';
export function canonical(x){
 if(typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x))return new Date(x).toISOString().slice(0,19)+'.'+(x.match(/\.(\d+)/)?.[1]||'').padEnd(6,'0')+'Z';
 if(Array.isArray(x))return x.map(canonical);
 if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));return x;
}
const normalizedRows=rows=>JSON.stringify(rows.map(r=>JSON.stringify(canonical(r))).sort());
export async function restoreBackup(db,directory){
 const envelope=JSON.parse(await readFile(path.join(directory,'database.json'),'utf8'));
 if(envelope.format!=='youth-workbench-backup-v1'||hash(JSON.stringify(envelope.snapshot))!==envelope.sha256)throw new Error('Backup checksum mismatch');
 const tables=envelope.snapshot.tables;
 const expected=(await db.query("SELECT tablename FROM pg_tables WHERE schemaname=current_schema() AND tablename!='schema_migrations' ORDER BY tablename")).rows.map(r=>r.tablename);
 if(!tables||JSON.stringify(Object.keys(tables).sort())!==JSON.stringify(expected)||Object.values(tables).some(r=>!Array.isArray(r)))throw new Error('Backup schema version mismatch');
 // Validate all bytes before changing the target. Never follow an arbitrary backup path.
 const payloads=new Map();
 for(const file of tables.files){
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(file.id))throw new Error('Unsafe attachment id');
  const bytes=await readFile(path.join(directory,'files',file.id));
  if(hash(bytes)!==file.sha256||bytes.length!==Number(file.size))throw new Error('Attachment integrity check failed');
  payloads.set(file.id,bytes);
 }
 const result=await db.transaction(async tx=>{
  await tx.query('LOCK TABLE '+expected.map(quote).join(',')+' IN ACCESS EXCLUSIVE MODE');
  // Only migration-created seeds may exist; an initialized app is never overwritten.
  for(const table of expected){
   const n=Number((await tx.query('SELECT count(*) n FROM '+quote(table))).rows[0].n);
   if(n&&(table==='workflow_policy'||table==='publication_defaults'?n!==1:table==='labor_rules'?n!==24:true))throw new Error('Target database is not empty: '+table);
  }
  const changed=(await tx.query(`SELECT
   EXISTS(SELECT 1 FROM workflow_policy WHERE version<>1 OR rate_cents<>1000 OR urgent_factor<>15000 OR photo_window<>48 OR publication_window<>48 OR updated_by IS NOT NULL OR reason<>'业务基准 §5') OR
   EXISTS(SELECT 1 FROM publication_defaults WHERE initialized OR teacher1_id IS NOT NULL OR teacher2_id IS NOT NULL OR reviewer1_id IS NOT NULL OR reviewer2_id IS NOT NULL) AS changed`)).rows[0].changed;
  if(changed)throw new Error('Target database contains modified seed settings');
  await tx.query('CREATE TEMP TABLE restore_seed_labor (LIKE labor_rules INCLUDING DEFAULTS) ON COMMIT DROP');
  const initial=await readFile(new URL('../../server/migrations/002.sql',import.meta.url),'utf8');
  const insert=initial.match(/INSERT INTO labor_rules\([\s\S]*?;/)?.[0];
  if(!insert)throw new Error('Cannot verify migration seeds');
  await tx.query(insert.replace('INSERT INTO labor_rules','INSERT INTO restore_seed_labor'));
  const changedRules=(await tx.query('SELECT EXISTS((SELECT * FROM labor_rules EXCEPT SELECT * FROM restore_seed_labor) UNION ALL (SELECT * FROM restore_seed_labor EXCEPT SELECT * FROM labor_rules)) AS changed')).rows[0].changed;
  if(changedRules)throw new Error('Target database contains modified labor rules');
  const fks=(await tx.query(`SELECT c.conname,t.relname AS tab,c.condeferrable,c.condeferred FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid WHERE c.contype='f' AND c.connamespace=current_schema()::regnamespace`)).rows;
  for(const fk of fks)await tx.query('ALTER TABLE '+quote(fk.tab)+' ALTER CONSTRAINT '+quote(fk.conname)+' DEFERRABLE INITIALLY DEFERRED');
  await tx.query('SET CONSTRAINTS ALL DEFERRED');
  await tx.query('TRUNCATE '+expected.map(quote).join(','));
  for(const table of expected){
   // Production bearer sessions and one-time replay nonces must not cross deployments.
   if(['sessions','wechat_nonces','file_payloads'].includes(table))continue;
   if(tables[table].length)await tx.query('INSERT INTO '+quote(table)+' SELECT * FROM jsonb_populate_recordset(NULL::'+quote(table)+',$1::jsonb)',[JSON.stringify(tables[table])]);
  }
  for(const [id,bytes] of payloads)await tx.query('INSERT INTO file_payloads(file_id,content) VALUES($1,$2)',[id,bytes]);
  await tx.query('SET CONSTRAINTS ALL IMMEDIATE');
  for(const fk of fks)await tx.query('ALTER TABLE '+quote(fk.tab)+' ALTER CONSTRAINT '+quote(fk.conname)+(fk.condeferrable?' DEFERRABLE INITIALLY '+(fk.condeferred?'DEFERRED':'IMMEDIATE'):' NOT DEFERRABLE'));
  for(const table of expected){
   if(table==='file_payloads')continue;
   const rows=(await tx.query('SELECT to_jsonb(t) data FROM '+quote(table)+' t')).rows.map(r=>r.data);
   const source=['sessions','wechat_nonces'].includes(table)?[]:tables[table];
   if(normalizedRows(rows)!==normalizedRows(source))throw new Error('Restored row mismatch '+table);
  }
  for(const [id,bytes] of payloads){const row=(await tx.query('SELECT content FROM file_payloads WHERE file_id=$1',[id])).rows[0];if(!row||hash(row.content)!==hash(bytes))throw new Error('Restored payload mismatch');}
  // BY DEFAULT identity accepts copied versions without moving its own sequence.
  const maximum=Number((await tx.query('SELECT coalesce(max(version),0)::int n FROM workflow_policy')).rows[0].n);
  await tx.query("SELECT setval(pg_get_serial_sequence('workflow_policy','version'),$1,$2)",[Math.max(1,maximum),maximum>0]);
  return {tables:expected.length,sourceRows:Object.values(tables).reduce((n,r)=>n+r.length,0),restoredRows:Object.entries(tables).filter(([t])=>!['sessions','wechat_nonces','file_payloads'].includes(t)).reduce((n,[,r])=>n+r.length,0)+payloads.size,files:payloads.size,foreignKeys:fks.length,clearedSessions:tables.sessions.length,clearedNonces:tables.wechat_nonces.length,revision:envelope.snapshot.revision,verified:true};
 });
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.env.DATABASE_URL||!process.argv[2])throw new Error('DATABASE_URL and backup directory are required');
 const db=await openDatabase();
 try{console.log(JSON.stringify(await restoreBackup(db,path.resolve(process.argv[2]))));}finally{await db.close();}
}
