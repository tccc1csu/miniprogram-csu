import React,{useEffect,useRef,useState} from 'react';
import {Btn} from './App.jsx';

const channel='youth-layout-workbench';
const post=data=>window.postMessage({source:channel,...data},location.origin);
export function LayoutImport({url,onSnapshot}){
 const [ready,setReady]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const pending=useRef(null),receive=useRef(onSnapshot);receive.current=onSnapshot;
 useEffect(()=>{
  const probe=crypto.randomUUID();let mounted=true;
  async function message(event){
   const data=event.data;
   if(event.source!==window||event.origin!==location.origin||data?.source!=='youth-layout-extension')return;
   if(data.type==='ready'&&data.requestId===probe){setReady(true);return;}
   const current=pending.current;
   if(!current||current.requestId!==data.requestId||current.token!==data.token)return;
   if(data.type==='opened')setStatus('原文页已打开。完成微信验证后，点击浏览器工具栏的排版导入扩展。');
   if(data.type==='error'){setError(data.error||'扩展导入失败');setStatus('');pending.current=null;}
   if(data.type==='snapshot'){
    setStatus('正在检查排版快照…');
    try{
     if(!data.snapshot||typeof data.snapshot.previewHtml!=='string'||data.snapshot.previewHtml.length>600000)throw new Error('快照内容无效或过大。');
     await receive.current(data.snapshot,()=>mounted&&pending.current===current);
     if(mounted&&pending.current===current){pending.current=null;setStatus('排版已导入。请检查下方预览，确认后提交新版本。');}
    }catch(e){if(mounted&&pending.current===current){pending.current=null;setError(e.message);setStatus('');}}
   }
  }
  window.addEventListener('message',message);post({type:'probe',requestId:probe});
  return ()=>{mounted=false;window.removeEventListener('message',message);if(pending.current)post({type:'cancel',...pending.current});pending.current=null;};
 },[]);
 function cancel(){if(pending.current)post({type:'cancel',...pending.current});pending.current=null;setStatus('本次导入已取消，当前稿件保留。');}
 function begin(){
  try{
   const link=new URL(url);if(link.protocol!=='https:'||link.hostname!=='mp.weixin.qq.com'||link.port||link.username||link.password||!(link.pathname==='/s'||/^\/s\/[A-Za-z0-9_-]+$/.test(link.pathname)))throw new Error('请先填写有效的公众号文章链接。');
   if(pending.current)post({type:'cancel',...pending.current});
   const request={requestId:crypto.randomUUID(),token:crypto.randomUUID()};pending.current=request;
   setError('');setStatus('正在打开原文页…');post({type:'begin',...request,url:link.href});
  }catch(e){setError(e.message);}
 }
 return <div className="layout-import">
  <strong>导入原文排版</strong><p>在原文中完成微信验证，再用扩展把正文、图片和样式带回这里。老师无需安装扩展。</p>
  <div className="layout-import-actions"><Btn type="button" disabled={!ready} onClick={begin}>从原页面导入排版</Btn>{pending.current&&<Btn type="button" onClick={cancel}>取消本次导入</Btn>}</div>
  {!ready&&<p className="subtle">尚未连接扩展，安装后请刷新工作台。</p>}
  <details><summary>首次安装扩展</summary><ol><li><a href="/downloads/article-layout-extension.zip" download>下载排版导入扩展 ZIP</a>，解压为文件夹。</li><li>打开 Edge 的 edge://extensions 或 Chrome 的 chrome://extensions，启用开发人员模式，选择“加载解压缩的扩展”。</li><li>选中包含 manifest.json 的文件夹，固定扩展到工具栏，然后刷新本页。</li></ol></details>
  {status&&<p role="status">{status}</p>}{error&&<p className="error" role="alert">{error}</p>}
 </div>;
}
