const button=document.querySelector('#capture'),status=document.querySelector('#status');
async function send(type){try{return await chrome.runtime.sendMessage({type});}catch{return {ok:false,error:'扩展连接失败，请刷新原文和工作台后重试。'};}}
const ready=await send('status');button.disabled=!ready.ok;status.textContent=ready.ok?'文章已显示后，点击上方按钮。':ready.error;
button.addEventListener('click',async()=>{button.disabled=true;status.textContent='正在提取排版并回传…';const result=await send('capture');status.textContent=result.ok?'已回传，请在工作台检查排版并确认提交。':result.error;button.disabled=result.ok;});
