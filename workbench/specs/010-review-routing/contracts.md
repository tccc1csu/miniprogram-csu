# 合约与数据

PUT /tasks/:id/teachers：teacherIds、reason、expectedTeacherIds、expectedVersionId。409原值或版本过期；403非当前老师/运营管理；422两审相同或缺原因。

POST /tasks web_article：lines[].{title,sites[],original,authorLabel,authorId?}；兼容旧site与authorId但新UI显式署名。内部采编直接协同，其他身份source_required=true，reviewerIds可缺省。POST /tasks/:id/source提交供稿；POST /tasks/:id/actions/editorial以versionId决策。

POST /auth/wechat/login（免会话但须签名）；GET /auth/wechat（绑定状态）；POST /auth/wechat/bind；POST /auth/wechat/unbind（password）。所有微信接口须可信网关签名；不可在响应暴露OpenID/密钥。

jobs.source_required默认false；article_lines.author_label历史回填用户姓名；wechat_bindings以(app_id,open_id)和(user_id,app_id)唯一。nonce短期唯一，过期清理。绑定和工时数据不返回到公开页面。
