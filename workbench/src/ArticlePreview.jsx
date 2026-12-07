import React,{useEffect,useId,useRef,useState} from 'react';
import {MessageSquare} from 'lucide-react';
import {ActionForm,Btn,api,setBody} from './App.jsx';
import {ArticleSurface,ArticleCanvas} from './ArticleSurface.jsx';
import {LayoutImport} from './LayoutImport.jsx';

export const reviewLabels={editorial:'采编内容审核',internal:'部长内审',teacher1:'老师一审',teacher2:'老师二审'};

function ArticleImportHelp({url,onPaste}){
 let original;
 try{const parsed=new URL(url);if(parsed.protocol==='https:'&&parsed.hostname==='mp.weixin.qq.com'&&!parsed.port&&!parsed.username&&!parsed.password&&
  (parsed.pathname==='/s'||/^\/s\/[A-Za-z0-9_-]+$/.test(parsed.pathname)))original=parsed.href;}catch{}
 if(!original)return null;
 return <div className="article-import-help">
  <strong>排版审阅请优先用浏览器扩展导入</strong>
  <p>{onPaste?'在上方使用「从原页面导入排版」获取已加载的 HTML 和样式。也可打开原文复制富文本到正文，或导入 HTML 文件；普通文字复制不能完整保留排版。':'请由交稿人用「提交稿件」中的浏览器扩展导入原文排版，保存新版本后在本站审阅和批注。普通文字复制不能完整保留排版。'}</p>
  <a className="btn" href={original} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">打开公众号原文</a>
  {onPaste&&<Btn type="button" onClick={onPaste}>转到正文粘贴</Btn>}
 </div>;
}

function rangeFromOffsets(root,start,end){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 let offset=0,first,last;
 while(walker.nextNode()){
  const node=walker.currentNode;
  const next=offset+node.length;
  if(!first&&start<next)first=[node,start-offset];
  if(first&&end<=next){last=[node,end-offset];break;}
  offset=next;
 }
 if(!first||!last)return null;
 const range=document.createRange();
 range.setStart(...first);range.setEnd(...last);
 return range;
}

