# API

POST /tasks：可选requestKey（16–100字符），同用户同键同内容返回既有任务，不同内容409。
POST /articles/import：{url}→{previewHtml,body,url}；仅登录用户，公众号白名单；读取失败422/502，不伪造正文。
其中 `/s?__biz=…&tempkey=…` 合法；微信验证返回422和 `ARTICLE_WECHAT_VERIFICATION`，链接明确失效返回 `ARTICLE_LINK_EXPIRED`；拒绝的跳转返回 `ARTICLE_UNSAFE_REDIRECT` 或 `ARTICLE_UNSUPPORTED_PAGE`。不请求验证页，也不跟随非白名单地址。所有错误保留已填写的正文，由界面提供原文打开和粘贴导入入口。
POST /tasks/:id/preview：{versionId}；可查看任务的内部人员、教师或发起人，旧URL-only稿读取后事务保存；已有批注/已有富文本/已归档禁止覆盖。
POST /worklogs/confirmation：{ids:[1..5000],confirmed:boolean}；管理员/所属部门部长，整批权限检查和审计。
# 排版审阅增量契约

- POST `/articles/prepare`：已登录，输入`previewHtml`（最多600000字符），返回已清洗`previewHtml`和由其推导的`body`（最多100000字符）。不保存、不请求上游、不接受身份参数。
- POST `/tasks/:id/annotations`：旧文字请求兼容；图片请求`{versionId,anchorType:"image",imageIndex,body}`，服务端校验当前审核环节、角色、版本、图片存在性，并生成quote，禁止客户端自定义图片偏移/引用。返回既有id。
- 扩展桥v1：同窗口同origin消息，随机requestId+token关联；begin→opened→snapshot/error；cancel终止旧会话。MV3后台在session storage保留30分钟，绑定发起tab、公众号tab、实际文章标识。回传只填入表单，经prepare后预览，由用户显式提交新版本。
