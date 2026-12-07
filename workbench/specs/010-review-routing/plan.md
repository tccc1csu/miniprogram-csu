# 实施规划

复用单一后端、关系库、versions.phase=source及reviews.stage=editorial。迁移008为jobs增加source_required、article_lines增加author_label并允许author_id为空；新增wechat_bindings和短期防重放nonce。009迁移007保留图片锚点。

后端先事务与权限，再两端UI。老师改派必须核对expectedVersionId、expectedTeacherIds，锁任务并保留已审阶段。供稿在采编批准事务中唯一进入默认/轮值承接，失败整事务回滚。外部署名与计时身份分离。

网关getWXContext取得APPID/OPENID，服务端共享密钥HMAC签请求方法、路径、token摘要、时间、nonce及身份。凭据仅云端配置，失败关闭。会话仍服务端授予角色。

验证：真实API事务、权限/重交/多站工时；网页流程和真实加载扩展；小程序合约与微信上下文模拟注明范围；CloudBase审查、备份、增量迁移和部署。真实微信绑定需真机验收，不能用夹具冒充。
