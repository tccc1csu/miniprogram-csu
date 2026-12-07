import React,{useLayoutEffect,useRef,useState} from 'react';

// Shadow DOM keeps article typography separate from the workbench's controls.
// Only server-sanitized HTML may enter this component.
const base=`:host{display:block;color:#202923;font:16px/1.8 "Microsoft YaHei","PingFang SC",sans-serif}
*{box-sizing:border-box;margin:0;padding:0;border:0 solid transparent}
.article-copy{overflow-wrap:anywhere;min-width:0;isolation:isolate}
.plain{white-space:pre-wrap}
img{max-width:100%;height:auto}table{max-width:100%}a{color:#27697d;text-decoration:underline}
ul,ol{padding-left:1.5em}pre{white-space:pre-wrap}h1,h2,h3,h4,h5,h6{font-weight:700}
img[data-annotatable]{cursor:crosshair}img[data-commented]{outline:2px solid #deb654;outline-offset:2px}
img[data-active]{outline:3px solid #ad4734;outline-offset:3px}img:focus-visible{outline:3px solid #ad4734}
::highlight(article-comments){background:#ffeb9a;color:#242b24}::highlight(article-active-comment){background:#ffc963;color:#242b24}`;

export function ArticleSurface({html,body='',contentRef,canAnnotate=false,onImage}){
 const host=useRef(null),callback=useRef(onImage);callback.current=onImage;
 useLayoutEffect(()=>{
  const shadow=host.current.shadowRoot||host.current.attachShadow({mode:'open'});
  const style=document.createElement('style');style.textContent=base;
  const content=document.createElement('div');content.className='article-copy '+(html?'rich':'plain');
  if(html)content.innerHTML=html;else content.textContent=body;
  const images=[...content.querySelectorAll('img')];
  if(canAnnotate)images.forEach((image,index)=>{image.dataset.annotatable='';image.tabIndex=0;image.setAttribute('role','button');image.setAttribute('aria-label','批注第 '+(index+1)+' 张图片');});
  function selectImage(event){
   const image=event.target.closest?.('img');if(!canAnnotate||!image)return;
   if(event.type==='keydown'&&!['Enter',' '].includes(event.key))return;
   event.preventDefault();callback.current?.(images.indexOf(image),image.alt);
  }
  content.addEventListener('click',selectImage);content.addEventListener('keydown',selectImage);
  shadow.replaceChildren(style,content);if(contentRef)contentRef.current=content;
  return ()=>{content.removeEventListener('click',selectImage);content.removeEventListener('keydown',selectImage);if(contentRef?.current===content)contentRef.current=null;};
 },[html,body,canAnnotate,contentRef]);
 return <div ref={host} className="article-surface"/>;
}

export function ArticleCanvas({children}){
 const [width,setWidth]=useState('375');
 return <>
  <label className="article-width">预览宽度<select aria-label="文章预览宽度" value={width} onChange={event=>setWidth(event.target.value)}>
   <option value="375">手机 · 375 px</option><option value="414">手机 · 414 px</option><option value="wide">宽屏</option>
  </select></label>
  <div className="article-canvas-scroll"><div className="article-canvas" style={{width:width==='wide'?'100%':width+'px'}}>{children}</div></div>
 </>;
}
