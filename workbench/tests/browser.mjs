import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
import {openDatabase} from '../server/db.js';
import {seed} from '../server/seed.js';
import {createApp} from '../server/app.js';

const data=await mkdtemp(path.join(tmpdir(),'youth-browser-'));
const db=await openDatabase({memory:true,url:null});
let server,browser;
try{
 await seed(db);
 const app=createApp(db,{uploadDir:path.join(data,'uploads'),articleFetcher:async url=>new URL(url).searchParams.has('tempkey')
  ?new Response(null,{status:302,headers:{location:'/mp/wappoc_appmsgcaptcha?poc_token=fixture'}})
  :new Response('<div id="js_content"><h2>公众号读取验收</h2><p>这是从受控测试页面读取的文章正文。</p></div>',{headers:{'content-type':'text/html'}})});
 server=await new Promise((resolve,reject)=>{const listener=app.listen(0,'127.0.0.1',()=>resolve(listener));listener.on('error',reject);});
 const address='http://127.0.0.1:'+server.address().port;
 const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
 browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||(existsSync(edge)?edge:undefined)});
 await mkdir('artifacts',{recursive:true});
 const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
 await context.route('https://mmbiz.qpic.cn/fixture.png',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a26kAAAAASUVORK5CYII=','base64')}));
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const title='浏览器验收 · 校运会推文';
 const wait=locator=>locator.waitFor({state:'visible',timeout:10000});
 page.setDefaultTimeout(10000);
 async function signIn(label,route='home'){
  await context.clearCookies();await page.goto(address+'/#'+route);
  await page.reload();
  await page.getByText('本地演示 · 选择身份',{exact:true}).click();
  await page.getByRole('button',{name:label,exact:true}).click();
  await wait(page.locator('nav[aria-label="主导航"]'));
 }
 // Exercise the teacher entry and real form submit path; article bytes are a
 // deterministic fixture so this UI regression never depends on WeChat access.
 await signIn('一审老师');await page.getByRole('button',{name:'新建需求'}).click();
 await page.getByLabel('业务类型').waitFor();assert.equal(await page.getByLabel('业务类型').locator('option').count(),5);
 await page.getByLabel('任务标题').fill('浏览器验收 · 老师临时转载');
 await page.getByLabel('排版类型').selectOption('repost');
 await page.getByLabel('公众号原文链接（转载可填）').fill('https://mp.weixin.qq.com/s/browser-fixture');
 const reminder=page.getByLabel('提前提醒（小时）');assert.equal(await reminder.getAttribute('step'),'0.5');
 await reminder.fill('0.5');
 await page.getByRole('dialog').locator('form').evaluate(form=>{form.requestSubmit();form.requestSubmit();});
 await wait(page.getByRole('heading',{name:'浏览器验收 · 老师临时转载'}));
 const teacherRoute=new URL(page.url()).hash.slice(1);
 const created=(await db.query('SELECT * FROM tasks WHERE title=$1',['浏览器验收 · 老师临时转载'])).rows;
 assert.equal(created.length,1,'double submit created duplicate tasks');assert.equal(Number(created[0].reminder_hours),0.5);
 await signIn('运营部长',teacherRoute);await page.getByRole('button',{name:'安排排版'}).click();
 await page.getByRole('combobox',{name:'承接人',exact:true}).selectOption('member');
 await page.getByLabel('审校部长 1').selectOption('minister');await page.getByLabel('审校部长 2').selectOption('minister2');
 await page.getByRole('button',{name:'确认派发'}).click();await wait(page.getByRole('status').getByText('已安排排版'));
 await signIn('排版干事',teacherRoute);await page.getByRole('button',{name:'提交稿件'}).click();
 await page.getByLabel('公众号文章链接').fill('https://mp.weixin.qq.com/s/browser-fixture');
 await page.getByRole('button',{name:'读取文章正文',exact:true}).click();
 await wait(page.getByText('已载入富文本。编辑正文会改用纯文本预览。'));
 assert.match(await page.getByRole('dialog').locator('textarea[name="body"]').inputValue(),/文章正文/);
 // Match the real preview-link failure: WeChat redirects /s?... to its
 // verification page. Keep the existing body and exercise the paste route.
 const temporary='https://mp.weixin.qq.com/s?__biz=fixture&tempkey=preview-test&chksm=fixture';
 await page.getByLabel('公众号文章链接').fill(temporary);
 const bodyInput=page.getByRole('dialog').locator('textarea[name="body"]');
 const existingBody=await bodyInput.inputValue();
 // Honor the article endpoint's per-user cooldown between separate reads.
 await new Promise(resolve=>setTimeout(resolve,3100));
 await page.getByRole('button',{name:'读取文章正文',exact:true}).click();
 await wait(page.getByRole('alert').filter({hasText:'微信要求安全验证'}));
 assert.equal(await bodyInput.inputValue(),existingBody,'failed import cleared existing manuscript');
 const original=page.getByRole('link',{name:'打开公众号原文',exact:true});assert.equal(await original.getAttribute('href'),temporary);
 await page.getByRole('button',{name:'转到正文粘贴',exact:true}).click();
 assert.equal(await bodyInput.evaluate(el=>el===document.activeElement),true);
 await page.screenshot({path:'artifacts/article-verification-help.png',fullPage:true});
 await bodyInput.evaluate(element=>{
  const clipboardData=new DataTransfer();
  clipboardData.setData('text/html','<div id="js_content"><h2>公众号读取验收</h2><p>从原文复制导入的正文。</p><img data-src="https://mmbiz.qpic.cn/fixture.png"><script>window.unsafeArticle=true</script></div>');
  clipboardData.setData('text/plain','公众号读取验收从原文复制导入的正文。');
  element.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
 });
 await page.getByText('已载入富文本。编辑正文会改用纯文本预览。',{exact:true}).waitFor();await page.getByRole('button',{name:'提交内审'}).click();await wait(page.locator('.article-copy'));
 assert.match(await page.locator('.article-copy').innerText(),/公众号读取验收/);
 assert.match(await page.locator('.article-copy').innerText(),/从原文复制导入的正文/);
 assert.equal(await page.locator('.article-copy script').count(),0);
 assert.equal(await page.locator('.article-copy img').getAttribute('src'),'https://mmbiz.qpic.cn/fixture.png');
 assert.equal(await page.evaluate(()=>window.unsafeArticle),undefined);
 await signIn('运营部长',teacherRoute);
 await page.locator('.article-copy').evaluate(element=>{
  const range=document.createRange();range.selectNodeContents(element.querySelector('h2'));
  const selection=element.getRootNode().getSelection?.()||window.getSelection();selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'));
 });
 await page.getByRole('button',{name:'添加批注'}).click();await page.getByLabel('批注意见').fill('复制导入后仍可审阅');
 await page.getByRole('button',{name:'保存批注'}).click();await wait(page.getByRole('button',{name:/复制导入后仍可审阅/}));
 const info=page.locator('details').filter({has:page.locator('summary').filter({hasText:'任务信息与备注'})});
 assert.equal(await info.getAttribute('open'),null,'task metadata must start collapsed');
 assert.ok(await page.locator('.article-copy').evaluate(el=>!!(el.getRootNode().host.compareDocumentPosition(document.querySelector('details'))&Node.DOCUMENT_POSITION_FOLLOWING)));
 await page.screenshot({path:'artifacts/desktop-refinements.png',fullPage:true});
 await signIn('需求方');await page.getByRole('button',{name:'新建需求'}).click();
 await page.getByLabel('任务标题').fill(title);await page.getByLabel('需求说明').fill('浏览器验证，不使用真实任务。');
 await page.getByLabel('供稿与素材').setInputFiles({name:'供稿.txt',mimeType:'text/plain',buffer:Buffer.from('供稿材料')});
 await page.getByRole('button',{name:'提交需求'}).click();await wait(page.getByRole('heading',{name:title}));
 await wait(page.getByText('供稿.txt').first());const route=new URL(page.url()).hash.slice(1);assert.match(route,/^task\//);
 await signIn('采编部长',route);await page.getByRole('button',{name:'处理采编审核'}).click();
 await page.getByRole('button',{name:'确认意见'}).click();await wait(page.getByRole('status').getByText('审核已通过'));
 await signIn('运营部长',route);await page.getByRole('button',{name:'安排排版'}).click();
 await page.getByRole('combobox',{name:'承接人',exact:true}).selectOption('member');await page.getByLabel('审校部长 1').selectOption('minister');await page.getByLabel('审校部长 2').selectOption('minister2');await page.getByRole('button',{name:'确认派发'}).click();await wait(page.getByRole('status').getByText('已安排排版'));
 await signIn('排版干事',route);await page.getByRole('button',{name:'提交稿件'}).click();await page.getByLabel('导入文章 HTML').setInputFiles({
  name:'公众号预览.html',mimeType:'text/html',buffer:Buffer.from('<main id="js_content"><h2>校运会</h2><p>活动顺利结束，感谢志愿者。</p></main>')
 });await page.getByText('已载入富文本。编辑正文会改用纯文本预览。',{exact:true}).waitFor();await page.getByRole('button',{name:'提交内审'}).click();await wait(page.getByRole('status').getByText('新版本已提交内审'));
 await signIn('运营部长',route);
 await wait(page.locator('.article-copy'));
 await page.locator('.article-copy').evaluate(element=>{
  const text=element.querySelector('h2').firstChild;
  const range=document.createRange();range.setStart(text,0);range.setEnd(text,3);
  const selection=element.getRootNode().getSelection?.()||window.getSelection();selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'));
 });
 await page.getByRole('button',{name:'添加批注'}).click();
 await page.getByLabel('批注意见').fill('建议明确活动名称');
 await page.getByRole('button',{name:'保存批注'}).click();
 await wait(page.getByRole('button',{name:/建议明确活动名称/}));
 await page.getByRole('button',{name:/建议明确活动名称/}).click();
 assert.equal(await page.getByRole('button',{name:/建议明确活动名称/}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.evaluate(()=>CSS.highlights.get('article-active-comment')?.size),1);
 await page.getByRole('button',{name:'处理审核'}).click();await page.getByRole('button',{name:'确认意见'}).click();await wait(page.getByRole('status').getByText('审核已通过'));
 for(const [label,stage] of [['一审老师','老师一审'],['二审老师','老师二审']]){
  await signIn(label,route);
  await page.getByRole('button',{name:'处理审核'}).click();await wait(page.getByRole('dialog',{name:stage}));await page.getByLabel('审校意见').fill(stage+'通过');await page.getByRole('button',{name:'确认意见'}).click();await wait(page.getByRole('status').getByText('审核已通过'));
 }
 await signIn('排版干事',route);await page.getByRole('button',{name:'确认发布'}).click();await page.getByLabel('正式发布链接').fill('https://example.org/published');await page.getByRole('button',{name:'确认并自动归档'}).click();await page.locator('summary').filter({hasText:'任务信息与备注'}).click();await wait(page.getByRole('link',{name:'正式发布成果'}));await wait(page.getByRole('heading',{name:'归档稿件'}));
 await page.screenshot({path:'artifacts/desktop-task.png',fullPage:true});
 await page.getByRole('link',{name:'成果档案',exact:true}).click();await page.getByLabel('按部门筛选档案').selectOption('operations');await page.getByLabel('按学期筛选档案').selectOption({index:1});await wait(page.getByRole('link',{name:title,exact:true}));
 await signIn('运营部长',route);await page.locator('summary').filter({hasText:'任务信息与备注'}).click();await page.getByRole('button',{name:'编辑任务备注'}).click();await page.getByLabel('任务备注',{exact:true}).fill('浏览器验收备注');await page.getByRole('button',{name:'保存任务备注'}).click();await wait(page.getByText('浏览器验收备注',{exact:true}).first());
 await signIn('运营部长','reports');await wait(page.getByRole('heading',{name:'工时与报表'}));await page.getByRole('button',{name:'核定',exact:true}).first().click();await page.getByLabel('核定或调整原因').fill('经过浏览器复核');await page.getByRole('button',{name:'确认核定'}).click();await wait(page.getByRole('status').getByText('工时已核定'));
 await page.getByLabel('搜索工时').fill(title);
 const beforeBatch=(await db.query('SELECT id,effective_units FROM worklogs WHERE task_id=$1',[route.slice(5)])).rows;
 assert.ok(beforeBatch.length>0);
 await page.getByRole('button',{name:'取消核定',exact:true}).click();
 await wait(page.getByRole('status').getByText(/已取消核定/));
 assert.equal((await db.query('SELECT count(*)::int n FROM worklogs WHERE task_id=$1 AND confirmed=true',[route.slice(5)])).rows[0].n,0);
 await page.getByRole('button',{name:'一键核定',exact:true}).click();
 await wait(page.getByRole('status').getByText(/已核定/));
 assert.equal((await db.query('SELECT count(*)::int n FROM worklogs WHERE task_id=$1 AND confirmed=false',[route.slice(5)])).rows[0].n,0);
 assert.deepEqual((await db.query('SELECT id,effective_units FROM worklogs WHERE task_id=$1',[route.slice(5)])).rows,beforeBatch);
 await signIn('办公部','reports');await wait(page.getByRole('row').filter({hasText:title}).first());
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'导出 Excel'}).click()]);assert.equal(download.suggestedFilename(),'work-hours.xlsx');
 await page.screenshot({path:'artifacts/desktop-reports.png',fullPage:true});
 const webTitle='浏览器验收 · 学工网挂网';
 await signIn('采编部长');
 await page.getByRole('button',{name:'新建需求'}).click();
 await page.getByLabel('业务类型').selectOption('web_article');
 await page.getByLabel('任务标题').fill(webTitle);
 await page.getByLabel('稿件名称').fill('校园活动报道');
 await page.getByRole('checkbox',{name:'院网',exact:true}).uncheck();await page.getByRole('checkbox',{name:'升华网',exact:true}).uncheck();
 await page.getByRole('checkbox',{name:'采编部部长',exact:true}).check();
 await page.getByLabel('老师内容审校').selectOption('teacher');
 await page.getByRole('button',{name:'提交需求'}).click();
 await wait(page.getByRole('heading',{name:webTitle}));
 const webRoute=new URL(page.url()).hash.slice(1);
 await signIn('办公部',webRoute);
 await page.getByRole('button',{name:'安排承接'}).click();
 await page.getByRole('combobox',{name:'承接人',exact:true}).selectOption('office2');
 await page.getByRole('checkbox',{name:'设为此流程默认承接人'}).check();
 await page.getByRole('button',{name:'确认派发'}).click();
 await wait(page.getByRole('button',{name:'提交待审稿件'}));
 await signIn('办公干事',webRoute);
 await page.getByRole('button',{name:'提交待审稿件'}).click();
 await page.getByLabel('待审稿件说明').fill('请核对挂网稿件。');
 await page.getByRole('dialog').getByRole('button',{name:'提交待审稿件'}).click();
 await wait(page.getByText('老师内容审校',{exact:true}));
 await signIn('一审老师',webRoute);
 await page.getByRole('button',{name:'内容审校',exact:true}).click();
 await page.getByRole('button',{name:'确认意见'}).click();
 await wait(page.getByRole('status').getByText('内容审校已通过'));
 await signIn('办公干事',webRoute);
 await page.getByRole('button',{name:'提交成果',exact:true}).click();
 await page.getByLabel('结果说明').fill('学工网已发布。');
 await page.getByRole('dialog').getByRole('button',{name:'提交成果',exact:true}).click();
 await wait(page.getByText('待验收',{exact:true}));
 await signIn('采编部长',webRoute);
 await page.getByRole('button',{name:'处理验收'}).click();
 await page.getByRole('button',{name:'确认意见'}).click();
 await wait(page.getByRole('heading',{name:'归档成果'}));
 await wait(page.getByRole('button',{name:'创建关联推文'}));
 await signIn('办公部','settings');
 await wait(page.getByText('采编挂网 · 办公部干事',{exact:true}));
 await page.getByRole('button',{name:'取消默认',exact:true}).click();
 await wait(page.getByText('已取消默认承接',{exact:true}));
 await page.getByLabel('添加轮值成员').selectOption('office2');
 await page.getByRole('button',{name:'添加成员',exact:true}).click();
 await page.getByLabel('添加轮值成员').selectOption('office');
 await page.getByRole('button',{name:'添加成员',exact:true}).click();
 await page.getByRole('button',{name:'保存轮值名单'}).click();
 await wait(page.getByText('当前下一位 · 办公部干事'));


 const photoTitle='浏览器验收 · 拍摄预约';
 await signIn('需求方');
 await page.getByRole('button',{name:'新建需求'}).click();
 await page.getByLabel('业务类型').selectOption('photo');
 await page.getByLabel('任务标题').fill(photoTitle);
 await page.getByLabel('拍摄地点').fill('学生活动中心');
 await page.getByLabel('联系人及联系方式').fill('活动负责人');
 const localDate=new Date(Date.now()+24*3600000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 await page.getByLabel('预约时间').fill(localDate);
 await page.getByRole('button',{name:'提交需求'}).click();
 await wait(page.getByRole('heading',{name:photoTitle}));
 const photoRoute=new URL(page.url()).hash.slice(1);
 await signIn('摄制干事',photoRoute);
 await page.getByRole('button',{name:'抢单',exact:true}).click();
 await page.getByRole('button',{name:'确认承接'}).click();
 await wait(page.getByRole('status').getByText('抢单成功'));
 await page.getByRole('button',{name:'提交成果',exact:true}).click();
 await page.getByLabel('结果说明').fill('活动照片已交付。');
 await page.getByRole('dialog').getByRole('button',{name:'提交成果',exact:true}).click();
 await wait(page.getByRole('heading',{name:'交付成果'}));
 await signIn('摄制部长',photoRoute);
 await page.getByRole('button',{name:'处理验收'}).click();
 await page.getByRole('button',{name:'确认意见'}).click();
 await wait(page.getByRole('heading',{name:'归档成果'}));
 await wait(page.getByText('6 h',{exact:true}));
 await wait(page.getByText('2 h',{exact:true}));
 await page.screenshot({path:'artifacts/desktop-photo-task.png',fullPage:true});

 await signIn('排版干事');
 await page.getByRole('button',{name:'新建需求'}).click();
 await page.getByLabel('业务类型').selectOption('work_entry');
 await page.getByLabel('工作内容').fill('浏览器验收 · 会务登记');
 await page.getByLabel('教学周次').fill('12');
 await page.getByLabel('工时（小时）').fill('2.5');
 await page.getByRole('button',{name:'登记工时'}).click();
 await page.locator('summary').filter({hasText:'登记信息与备注'}).click();
 await wait(page.getByText('2.5 h',{exact:true}));

 const phone=await browser.newPage({viewport:{width:375,height:812},isMobile:true,deviceScaleFactor:2,hasTouch:true});phone.on('pageerror',e=>errors.push(e.message));
 await phone.goto(address);await phone.getByText('本地演示 · 选择身份',{exact:true}).click();await phone.getByRole('button',{name:'需求方',exact:true}).click();await wait(phone.getByRole('heading',{name:'工作概览'}));await phone.getByRole('button',{name:'新建需求'}).click();await wait(phone.getByRole('dialog',{name:'新建需求或登记'}));
 assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'mobile page overflows');
 const panel=await phone.getByRole('dialog').boundingBox();assert.ok(panel.x>=0&&panel.x+panel.width<=375);await phone.screenshot({path:'artifacts/mobile-request.png',fullPage:true});
 await phone.getByRole('button',{name:'关闭',exact:true}).click();await phone.getByRole('button',{name:'打开导航'}).click();await phone.getByRole('link',{name:'任务中心',exact:true}).click();await wait(phone.getByRole('heading',{name:'任务中心'}));await wait(phone.getByRole('link',{name:title,exact:true}));
 assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'mobile tasks page overflows');
 assert.deepEqual(errors,[]);console.log('公众号采编前置审核、HTML 预览批注、不同老师两审、挂网默认承接设置及全业务浏览器回归通过。');
}finally{
 await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));await db.close();await rm(data,{recursive:true,force:true});
}
