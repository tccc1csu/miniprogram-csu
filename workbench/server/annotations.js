import {z} from 'zod';
import sanitizeHtml from 'sanitize-html';
import {parseDocument,DomUtils} from 'htmlparser2';
import {canManage} from './auth.js';
import {id,loadTask,requireThat} from './domain.js';

const tags=['article','section','div','p','h1','h2','h3','h4','h5','h6','span','strong','b','em','i',
 'u','s','sup','sub','ul','ol','li','blockquote','br','hr','img','a','figure','figcaption','pre','code','main',
 'table','thead','tbody','tfoot','tr','th','td','caption','colgroup','col'];
const color=/^(?:#[\da-f]{3,8}|rgba?\([\d ,.]+\)|[a-z]{1,20})$/i;
const length=/^(?:-?\d{1,4}(?:\.\d{1,4})?(?:px|em|rem|%|vw|vh)?|auto|none|normal)$/;
const lengths=/^(?:(?:-?\d{1,4}(?:\.\d{1,4})?(?:px|em|rem|%|vw|vh)?|auto|normal)\s*){1,4}$/;
const styles={
 'text-align':[/^(left|right|center|justify|start|end)$/],color:[color],'background-color':[color],
 'font-family':[/^[\w\s,"'\-\u3400-\u9fff]{1,160}$/],
 'font-size':[length],'line-height':[length],'letter-spacing':[length],'word-spacing':[length],
 'font-weight':[/^(bold|normal|[1-9]00)$/],'font-style':[/^(italic|normal|oblique)$/],
 'text-indent':[length],'text-decoration':[/^(?:(?:none|underline|overline|line-through|solid|dashed|dotted|double)\s*){1,3}$/],
 'white-space':[/^(normal|nowrap|pre|pre-wrap|pre-line|break-spaces)$/],
 'word-break':[/^(normal|break-all|keep-all|break-word)$/],'overflow-wrap':[/^(normal|anywhere|break-word)$/],
 'display':[/^(block|inline|inline-block|flex|inline-flex|grid|inline-grid|table|table-row|table-cell|list-item|none)$/],
 'box-sizing':[/^(border-box|content-box)$/],'vertical-align':[/^(baseline|top|middle|bottom|text-top|text-bottom|sub|super)$/],
 'flex-direction':[/^(row|column|row-reverse|column-reverse)$/],'flex-wrap':[/^(nowrap|wrap|wrap-reverse)$/],
 'align-items':[/^(normal|stretch|center|start|end|flex-start|flex-end|baseline)$/],
 'justify-content':[/^(normal|start|end|center|flex-start|flex-end|space-between|space-around|space-evenly)$/],
 'flex-grow':[/^\d{1,2}(?:\.\d{1,4})?$/],'flex-shrink':[/^\d{1,2}(?:\.\d{1,4})?$/],
 'gap':[lengths],'row-gap':[length],'column-gap':[length],
 'border-collapse':[/^(collapse|separate)$/],'table-layout':[/^(auto|fixed)$/],
 'list-style-type':[/^(none|disc|circle|square|decimal|lower-alpha|upper-alpha|lower-roman|upper-roman)$/],
 'object-fit':[/^(contain|cover|fill|none|scale-down)$/],
 'background-image':[/^url\(["']?https:\/\/(?:mmbiz\.qpic\.cn|mmbiz\.qlogo\.cn)\/[^\s()"'\\]{1,1800}["']?\)$/],
 'background-size':[/^(?:cover|contain|auto|(?:\d{1,4}(?:\.\d{1,4})?(?:px|%)\s*){1,2})$/],
 'background-repeat':[/^(no-repeat|repeat|repeat-x|repeat-y)$/],
 'background-position':[/^(?:(?:left|right|top|bottom|center|-?\d{1,4}(?:\.\d{1,4})?(?:px|%))\s*){1,2}$/]
};
for(const name of ['width','height','min-width','max-width','min-height','max-height','flex-basis'])styles[name]=[length];
for(const name of ['margin','padding','border-radius','border-width'])styles[name]=[lengths];
for(const side of ['top','right','bottom','left']){
 for(const name of ['margin','padding','border'])styles[name+'-'+side+(name==='border'?'-width':'')]=[length];
 styles['border-'+side+'-color']=[color];styles['border-'+side+'-style']=[/^(none|hidden|solid|dotted|dashed|double|groove|ridge|inset|outset)$/];
}
const validImage=src=>{
 try{const url=new URL(src);return url.protocol==='https:'&&
  (url.hostname==='mmbiz.qpic.cn'||url.hostname==='mmbiz.qlogo.cn');}catch{return false;}
};
export function cleanPreview(html){
 return sanitizeHtml(html.replace(/\r\n?/g,'\n').replace(/\0/g,''),{
  allowedTags:tags,
  allowedAttributes:{'*':['style'],img:['src','alt','loading','referrerpolicy','style'],a:['href','rel','target','style'],td:['colspan','rowspan','style'],th:['colspan','rowspan','style']},
  allowedStyles:{'*':styles},
  allowedSchemes:['https','http'],
  allowProtocolRelative:false,
  transformTags:{
   a:(_tag,attributes)=>({tagName:'a',attribs:{...attributes,rel:'noopener noreferrer',target:'_blank'}}),
   img:(_tag,attributes)=>({tagName:'img',attribs:{src:attributes['data-src']||attributes.src||'',
    alt:attributes.alt||'',style:attributes.style||'',loading:'lazy',referrerpolicy:'no-referrer'}})
  },
  exclusiveFilter:frame=>frame.tag==='img'&&!validImage(frame.attribs.src)
 });
}
export function articleText(version){
 return version.preview_html?DomUtils.textContent(parseDocument(version.preview_html)):version.body;
}

export function mayReviewPublication(user,task,stage){
 if(stage==='editorial')return canManage(user,'editorial');
 if(stage==='internal')return user.role==='admin'||task.reviewers.some(reviewer=>reviewer.id===user.id);
 if(stage==='teacher1'||stage==='teacher2')return user.role==='teacher'&&task[stage+'_id']===user.id;
 return false;
}

export async function addAnnotation(db,user,taskId,input){
 const data=z.discriminatedUnion('anchorType',[
  z.object({anchorType:z.literal('text'),versionId:z.string().min(1),start:z.number().int().nonnegative(),
  end:z.number().int().nonnegative(),quote:z.string().min(1).max(3000),
  body:z.string().trim().min(1).max(3000)}),
  z.object({anchorType:z.literal('image'),versionId:z.string().min(1),imageIndex:z.number().int().min(0).max(10000),body:z.string().trim().min(1).max(3000)})
 ]).parse({...input,anchorType:input.anchorType??'text'});
 return db.transaction(async tx=>{
  const task=await loadTask(tx,taskId,true);
  const stage=task.state;
  requireThat(task.kind==='publication'&&mayReviewPublication(user,task,stage),403,'当前环节不允许此账号添加批注');
  const version=stage==='editorial'?task.source:task.version;
  requireThat(version?.id===data.versionId,409,'稿件已更新，请重新选择文字');
  let start=0,end=0,quote;
  if(data.anchorType==='image'){
   const images=DomUtils.findAll(node=>node.type==='tag'&&node.name==='img',parseDocument(version.preview_html||'').children);
   requireThat(images[data.imageIndex],422,'图片已变动，请重新选择该版本图片');
   quote='第 '+(data.imageIndex+1)+' 张图片'+(images[data.imageIndex].attribs.alt?'：'+images[data.imageIndex].attribs.alt.slice(0,120):'');
  }else{
   const body=articleText(version);start=data.start;end=data.end;quote=data.quote;
   requireThat(end>start&&end<=body.length&&body.slice(start,end)===quote&&quote.trim(),422,'批注原文与选区不符，请重新选择文字');
  }
  const annotationId=id();
  await tx.query(`INSERT INTO version_annotations(id,task_id,version_id,stage,actor_id,start_offset,end_offset,quote,body,anchor_type,image_index)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
  [annotationId,task.id,version.id,stage,user.id,start,end,quote,data.body,data.anchorType,data.imageIndex??null]);
  return {id:annotationId};
 });
}

export async function listAnnotations(db,taskId,{sourceOnly=false}={}){
 return (await db.query(`SELECT a.*,u.name AS actor_name FROM version_annotations a
  JOIN users u ON u.id=a.actor_id WHERE a.task_id=$1`+
  (sourceOnly?" AND a.stage='editorial'":"")+" ORDER BY a.created_at,a.id",[taskId])).rows;
}
