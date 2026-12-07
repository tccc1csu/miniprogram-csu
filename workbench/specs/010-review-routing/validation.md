# 验证与交付记录

日期：2026-12-07。分支：feat/unified-cloud-workbench。实际执行结果如下，不将夹具或开发者工具测试称作手机真机验收。

| 检查 | 实际结果 |
| --- | --- |
| npm test | 27项后端测试及mobile-unification协议通过 |
| npm run build | Vite生产构建及扩展ZIP打包通过 |
| npm run test:browser | 采编前置、HTML预览批注、两审路由、默认承接及全业务通过 |
| npm run test:layout | 系统Edge载入真正MV3扩展，通过捕获、prepare、新版本、文字和图片批注，375px无全页溢出 |
| CloudBase语义审查 | 会话鉴权、固定网关、私有schema、RPC权限、未回显敏感上下文、云端HTTPS路径检查 |
| 发布前备份与恢复 | 39表、1169行、80外键、28附件，restoreVerified=true |
| 增量云迁移 | 007/008合并增量dry-run无冲突；task-75bb6b95e7af4ad2 Succeed |
| 云托管发布 | youth-media-workbench-008，normal，100%流量 |
| 小程序网关发布 | cloud1环境workbenchGateway Active，Nodejs24.11，60秒，可信身份签名配置生效 |
| 公开线上检查 | health200、扩展ZIP200且含8个源码文件、未登录prepare401、伪造微信登录403 |
| 两端云身份与附件 | admin/minister/member/teacher/external登录、读任务均通过，同一账号身份一致，私有附件字节一致；仅认证会话写入 |
| 原本地项目同步 | 13个文件先备份后同步；无额外本地修改冲突，保留私有配置和旧api |
| 微信开发者工具WXML | create/taskDetail/login/profile四页面通过 |
| 微信真实云上下文联调 | 实际wx.cloud.callFunction绑定→状态→快捷登录→解绑通过，同一内部账号，临时绑定及会话清理完成 |

私有原始证据位于忽略的.data：cloud-check-010.json、mobile-cloud-validation.json、ide-validation-010.json、backups/及gateway-deploy/，不随Git分发。扩展桌面/手机截图在artifacts/article-layout-*.png，图片为受控夹具。

未执行：真实公众号本人验证后的导入、手机真机完整闭环、体验版上传/正式审核、群Webhook投递、生产负载或云端大文件压力测试。未操作或删除旧文档数据库。

依赖审计：wx-server-sdk4.0.2的传递依赖仍有6项告警，调用范围及限制见[本轮设计记录](../../../docs/implementation/08-review-layout.md)。

文档验证已执行：9张数据库PlantUML图重新渲染为PNG/SVG，完整ERD重新导出单页矢量PDF；检查器通过33个用例/序列、61图对、41表230字段81外键、21需求、49接口及465个本地链接。git diff --check通过。Git同步以本文件所在提交和远端分支为准。

旧006结构备份属于迁移前事实，不能写成41表备份。
