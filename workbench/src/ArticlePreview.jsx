import React,{useEffect,useId,useRef,useState} from 'react';
import {MessageSquare} from 'lucide-react';
import {ActionForm,Btn,api,setBody} from './App.jsx';

export const reviewLabels={editorial:'采编内容审核',internal:'部长内审',teacher1:'老师一审',teacher2:'老师二审'};

function ArticleImportHelp({url,onPaste}){
 let original;
 try{const parsed=new URL(url);if(parsed.protocol==='https:'&&parsed.hostname==='mp.weixin.qq.com'&&!parsed.port&&!parsed.username&&!parsed.password&&
  (parsed.pathname==='/s'||/^\/s\/[A-Za-z0-9_-]+$/.test(parsed.pathname)))original=parsed.href;}catch{}
 if(!original)return null;
 return <div className="article-import-help">
  <strong>打开原文，复制正文也能导入</strong>
  <p>{onPaste?'在原文页完成微信验证，选中需要的正文并复制，再回到下方「稿件正文」粘贴。系统会保留可用的图片和排版，提交后即可在本站审阅和批注。':'请由交稿人打开原文完成微信验证，复制正文，再在「提交稿件」窗口粘贴或导入 HTML，保存新版本后即可在本站审阅和批注。'}</p>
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
   const root=content.current,selected=window.getSelection();
   if(!canAnnotate||!root||!selected?.rangeCount||selected.isCollapsed)return;
   const range=selected.getRangeAt(0);
   if(!root.contains(range.startContainer)||!root.contains(range.endContainer))return;
   const quote=range.toString();
   if(!quote.trim()||quote.length>3000){setSelection(null);return;}
   const before=document.createRange();
   before.selectNodeContents(root);
   before.setEnd(range.startContainer,range.startOffset);
   const start=before.toString().length;
   setSelection({quote,start,end:start+quote.length});
  }
  document.addEventListener('selectionchange',capture);
  return ()=>document.removeEventListener('selectionchange',capture);
 },[canAnnotate]);

 useEffect(()=>{
  if(!CSS.highlights||!content.current)return;
  const ranges=comments.map(item=>rangeFromOffsets(content.current,item.start_offset,item.end_offset)).filter(Boolean);
  CSS.highlights.set('article-comments',new Highlight(...ranges));
  const item=comments.find(item=>item.id===focused);
  const range=item&&rangeFromOffsets(content.current,item.start_offset,item.end_offset);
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
   {version.preview_html
    ?<div ref={content} className="article-copy rich" dangerouslySetInnerHTML={{__html:version.preview_html}}/>
    :<div ref={content} className="article-copy">{version.body}</div>}
  </div>
  {(canAnnotate||comments.length>0)&&<aside className="article-comments" aria-labelledby={id}>
   <h3 id={id}><MessageSquare size={16}/> 文中批注</h3>
   {canAnnotate&&<div className="article-comment-tools">
    <p className="subtle">选中正文中的文字即可添加批注。</p>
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
 const bodyField=useRef(null);const [readError,setReadError]=useState('');
 const [fileError,setFileError]=useState('');const [preview,setPreview]=useState(initialPreview),[reading,setReading]=useState(false);const readLock=useRef(false);
 async function read(){if(readLock.current)return;readLock.current=true;setReading(true);setReadError('');setFileError('');try{const article=await api('/articles/import',setBody('POST',{url:preview||body.trim()}));setHtml(article.previewHtml);setBodyText(article.body);setPreview(article.url);}catch(error){setReadError(error.message);}finally{readLock.current=false;setReading(false);}}

 function extract(value){
  const template=document.createElement('template');
  template.innerHTML=value;
  return template.content.querySelector('#js_content')?.innerHTML??template.innerHTML;
 }
 return <>
  <label>公众号文章链接<input type="url" name="preview" value={preview} onChange={e=>{setPreview(e.target.value);setReadError('');}} placeholder="粘贴公众号链接后读取正文"/></label><Btn type="button" disabled={reading} onClick={read}>{reading?'正在读取…':'读取文章正文'}</Btn>
  {readError&&<><p className="error" role="alert">{readError}</p><ArticleImportHelp url={preview||body.trim()} onPaste={()=>bodyField.current?.focus()}/></>}
  <label>{source?'供稿正文':'稿件正文'}
   <textarea ref={bodyField} name="body" rows="7" maxLength={100000} value={body} placeholder="可直接粘贴公众号网页中选中的正文"
    onChange={e=>{setBodyText(e.target.value);setHtml('');}}
    onPaste={e=>{
     const rich=e.clipboardData.getData('text/html');
     if(!rich||rich.length>600000)return;
     e.preventDefault();
     setHtml(extract(rich));
     setBodyText(e.clipboardData.getData('text/plain').slice(0,100000));
     setReadError('');setFileError('');
    }}/></label>
  <label>导入文章 HTML<input type="file" accept=".html,.htm,text/html" onChange={async e=>{
   const file=e.currentTarget.files[0];
   if(!file)return;
   if(file.size>600000){setFileError('HTML 文件最多 600 KB');return;}
   try{
    const content=extract(await file.text());
    setHtml(content);setFileError('');
    const template=document.createElement('template');
    template.innerHTML=content;
    for(const element of template.content.querySelectorAll('script,style,iframe,object'))element.remove();
    const plain=template.content.textContent;
    setBodyText(plain.slice(0,100000));
   }catch{setFileError('文章文件读取失败');}
  }}/></label>
  {fileError&&<p className="error" role="alert">{fileError}</p>}
  {html&&<p className="subtle">已载入富文本。编辑正文会改用纯文本预览。</p>}
  <input type="hidden" name="previewHtml" value={html}/>

  <label>{source?'供稿与素材':'稿件附件'}<input type="file" name="files" multiple/></label>
 </>;
}