export function ArticlePreview({version,annotations=[],canAnnotate,taskId,onSaved,archived=false}){
 const content=useRef(null);
 const [selection,setSelection]=useState(null);
 const [opened,setOpen]=useState(false);
 const [focused,setFocused]=useState(null);const [reading,setReading]=useState(false),[readError,setReadError]=useState('');
 const readLock=useRef(false);
 const link=version.preview_url||version.body?.trim();
 const canRead=!archived&&!version.preview_html&&(!version.body?.trim()||version.body?.trim()===link)&&/^https:\/\/mp\.weixin\.qq\.com\/s(?:[/?]|$)/.test(link||'');
 async function read(){if(readLock.current)return;readLock.current=true;setReading(true);setReadError('');try{await api('/tasks/'+taskId+'/preview',setBody('POST',{versionId:version.id}));onSaved();}catch(e){setReadError(e.message);}finally{readLock.current=false;setReading(false);}}
 const id=useId();
 const comments=annotations.filter(item=>item.version_id===version.id);

 useEffect(()=>{
  function capture(){
   const root=content.current,selected=root?.getRootNode().getSelection?.()||window.getSelection();
   if(!canAnnotate||!root||!selected?.rangeCount||selected.isCollapsed)return;
   const range=selected.getRangeAt(0);
   if(!root.contains(range.startContainer)||!root.contains(range.endContainer))return;
   const quote=range.toString();
   if(!quote.trim()||quote.length>3000){setSelection(null);return;}
   const before=document.createRange();
   before.selectNodeContents(root);
   before.setEnd(range.startContainer,range.startOffset);
   const start=before.toString().length;
   setSelection({anchorType:'text',quote,start,end:start+quote.length});
  }
  document.addEventListener('selectionchange',capture);
  return ()=>document.removeEventListener('selectionchange',capture);
 },[canAnnotate]);

 useEffect(()=>{
  if(!content.current)return;
  const images=[...content.current.querySelectorAll('img')];
  images.forEach((image,index)=>{image.toggleAttribute('data-commented',comments.some(item=>item.anchor_type==='image'&&item.image_index===index));image.toggleAttribute('data-active',comments.some(item=>item.id===focused&&item.anchor_type==='image'&&item.image_index===index));});
  if(!CSS.highlights)return;
  const ranges=comments.filter(item=>item.anchor_type!=='image').map(item=>rangeFromOffsets(content.current,item.start_offset,item.end_offset)).filter(Boolean);
  CSS.highlights.set('article-comments',new Highlight(...ranges));
  const item=comments.find(item=>item.id===focused);
  const range=item&&item.anchor_type!=='image'&&rangeFromOffsets(content.current,item.start_offset,item.end_offset);
  if(range){
   const active=new Highlight(range);
   active.priority=1;
   CSS.highlights.set('article-active-comment',active);
  }
  return ()=>{
   CSS.highlights.delete('article-comments');
   CSS.highlights.delete('article-active-comment');
  };
 },[version,comments,focused]);

 function jump(item){
  if(item.anchor_type==='image'){setFocused(item.id);content.current.querySelectorAll('img')[item.image_index]?.scrollIntoView({block:'center',behavior:'smooth'});return;}
  const range=rangeFromOffsets(content.current,item.start_offset,item.end_offset);
  if(!range)return;
  setFocused(item.id);
  const element=range.startContainer.parentElement;
  element?.scrollIntoView({block:'center',behavior:'smooth'});
  if(!CSS.highlights){
   const selected=window.getSelection();
   selected?.removeAllRanges();
   selected?.addRange(range);
  }
 }

 if(!version.body&&!version.preview_html&&!canRead)return null;
 return <div className="article-review">
  <div className="article-page">{canRead&&<div className="article-import-tools"><Btn type="button" disabled={reading||comments.length>0} onClick={read}>{reading?'正在读取…':'读取公众号正文到本站'}</Btn><p className="subtle">微信验证或过期链接可能无法读取，可由交稿人粘贴正文或导入 HTML。</p>{readError&&<><p className="error" role="alert">{readError}</p><ArticleImportHelp url={link}/></>}</div>}
   <ArticleCanvas><ArticleSurface html={version.preview_html} body={version.body} contentRef={content} canAnnotate={canAnnotate} onImage={(imageIndex,alt)=>{setSelection({anchorType:'image',imageIndex,quote:'第 '+(imageIndex+1)+' 张图片'+(alt?'：'+alt:'')});setOpen(true);}}/></ArticleCanvas>
  </div>
  {(canAnnotate||comments.length>0)&&<aside className="article-comments" aria-labelledby={id}>
   <h3 id={id}><MessageSquare size={16}/> 文中批注</h3>
   {canAnnotate&&<div className="article-comment-tools">
    <p className="subtle">选中文字添加批注，或点击图片批注尺寸、位置与排版。</p>
    <Btn type="button" disabled={!selection} onClick={()=>setOpen(true)}>添加批注</Btn>
    {opened&&selection&&<ActionForm label="保存批注" onSubmit={async form=>{
     await api('/tasks/'+taskId+'/annotations',setBody('POST',{versionId:version.id,...selection,body:form.get('comment')}));
     setOpen(false);setSelection(null);window.getSelection()?.removeAllRanges();onSaved();
    }}>
     <blockquote>{selection.quote}</blockquote>
     <label>批注意见<textarea autoFocus name="comment" required maxLength={3000} rows="3"/></label>
    </ActionForm>}
   </div>}
   {comments.map(item=><button key={item.id} type="button" className="article-comment"
    aria-pressed={focused===item.id} onClick={()=>jump(item)}>
    <span>{item.actor_name} · {reviewLabels[item.stage]}</span>
    <q>{item.quote}</q><strong>{item.body}</strong>
   </button>)}
  </aside>}
 </div>;
}

