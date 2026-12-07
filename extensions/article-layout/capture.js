// Runs only in the article tab after an explicit click. No cookies, storage or auth APIs.
export function captureArticle(){
 try{
 const url=new URL(location.href);
 if(url.protocol!=='https:'||url.hostname!=='mp.weixin.qq.com'||url.port||
  !(url.pathname==='/s'||/^\/s\/[A-Za-z0-9_-]+$/.test(url.pathname)))throw new Error('请先在原文页完成微信验证，等文章显示后再导入。');
 const root=document.querySelector('#js_content');
 if(!root||!root.getBoundingClientRect().width)throw new Error('当前页面尚未显示公众号正文。请完成验证，或刷新有效的预览链接。');
 const tags=new Set('article section div p h1 h2 h3 h4 h5 h6 span strong b em i u s sup sub ul ol li blockquote br hr img a figure figcaption pre code main table thead tbody tfoot tr th td caption colgroup col'.split(' '));
 const inherited='color font-family font-size font-weight font-style line-height letter-spacing word-spacing text-align text-indent white-space word-break overflow-wrap'.split(' ');
 const box='display box-sizing vertical-align background-color background-image background-size background-repeat background-position border-radius flex-direction flex-wrap align-items justify-content flex-grow flex-shrink flex-basis gap row-gap column-gap border-collapse table-layout list-style-type object-fit text-decoration'.split(' ');
 for(const side of ['top','right','bottom','left'])box.push('margin-'+side,'padding-'+side,'border-'+side+'-width','border-'+side+'-style','border-'+side+'-color');
 const empty=new Set(['','none','normal','auto','0px','rgba(0, 0, 0, 0)']);
 const warnings=[];let nodes=0,unsupported=0;
 function clone(node,parentStyle,isRoot=false){
  if(++nodes>5000)throw new Error('文章结构过大，请分篇导入或使用精简的 HTML 文件。');
  if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.textContent);
  if(node.nodeType!==Node.ELEMENT_NODE)return null;
  const name=node.localName;
  if(['script','style','iframe','object','embed','form','input','button','textarea','link','meta'].includes(name))return null;
  if(['svg','video','audio','canvas'].includes(name)){unsupported++;return document.createTextNode('【此处为动态或矢量素材，请对照原文核查】');}
  const style=getComputedStyle(node),copy=document.createElement(tags.has(name)?name:'section');
  for(const property of inherited){
   const value=style.getPropertyValue(property);
   if(isRoot||!parentStyle||value!==parentStyle.getPropertyValue(property))copy.style.setProperty(property,value);
  }
  for(const property of box){const value=style.getPropertyValue(property);if(!empty.has(value))copy.style.setProperty(property,value);}
  // Preserve responsive inline widths; computed width on every paragraph would freeze mobile layout.
  for(const property of ['width','height','min-width','max-width','min-height','max-height']){
   const inline=node.style.getPropertyValue(property);
   if(inline)copy.style.setProperty(property,/var\(|calc\(/.test(inline)?style.getPropertyValue(property):inline);
  }
  if(isRoot){copy.style.width='100%';copy.style.maxWidth='100%';copy.style.height='auto';}
  if(name==='img'){
   const src=node.getAttribute('data-src')||node.currentSrc||node.getAttribute('src')||'';
   copy.setAttribute('src',src);copy.setAttribute('alt',node.getAttribute('alt')||'');
   for(const property of ['width','height']){
    const value=node.getAttribute(property);if(value&&/^\d{1,4}$/.test(value)&&!copy.style.getPropertyValue(property))copy.style.setProperty(property,value+'px');
   }
  }
  if(name==='a')copy.setAttribute('href',node.href||'');
  for(const property of ['colspan','rowspan'])if(node.hasAttribute(property))copy.setAttribute(property,node.getAttribute(property));
  for(const child of node.childNodes){const result=clone(child,style);if(result)copy.append(result);}
  return copy;
 }
 const snapshot=clone(root,null,true),html=snapshot.outerHTML;
 if(html.length>600000)throw new Error('排版快照超过 600 KB，请精简文章后再导入。');
 if(unsupported)warnings.push(unsupported+'处动态或矢量素材需对照公众号原文核查。');
 return {url:url.href,title:document.querySelector('#activity-name')?.textContent.trim()||document.title,
  previewHtml:html,capturedAt:new Date().toISOString(),viewportWidth:Math.round(root.getBoundingClientRect().width),warnings};
 }catch(error){return {error:error.message||'排版读取失败，请重新打开文章。'};}
}
