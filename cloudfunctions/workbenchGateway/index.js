'use strict';
// Transport only. Roles, task transitions and file access are enforced by the API.
const ORIGIN = 'https://youth-media-workbench-352447-7-1459171011.sh.run.tcloudbase.com';
const {createHash,createHmac,randomUUID}=require('node:crypto');
const MAX_FILE = 3 * 1024 * 1024;
const CHUNK = 192 * 1024;
const key = '[A-Za-z0-9:_-]+';
const routes = [
  ['GET', /^\/auth\/wechat$/], ['POST', /^\/auth\/wechat\/(login|bind|unbind)$/],
  ['GET', /^\/health$/], ['POST', /^\/auth\/(login|logout)$/], ['GET', /^\/auth\/me$/],
  ['GET', /^\/(workflow\/options|tasks|inbox|worklogs)(\?[^#\s]*)?$/],
  ['POST', /^\/(tasks|articles\/import|worklogs\/confirmation)$/], ['GET', new RegExp('^/tasks/' + key + '$')],
  ['POST', new RegExp('^/tasks/' + key + '/(source|assign|versions|reviews|publish|register|files|preview)$')],
  ['POST', new RegExp('^/tasks/' + key + '/actions/(assign|claim|submit|editorial|content|acceptance|force-archive)$')],
  ['PUT', new RegExp('^/tasks/' + key + '/teachers$')],
  ['PATCH', new RegExp('^/tasks/' + key + '/report-note$')],
  ['GET', new RegExp('^/files/' + key + '$')]
];

exports.main = async function main(event) {
  try {
    const { path, token, data, file, offset = 0 } = event || {};
    const method = event?.method || 'GET';
    if (typeof path !== 'string' || path.length > 2000 || !routes.some(([m, re]) => m === method && re.test(path)))
      return { statusCode: 403, data: { error: '此接口不支持移动访问' } };
    if (!['/auth/login', '/auth/wechat/login', '/health'].includes(path) && !/^[a-f0-9]{64}$/i.test(token || ''))
      return { statusCode: 401, data: { error: '请先登录' } };
    const header = { 'X-Client': 'miniprogram', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
    if(path==='/auth/wechat'||path.startsWith('/auth/wechat/')){
      const secret=process.env.WECHAT_GATEWAY_SECRET;
      if(!secret||secret.length<32)return {statusCode:503,data:{error:'微信关联尚未配置，请先使用账号密码登录'}};
      const cloud=require('wx-server-sdk');cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
      const context=cloud.getWXContext();
      if(!context.OPENID||!context.APPID)return {statusCode:403,data:{error:'请从微信小程序内关联账号'}};
      const identity=Buffer.from(JSON.stringify({appId:context.APPID,openId:context.OPENID})).toString('base64url');
      const time=String(Date.now()),nonce=randomUUID(),digest=x=>createHash('sha256').update(x).digest('hex');
      const message=[method,path,digest(token||''),identity,time,nonce,digest(JSON.stringify(data??null))].join('\n');
      Object.assign(header,{'X-WX-Identity':identity,'X-WX-Time':time,'X-WX-Nonce':nonce,'X-WX-Signature':createHmac('sha256',secret).update(message).digest('hex')});
    }
    let body;
    if (file) {
      if (!path.endsWith('/files') || method !== 'POST' || typeof file.base64 !== 'string' || file.base64.length > 4 * MAX_FILE / 3 + 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(file.base64))
        return { statusCode: 422, data: { error: '手机附件最大 3 MB，请用网页提交较大文件' } };
      const bytes = Buffer.from(file.base64, 'base64');
      if (!bytes.length || bytes.length > MAX_FILE) return { statusCode: 422, data: { error: '文件为空或超过 3 MB' } };
      body = new FormData();
      const name = String(file.name || '附件').replace(/[\x00-\x1f\\/]/g, '_').slice(0, 180);
      body.append('file', new Blob([bytes]), name);
    } else if (data !== undefined && !['GET', 'HEAD'].includes(method)) {
      body = JSON.stringify(data);
      if (Buffer.byteLength(body) > 1024 * 1024) return { statusCode: 422, data: { error: '提交内容过大，请使用网页' } };
      header['Content-Type'] = 'application/json';
    }
    const downloading = path.startsWith('/files/');
    if (downloading && (!Number.isSafeInteger(offset) || offset < 0 || offset > 12 * 1024 * 1024))
      return { statusCode: 422, data: { error: '附件分段无效' } };
    const response = await fetch(ORIGIN + '/api/v1' + path, { method, headers: header, body, redirect: 'error', signal: AbortSignal.timeout(55000) });
    if (downloading && response.ok) {
      const total = Number(response.headers.get('content-length'));
      if (total > 12 * 1024 * 1024) return { statusCode: 422, data: { error: '附件超过预览上限，请使用网页' } };
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 12 * 1024 * 1024 || offset > bytes.length) return { statusCode: 422, data: { error: '附件分段无效' } };
      const end = Math.min(offset + CHUNK, bytes.length);
      return { statusCode: 200, data: { base64: bytes.subarray(offset, end).toString('base64'), total: bytes.length, nextOffset: end } };
    }
    const text = await response.text();
    if (Buffer.byteLength(text) > 5 * 1024 * 1024) return { statusCode: 502, data: { error: '内容过大，请在网页查看' } };
    let result;
    try { result = JSON.parse(text); } catch { result = { error: '云端返回异常，请稍后刷新' }; }
    return { statusCode: response.status, data: result };
  } catch {
    // Never return upstream headers, request tokens or runtime credentials.
    return { statusCode: 503, data: { error: '云端暂未响应，请刷新核对是否已提交，勿重复提交' } };
  }
};
