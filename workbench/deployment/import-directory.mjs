import ExcelJS from 'exceljs';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hashPassword} from '../server/auth.js';
import {openCloudDatabase} from '../server/cloud-db.js';

const departments={'摄制部':'photography','采编部':'editorial','原创部':'original','美编部':'art','运营部':'operations','办公部':'office'};
export async function readDirectory(filename){
 const workbook=new ExcelJS.Workbook();await workbook.xlsx.readFile(filename);
 const sheet=workbook.worksheets[0],people=[],seen=new Set();let department;
 const value=(row,column)=>{const v=row.getCell(column).value;return String(v?.result??v?.text??v??'').trim();};
 sheet.eachRow((row,index)=>{
  if(index===1)return;
  const label=value(row,1);if(label)department=departments[label];
  const name=value(row,2),username=value(row,4),position=value(row,10);
  if(!name&&!username)return;
  if(!department||!/^\d{6,30}$/.test(username)||!['主任','部长','干事'].includes(position))throw new Error('通讯录第 '+index+' 行的部门、学号或职务不完整');
  if(seen.has(username))throw new Error('通讯录含重复学号：第 '+index+' 行');seen.add(username);
  people.push({name,username,department_id:department,position,role:position==='干事'?'member':'minister'});
 });
 if(!people.length)throw new Error('通讯录为空');return people;
}
export async function importDirectory(db,people,{apply=false,password='123456'}={}){
 return db.transaction(async tx=>{
  const report={created:[],existing:[],conflicts:[],planned:[]};
  for(const person of people){
   const old=(await tx.query('SELECT id,name,role,department_id FROM users WHERE username=$1',[person.username])).rows[0];
   if(old){
    if(old.name!==person.name||old.role!==person.role||old.department_id!==person.department_id)report.conflicts.push({...person,id:old.id,reason:'现有账号姓名或职责不同，未覆盖'});
    else report.existing.push({...person,id:old.id});continue;
   }
   if(!apply){report.planned.push(person);continue;}
   const id=randomUUID();
   await tx.query('INSERT INTO users(id,username,name,role,department_id,payable,password_hash) VALUES($1,$2,$3,$4,$5,true,$6)',
    [id,person.username,person.name,person.role,person.department_id,hashPassword(password)]);
   report.created.push({...person,id});
  }
  return report;
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const filename=process.argv[2];if(!filename)throw new Error('用法：node deployment/import-directory.mjs <本机xlsx> [--apply]');
 const runtime=JSON.parse(await readFile(new URL('../.data/cloud-runtime.json',import.meta.url),'utf8'));
 const people=await readDirectory(filename),db=await openCloudDatabase({envId:runtime.envId,key:runtime.key});
 try{
  const report=await importDirectory(db,people,{apply:process.argv.includes('--apply')});
  const directory=new URL('../.data/directory-import/',import.meta.url);await mkdir(directory,{recursive:true});
  const target=new URL(Date.now()+'.json',directory);await writeFile(target,JSON.stringify({at:new Date().toISOString(),...report},null,2),{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({total:people.length,created:report.created.length,existing:report.existing.length,conflicts:report.conflicts.length,planned:report.planned.length,privateReport:target.pathname}));
 }finally{await db.close();}
}
