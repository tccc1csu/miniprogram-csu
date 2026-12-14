# Validation guide

1. 本机运行 node --test tests/vps-migration.test.js，再运行 npm test 与 npm run build。
2. 运行 node deployment/cloud-backup.mjs 导出最新快照；备份路径只保存在 .data。
3. SSH 登录目标、检查 OS/内存/磁盘/包来源，安装原生 Node 与 PostgreSQL；不开放 5432。
4. 将白名单发布包和完整备份复制到私有目录，建立空白数据库并执行 restore.mjs。
5. 验收副本设置 BACKGROUND_JOBS_ENABLED=false；监听 127.0.0.1，启动 systemd 服务。
6. 通过 SSH 隧道检查原角色、全部任务、报表与附件；重启服务并复核。
7. 备案、HTTPS 与微信合法域名配置完成后，按 deployment/vps/README.md 执行最终停写同步与切换。

原生 PG、远程安装和浏览器证据必须实际运行后记录，不能把 PGlite 单元测试视为远程部署成功。
