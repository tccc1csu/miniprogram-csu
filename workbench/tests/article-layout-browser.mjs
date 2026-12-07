// Real MV3 extension, isolated content script, service worker and API round trip.
// The article itself is a controlled fixture, not a real authenticated WeChat page.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
import {openDatabase} from '../server/db.js';
import {seed} from '../server/seed.js';
import {createApp} from '../server/app.js';
const data=await mkdtemp(path.join(tmpdir(),'youth-layout-'));
const extension=path.resolve('../extensions/article-layout'),db=await openDatabase({memory:true,url:null});
let context,server;
try{
 await seed(db);server=await new Promise(resolve=>{const s=createApp(db).listen(0,'127.0.0.1',()=>resolve(s));});
 const origin='http://127.0.0.1:'+server.address().port;
 const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
 context=await chromium.launchPersistentContext(path.join(data,'profile'),{headless:false,ignoreDefaultArgs:['--disable-extensions'],executablePath:process.env.BROWSER_EXECUTABLE||edge,args:['--headless=new','--disable-extensions-except='+extension,'--load-extension='+extension],viewport:{width:1440,height:1000}});
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
 const extensionId=worker.url().split('/')[2];
 await context.route('https://mp.weixin.qq.com/s/layout-fixture',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<html><meta charset="utf-8"><style>#js_content{font-size:18px;line-height:2;color:rgb(34,55,66)}.heading{text-align:center;color:#ad4734}.frame{padding:18px;border:2px solid #173638;border-radius:12px}.picture{width:80%;margin:16px auto;display:block}</style><h1 id="activity-name">原文排版夹具</h1><article id="js_content"><h2 class="heading">排版与图片验收</h2><section class="frame"><p>正文保持十八像素字体与两倍行距。</p><img class="picture" style="width:80%" src="https://mmbiz.qpic.cn/layout-fixture.png" alt="校园活动图片"/></section></article></html>`}));
 await context.route('https://mmbiz.qpic.cn/layout-fixture.png',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a26kAAAAASUVORK5CYII=','base64')}));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 await page.goto(origin);
 async function login(name,route='home'){
  await context.clearCookies();await page.goto(origin+'/#'+route);await page.reload();
  await page.getByText('本地演示 · 选择身份',{exact:true}).click();await page.getByRole('button',{name,exact:true}).click();await page.locator('nav[aria-label="主导航"]').waitFor();
 }
 const auth=await context.request.post(origin+'/api/v1/auth/login',{headers:{'X-Client':'miniprogram'},data:{username:'minister',password:'Youth2026!'}});
 const token=(await auth.json()).token;
 const post=async(url,data)=>{const r=await context.request.post(origin+'/api/v1'+url,{headers:{Authorization:'Bearer '+token},data});assert.ok(r.ok(),await r.text());return r.json();};
 const task=await post('/tasks',{kind:'publication',title:'扩展排版审阅验收',layoutType:'basic',deadline:new Date(Date.now()+86400000).toISOString()});
 await post('/tasks/'+task.id+'/assign',{assigneeId:'member',reviewerIds:['minister','minister2'],teacherIds:['teacher','teacher2']});
 await login('排版干事','task/'+task.id);await page.getByRole('button',{name:'提交稿件',exact:true}).click();
 await page.getByLabel('公众号文章链接').fill('https://mp.weixin.qq.com/s/layout-fixture');
 const begin=page.getByRole('button',{name:'从原页面导入排版',exact:true});await begin.waitFor();
 const articlePromise=context.waitForEvent('page');await begin.click();
 const article=await articlePromise;await article.waitForLoadState();
 // Attach the controlled response after the extension-created target is observed.
 await article.reload();await article.locator('#js_content').waitFor({state:'visible'});
 const popup=await context.newPage();await article.bringToFront();await popup.goto('chrome-extension://'+extensionId+'/popup.html');
 await popup.waitForFunction(()=>!document.querySelector('button').disabled);
 // Activate the actual popup button without moving the browser's active tab.
 await popup.evaluate(()=>document.querySelector('button').click());
 try{await page.getByText('排版已导入。请检查下方预览，确认后提交新版本。',{exact:true}).waitFor();}catch(error){console.log('Popup state:',await popup.locator('body').innerText());console.log('Workbench state:',await page.locator('.layout-import').innerText());throw error;}
 const preview=page.getByRole('region',{name:'交稿前排版预览'}).locator('.article-copy');
 assert.equal(await preview.locator('p').evaluate(el=>getComputedStyle(el).fontSize),'18px');
 assert.equal(await preview.locator('h2').evaluate(el=>getComputedStyle(el).textAlign),'center');
 assert.equal(await preview.locator('section').evaluate(el=>getComputedStyle(el).paddingTop),'18px');
 assert.equal(await preview.locator('section').evaluate(el=>getComputedStyle(el).borderTopWidth),await article.locator('.frame').evaluate(el=>getComputedStyle(el).borderTopWidth));
 await page.getByRole('button',{name:'提交内审',exact:true}).click();await page.getByRole('status').getByText('新版本已提交内审').waitFor();
 await login('运营部长','task/'+task.id);
 await page.getByRole('button',{name:'批注第 1 张图片'}).click();await page.getByLabel('批注意见').fill('图片应再留白，核对宽度');await page.getByRole('button',{name:'保存批注'}).click();
 await page.getByRole('button',{name:/图片应再留白，核对宽度/}).waitFor();await page.getByRole('button',{name:/图片应再留白，核对宽度/}).click();
 assert.equal(await page.locator('.article-copy img').getAttribute('data-active'),'');
 await page.locator('.article-copy p').evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const s=el.getRootNode().getSelection?.()||window.getSelection();s.removeAllRanges();s.addRange(r);document.dispatchEvent(new Event('selectionchange'));});
 await page.getByRole('button',{name:'添加批注',exact:true}).click();await page.getByLabel('批注意见').fill('此段行距请保持一致');await page.getByRole('button',{name:'保存批注'}).click();await page.getByRole('button',{name:/此段行距请保持一致/}).waitFor();
 await mkdir('artifacts',{recursive:true});await page.screenshot({path:'artifacts/article-layout-desktop.png',fullPage:true});
 await page.setViewportSize({width:375,height:900});await page.screenshot({path:'artifacts/article-layout-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 const stored=(await db.query('SELECT * FROM version_annotations WHERE task_id=$1',[task.id])).rows;assert.equal(stored.length,2);assert.ok(stored.some(a=>a.anchor_type==='image'));assert.deepEqual(errors,[]);
 console.log('Real MV3 extension → captured computed layout → sanitized API → saved version → image/text annotations passed. Article fixture only; real WeChat validation not tested.');
}finally{await context?.close();if(server)await new Promise(r=>server.close(r));await db.close();await rm(data,{recursive:true,force:true});}
