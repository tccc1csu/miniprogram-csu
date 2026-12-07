// Isolated content script. No credentials are exposed to the extension.
(()=>{
 let pending=null;
 const send=data=>window.postMessage({source:'youth-layout-extension',...data},location.origin);
 window.addEventListener('message',async event=>{
  if(event.source!==window||event.origin!==location.origin||event.data?.source!=='youth-layout-workbench')return;
  const {type,requestId,token,url}=event.data;
  if(type==='probe'){send({type:'ready',requestId});return;}
  if(!['begin','cancel'].includes(type)||typeof requestId!=='string'||typeof token!=='string')return;
  if(type==='begin')pending={requestId,token};
  if(type==='cancel'&&pending?.requestId===requestId)pending=null;
  try{const result=await chrome.runtime.sendMessage({type,requestId,token,url});
   if(type==='begin'&&pending?.requestId===requestId)send({type:result.ok?'opened':'error',requestId,token,error:result.error});
  }catch{send({type:'error',requestId,token,error:'扩展连接已失效，请刷新工作台后重试。'});}
 });
 chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||message?.type!=='snapshot'||!pending||pending.requestId!==message.requestId||pending.token!==message.token)return;
  send({type:'snapshot',requestId:pending.requestId,token:pending.token,snapshot:message.snapshot});
  pending=null;respond({ok:true});
 });
})();