export function ManuscriptFields({initialBody='',initialPreview='',initialHtml='',source=false}){
 const [body,setBodyText]=useState(initialBody);
 const [html,setHtml]=useState(initialHtml);
 const [warnings,setWarnings]=useState([]);
 const importing=useRef(false);
 const mounted=useRef(true);
 const bodyField=useRef(null);const [readError,setReadError]=useState('');
 const [fileError,setFileError]=useState('');const [preview,setPreview]=useState(initialPreview),[reading,setReading]=useState(false);const readLock=useRef(false);
 useEffect(()=>{
  mounted.current=true;
  const form=bodyField.current?.closest('form');
  function guard(event){if(importing.current||readLock.current){event.preventDefault();event.stopImmediatePropagation();setFileError('排版尚在导入，请等预览显示后再提交。');}}
  form?.addEventListener('submit',guard,true);return ()=>{mounted.current=false;form?.removeEventListener('submit',guard,true);};
 },[]);
 async function prepare(value,options={}){
  if(importing.current)throw new Error('正在处理上一份排版，请稍候。');
  importing.current=true;setReading(true);
  try{const article=await api('/articles/prepare',setBody('POST',{previewHtml:value}));if(!mounted.current||options.isCurrent&&!options.isCurrent())return;setHtml(article.previewHtml);setBodyText(article.body);if(options.url)setPreview(options.url);setWarnings(Array.isArray(options.warnings)?options.warnings.filter(item=>typeof item==='string').slice(0,10):[]);setReadError('');setFileError('');}
  finally{importing.current=false;setReading(false);}
 }
 async function read(){if(readLock.current)return;readLock.current=true;setReading(true);setReadError('');setFileError('');try{const article=await api('/articles/import',setBody('POST',{url:preview||body.trim()}));setHtml(article.previewHtml);setBodyText(article.body);setPreview(article.url);}catch(error){setReadError(error.message);}finally{readLock.current=false;setReading(false);}}

 function extract(value){
  const template=document.createElement('template');
  template.innerHTML=value;
  return template.content.querySelector('#js_content')?.outerHTML??template.innerHTML;
 }
 return <>
  <label>公众号文章链接<input type="url" name="preview" value={preview} onChange={e=>{setPreview(e.target.value);setReadError('');}} placeholder="粘贴公众号链接后导入原文排版"/></label>
  <LayoutImport url={preview||body.trim()} onSnapshot={(snapshot,isCurrent)=>prepare(snapshot.previewHtml,{...snapshot,isCurrent})}/>
  <Btn type="button" disabled={reading} onClick={read}>{reading?'正在读取…':'读取文章正文'}</Btn>
  {readError&&<><p className="error" role="alert">{readError}</p><ArticleImportHelp url={preview||body.trim()} onPaste={()=>bodyField.current?.focus()}/></>}
  <label>{source?'供稿正文':'稿件正文'}
   <textarea ref={bodyField} name="body" rows="7" maxLength={100000} value={body} placeholder="可直接粘贴公众号网页中选中的正文"
    onChange={e=>{setBodyText(e.target.value);setHtml('');}}
    onPaste={e=>{
     const rich=e.clipboardData.getData('text/html');
     if(!rich||rich.length>600000)return;
     e.preventDefault();
     prepare(extract(rich)).catch(error=>setFileError(error.message));
    }}/></label>
  <label>导入文章 HTML<input type="file" accept=".html,.htm,text/html" onChange={async e=>{
   const file=e.currentTarget.files[0];
   if(!file)return;
   if(file.size>600000){setFileError('HTML 文件最多 600 KB');return;}
   try{
    await prepare(extract(await file.text()));
   }catch{setFileError('文章文件读取失败');}
  }}/></label>
  {fileError&&<p className="error" role="alert">{fileError}</p>}
  {html&&<p className="subtle">已载入富文本。编辑正文会改用纯文本预览。</p>}
  {warnings.map((warning,index)=><p key={index} className="subtle">{warning}</p>)}
  {html&&<section className="manuscript-layout-preview" aria-label="交稿前排版预览"><h3>排版预览</h3><p className="subtle">静态 HTML 快照；视频、动画及特殊字体请对照原文。图片使用公众号原地址。</p><ArticleCanvas><ArticleSurface html={html}/></ArticleCanvas></section>}
  <input type="hidden" name="previewHtml" value={html}/>

  <label>{source?'供稿与素材':'稿件附件'}<input type="file" name="files" multiple/></label>
 </>;
}
