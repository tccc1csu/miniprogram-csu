# API

POST /tasks：可选requestKey（16–100字符），同用户同键同内容返回既有任务，不同内容409。
POST /articles/import：{url}→{previewHtml,body,url}；仅登录用户，公众号白名单；读取失败422/502，不伪造正文。
POST /tasks/:id/preview：{versionId}；可查看任务的内部人员、教师或发起人，旧URL-only稿读取后事务保存；已有批注/已有富文本/已归档禁止覆盖。
POST /worklogs/confirmation：{ids:[1..5000],confirmed:boolean}；管理员/所属部门部长，整批权限检查和审计。
