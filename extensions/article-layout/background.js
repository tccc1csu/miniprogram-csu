import {captureArticle} from './capture.js';

const TTL=30*60*1000;
function workbench(value){try{const u=new URL(value);return u.origin==='https://youth-media-workbench-352447-7-1459171011.sh.run.tcloudbase.com'||(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname));}catch{return false;}}
function article(value){const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='mp.weixin.qq.com'||u.port||u.username||u.password||!(u.pathname==='/s'||/^\/s\/[A-Za-z0-9_-]+$/.test(u.pathname)))throw new Error('请填写有效的公众号文章链接。');return u;}
function matches(requested,actual){const a=article(requested),b=article(actual);return a.pathname===b.pathname&&['__biz','mid','idx','sn','tempkey'].every(key=>!a.searchParams.has(key)||a.searchParams.get(key)===b.searchParams.get(key));}
const validToken=value=>typeof value==='string'&&/^[a-f0-9-]{32,80}$/i.test(value);
async function sessions(){const all=await chrome.storage.session.get(null),now=Date.now(),active={};for(const [key,value] of Object.entries(all))if(key.startsWith('capture:')){if(now-value.at<TTL)active[key]=value;else await chrome.storage.session.remove(key);}return active;}
async function activeTab(){return (await chrome.tabs.query({active:true,currentWindow:true}))[0];}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 (async()=>{
  if(message?.type==='begin'){
   if(sender.id!==chrome.runtime.id||!sender.tab||sender.frameId!==0||!workbench(sender.url)||!validToken(message.requestId)||!validToken(message.token))throw new Error('导入来源无效。');
   const url=article(message.url).href;
   for(const [key,value] of Object.entries(await sessions()))if(value.workbenchTabId===sender.tab.id)await chrome.storage.session.remove(key);
   const tab=await chrome.tabs.create({url});
   await chrome.storage.session.set({['capture:'+tab.id]:{workbenchTabId:sender.tab.id,articleTabId:tab.id,requestId:message.requestId,token:message.token,url,at:Date.now()}});
   return {ok:true};
  }
  if(message?.type==='cancel'){
   if(sender.id!==chrome.runtime.id||!sender.tab||sender.frameId!==0||!workbench(sender.url))throw new Error('来源无效。');
   for(const [key,value] of Object.entries(await sessions()))if(value.workbenchTabId===sender.tab.id&&value.requestId===message.requestId&&value.token===message.token)await chrome.storage.session.remove(key);
   return {ok:true};
  }
  // Only extension pages may request capture; web content cannot silently read the article.
  if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('popup.html')))throw new Error('请通过扩展按钮操作。');
  if(!['status','capture'].includes(message?.type))throw new Error('未知操作。');
  const tab=await activeTab(),key='capture:'+tab?.id,pending=(await sessions())[key];
  if(!pending)return {ok:false,error:'请回到工作台交稿窗口，填写链接并点击「从原页面导入排版」。'};
  if(message.type==='status')return {ok:true};
  if(!matches(pending.url,tab.url))throw new Error('当前页面不是本次选择的文章，请回工作台重新发起导入。');
  const destination=await chrome.tabs.get(pending.workbenchTabId);
  if(!workbench(destination.url))throw new Error('原工作台页面已关闭或离开，请重新发起导入。');
  const results=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},func:captureArticle});
  const snapshot=results[0]?.result;if(!snapshot?.previewHtml)throw new Error(snapshot?.error||'未获取到正文，请确认文章已经显示。');
  if(!matches(pending.url,snapshot.url))throw new Error('文章地址已变动，请重新发起导入。');
  const delivered=await chrome.tabs.sendMessage(pending.workbenchTabId,{type:'snapshot',...pending,snapshot},{frameId:0});
  if(!delivered?.ok)throw new Error('原交稿窗口已取消或刷新，请重新发起导入。');
  await chrome.storage.session.remove(key);await chrome.tabs.update(pending.workbenchTabId,{active:true});
  return {ok:true};
 })().then(respond,error=>respond({ok:false,error:error.message||'扩展操作失败，请重新打开文章后重试。'}));
 return true;
});
chrome.tabs.onRemoved.addListener(async tabId=>{
 for(const [key,value] of Object.entries(await sessions()))if(value.articleTabId===tabId||value.workbenchTabId===tabId)await chrome.storage.session.remove(key);
});
