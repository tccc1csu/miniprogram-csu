# 阿里云迁移验证记录

日期：2026-12-14。用户已将专用 SSH 公钥加入 admin，实际登录和免交互 sudo 成功。本轮没有自动消费、退款、销毁腾讯资源或切换正式域名。

## 已执行

- 在 47.117.50.100 安装发行版 Node.js 24.22.3 / PostgreSQL 15.20，使用普通 workbench 服务账号和非超级 PG 角色。native PostgreSQL 实测角色无超级用户、建库、建角色权限。
- 本机 `npm test`：29 项 Node 测试全部通过，小程序统一链路测试通过。覆盖新增迁移与运行模式检查，以及原有六部业务、审校、外部作者、多站、微信签名关联和 HTML 逻辑。
- `npm run build`：成功。`node deployment/vps/package.mjs`：白名单包生成和目录检查成功，无 .data/.env/私钥/node_modules。
- 本机真实备份恢复：41 表、1177 源行、1179 恢复行、81 外键、28 附件；全部非会话/nonce 行逐一规范化比对，附件 SHA256/大小验证。
- 同一恢复工具以非超级用户在原生 PostgreSQL 上实际恢复成功；99 账号、49 任务、44 工时、38 封存行、28 附件；旧 20 会话和 6 nonce 清除，新增 28 file_payloads。
- 21 个原验收账号成功登录，原角色与任务可见性正确；成员及部长工时范围、教师/外部 403 拒绝工时检查通过。数据库检查不合规工时记录为 0。
- 当前 Excel 和封存 Excel 成功读取，全部 28 份私有附件下载与源 SHA256/大小一致。
- 真实 Edge 浏览器经 SSH + 本机 HTTPS 打开阿里云，登录并显示原报表；Cookie 保持 Secure/HttpOnly；本轮页面请求无腾讯云数据端依赖。私有截图：.data/vps-migration/preview-reports.png。
- 原生服务新增临时美编任务 → 派发 → 上传 → 提交 → 验收 → 自动归档 → 唯一工时 → 附件下载通过。临时验收任务和附件已在事务中清理，最终 49 任务 / 44 工时 / 28 文件未变。
- 实际重启 PostgreSQL 和应用服务后健康接口恢复 provider=postgres。systemd 启用自启动、每日备份 timer。
- 实际备份文件 SHA256 验证成功；pg_restore 到临时隔离库成功，99 账号/49 任务/44 工时/28 附件数量相同；只删除了该次临时恢复库。
- 最终兼容代码更新成功，当前发布目录 /opt/workbench/releases/20261214T065150Z；发布包 SHA256 c105b1d9f388ee20fd63598d4e2a70551275bd628c45b6619e3a4363a6c78382。增强种子修改保护后，再在原生 PG 新临时库完整恢复成功，81 条外键均恢复为 NOT DEFERRABLE，随后仅删除该临时库。
- 最终发布后再次执行 21 账号、两类 Excel、28 附件和真实 HTTPS 浏览器检查，全部通过；只读验收和临时写入测试之外没有推进用户原任务。
- 监听地址实测：业务 127.0.0.1:3001，PG 127.0.0.1:5432；后台消息任务 disabled。轻载观测可用内存 1194 MiB，swap 未使用；未进行容量压测。

迁移新增测试覆盖：生产 provider 必选、拒绝无 URL/开发存储、有限连接池、后台开关；完整校验和、缺失/损坏附件、坏外键事务回滚；保留账号哈希、微信绑定、工时调整原因、封存值不被现行核定覆盖；旧会话清除、identity 下一值、约束属性还原、非空库拒绝。

## 源端阻塞与数据范围

执行 `node deployment/cloud-backup.mjs`，原始错误：`Cloud database rejected request`，`code: DATABASE_RESOURCE_ISOLATED`，未生成本次新快照。独立请求旧站 `/api/v1/health` 实际返回 HTTP 503，`code: SERVICE_FORBIDDEN`，`message: Your server is isolated.`。CloudBase 控制面 DescribeEnvs 仍显示环境 NORMAL，这不等于数据面可用；未把 NORMAL 当恢复成功。

