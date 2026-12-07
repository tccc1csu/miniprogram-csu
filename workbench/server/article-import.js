import {parseDocument,DomUtils} from 'htmlparser2';
import {cleanPreview,articleText} from './annotations.js';
import {HttpError,requireThat,loadTask,assertView,event} from './domain.js';

const verificationError=()=>new HttpError(422,'微信要求安全验证，云端暂时无法读取正文。请打开公众号原文完成验证，再复制正文粘贴到稿件正文，或导入 HTML。','ARTICLE_WECHAT_VERIFICATION');
const expiredError=()=>new HttpError(422,'公众号预览链接已失效或过期，请重新生成预览链接，或打开原文复制正文后导入。','ARTICLE_LINK_EXPIRED');
const wechatOrigin=url=>url.protocol==='https:'&&url.hostname==='mp.weixin.qq.com'&&!url.port&&!url.username&&!url.password;
const isVerificationPath=path=>/^\/mp\/(?:wappoc_appmsgcaptcha|verify|appmsgcaptcha)(?:\/|$)/i.test(path);

export function articleUrl(value){
 let url;try{url=new URL(value);}catch{throw new HttpError(422,'请输入有效的公众号文章链接');}
 requireThat(url.protocol==='https:'&&url.hostname==='mp.weixin.qq.com'&&!url.port&&!url.username&&!url.password&&
  (url.pathname==='/s'||/^\/s\/[A-Za-z0-9_-]+$/.test(url.pathname)),422,'仅支持 https://mp.weixin.qq.com/s 公众号文章链接');
 url.hash='';return url.href;
}
export function parseArticle(html,url){
 const document=parseDocument(html);
 const content=DomUtils.findOne(node=>node.attribs?.id==='js_content',document.children,true);
 if(!content){
  if(/wappoc_appmsgcaptcha|captcha|环境异常|安全验证|完成验证/.test(html))throw verificationError();
  if(/(?:预览|链接|内容|页面|文章).{0,12}(?:已过期|已失效|已删除|不存在)|该内容无法查看/.test(html))throw expiredError();
 }
 requireThat(content,422,'微信未返回文章正文，可能需要验证或链接已过期；请粘贴正文或导入 HTML');
 const previewHtml=cleanPreview(DomUtils.getInnerHTML(content));
 const body=articleText({preview_html:previewHtml});
 requireThat(body.trim()||previewHtml.includes('<img'),422,'未读取到文章内容，请粘贴正文或导入 HTML');
 requireThat(previewHtml.length<=600000&&body.length<=100000,422,'文章超出预览大小限制，请精简后导入');
 return {url,previewHtml,body};
}
export function prepareArticle(value){
 requireThat(typeof value==='string'&&value.length>0&&value.length<=600000,422,'排版 HTML 最多 600 KB，请精简后导入');
 const previewHtml=cleanPreview(value),body=articleText({preview_html:previewHtml});
 requireThat(body.trim()||previewHtml.includes('<img'),422,'未找到可审阅的文字或图片');
 requireThat(body.length<=100000,422,'正文最多100000字，请精简后导入');
 return {previewHtml,body};
}
export async function importArticle(value,{fetcher=fetch}={}){
 let url=articleUrl(value);
 const signal=AbortSignal.timeout(12000);
 try{
  for(let hop=0;hop<4;hop++){
   const response=await fetcher(url,{redirect:'manual',signal,headers:{Accept:'text/html','User-Agent':'Mozilla/5.0'}});
   if([301,302,303,307,308].includes(response.status)){
    await response.body?.cancel();
    const location=response.headers.get('location');
    if(!location)throw new HttpError(422,'公众号未提供有效的跳转地址，请打开原文后复制正文导入。','ARTICLE_UNSAFE_REDIRECT');
    const target=new URL(location,url);
    if(!wechatOrigin(target))throw new HttpError(422,'公众号跳转到了不受支持的地址，请打开原文后复制正文导入。','ARTICLE_UNSAFE_REDIRECT');
    if(isVerificationPath(target.pathname))throw verificationError();
    if(target.pathname==='/mp/expired')throw expiredError();
    try{url=articleUrl(target.href);}catch{throw new HttpError(422,'微信返回的页面不是文章正文，请打开原文后复制正文导入。','ARTICLE_UNSUPPORTED_PAGE');}
    continue;
   }
   requireThat(response.ok,422,'公众号暂时无法读取，请稍后重试或粘贴正文');
   requireThat(/text\/html/i.test(response.headers.get('content-type')||''),422,'链接未返回文章网页');
   const reader=response.body.getReader();let size=0;const parts=[];
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;
    requireThat(size<=2*1024*1024,422,'文章网页过大，请粘贴正文或导入 HTML');parts.push(Buffer.from(value));
   }}finally{await reader.cancel().catch(()=>{});}
   return parseArticle(Buffer.concat(parts).toString('utf8'),url);
  }
  throw new HttpError(422,'公众号跳转过多，请使用最终文章链接');
 }catch(error){if(error instanceof HttpError)throw error;throw new HttpError(502,'公众号读取超时或暂不可用，请粘贴正文或导入 HTML');}
}
export async function importVersionPreview(db,user,taskId,versionId,{fetcher}={}){
 const task=await loadTask(db,taskId);await assertView(db,user,task);
 requireThat(!task.archive_id,409,'已归档稿件保持原快照，请查看原文或在新任务中处理');
 requireThat(['admin','teacher','minister','member'].includes(user.role)||task.creator_id===user.id,403,'没有读取此稿件的权限');
 const version=(await db.query('SELECT * FROM versions WHERE id=$1 AND task_id=$2',[versionId,taskId])).rows[0];
 requireThat(version,404,'稿件版本不存在');
 requireThat(user.role!=='external'||version.phase==='source',403,'只能读取自己提交的供稿');
 requireThat(!version.preview_html,409,'此版本已有正文，请通过重新交稿保存修改');
 const link=version.preview_url||version.body.trim();
 const imported=await importArticle(link,{fetcher});
 return db.transaction(async tx=>{
  const latest=await loadTask(tx,taskId,true);requireThat(!latest.archive_id,409,'稿件已归档，不能替换正文');
  const current=(await tx.query('SELECT * FROM versions WHERE id=$1',[versionId])).rows[0];
  requireThat(!current.preview_html&&(!current.body.trim()||current.body.trim()===link),409,'此版本已有正文，请通过重新交稿保存修改');
  requireThat(!(await tx.query('SELECT 1 FROM version_annotations WHERE version_id=$1 LIMIT 1',[versionId])).rows.length,409,'此版本已有批注，不能替换正文；请重新交稿');
  await tx.query('UPDATE versions SET preview_html=$2,body=$3,preview_url=$4 WHERE id=$1',[versionId,imported.previewHtml,imported.body,imported.url]);
  await event(tx,taskId,user,'读取公众号正文','第'+current.number+'版，保存本站预览快照');
  return {ok:true};
 });
}