本次使用已经完整校验的 `.data/backups/2026-12-09T11-43-44-485Z`，UTC 2026-12-09 11:43:44.806 / 北京时间 19:43，revision 354。12 月 9 日之后的增量尚未确认，不得把本次副本表述为最新生产数据或最终同步完成。未擅自充值、续费或恢复计费资源，隔离的计费原因尚未确认。

## 修复中遇到的实际问题

- Windows PowerShell 7 报 CET 不支持，改用 Windows PowerShell 5.1 执行 Spec Kit 模板/前置检查，成功。
- 首次以 root 的严格 umask 安装依赖后，workbench 账号读不到模块，报 `ERR_MODULE_NOT_FOUND: dotenv`。修复发布流程，让代码/依赖可读，配置/私有数据继续受限，再恢复成功。
- 一次临时数据清理误把 teacher_delivery 当成 task_id 关联表，SQL 报 column task_id does not exist，事务完整回滚。核实其 teacher_id 主键后去掉该语句，第二次清理成功，没有修改教师投递配置。

## 审查

按 CloudBase code-review 的 SEC001 / AUTH001 / PG-CR002 语义检查：不回显请求头/环境/密钥；本系统使用服务端会话及角色权限，不使用 CloudBase getUser 代替登录证明；数据库只允许服务端 Unix socket/loopback 连接，客户端不能直写核心表。原 CloudBase HTTP 适配仍保留，没有撤回现有云模式。

## 明确未完成

- 最新快照和最终停写同步（源端隔离）。
- qncmzx.cn 备案、DNS/可信 HTTPS、公网反向代理、公开域名验收。
- 小程序正式入口切换、直连 code2Session、合法域名/真机验证和微信发布。
- 外部群 Webhook；验收副本后台提醒未启用。
- 异机加密备份、正式容量测试、整机重启演练（本次只实际重启数据库与应用，已核实自启动设置）。
- 首次迁移交付时尚未提交/推送 Git；本轮协作同步结果见下文。腾讯退订/退款均未执行。

访问、切换和回退步骤见 [部署说明](../../deployment/vps/README.md)。本机预览通道关闭不会停止阿里云服务。

## 2026-12-14 同步同事更新

用户明确接受现有验收数据，取消本阶段“必须取得最新快照”的前置条件；不重置现有验收库。

- fetch 实际发现 main 和 feat/unified-cloud-workbench 同步增加 f84741162ac9698a08e8a63041022b325fc08d1c，仅修改 server/jobs.js 与 tests/review-routing.test.js。以 fast-forward 合并，保留本地阿里云迁移工作，无冲突。
- `npm test`：30 项全部通过，含同事新增的通知和管理员代审计时用例；小程序统一链路通过。`npm run build` 成功。
- 发布包 SHA256 eef9b311a5b6ed9663a67a723f99cb21153bf8a5735243e8fa7dd925c416aea5，部署到 /opt/workbench/releases/20261214T065746Z，健康接口 provider=postgres。
- 服务端 jobs.js SHA256 9a21aee720491c9d0980bffe1ca5f097027560d631ccf569110011760e20bbdd。在阿里云单独创建临时原生 PG 库，用已部署 API 实测采编通过通知发起人、无办公部长时提醒干事、重复审核 409、管理员代审给采编审核人计时、自动归档，以及管理员/外部人员不计工时，全部成功。只删除该次临时测试库。
- 更新后再次实测全部 21 个验收账号、当前/封存 Excel、28 份附件及真实 HTTPS 浏览器登录报表，全部成功。现有验收库仍为 49 任务 / 44 工时 / 28 文件。
- 群 Webhook 仍未配置，此次通知验证是站内通知/待发送记录，未声称群消息已发送。
