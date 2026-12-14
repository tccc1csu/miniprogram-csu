# Deployment contracts

- NODE_ENV=production DATABASE_PROVIDER=postgres DATABASE_URL=<server-only>：使用关系数据库，缺少 URL 必须拒绝启动。
- BACKGROUND_JOBS_ENABLED=false：禁用启动/周期后台任务和 internal/jobs；验收副本采用此值。正式运行用 true（默认）。
- APP_ORIGIN=https://qncmzx.cn：备案并配置 HTTPS 后设置，不用于本阶段抢先上线。
- Restore CLI: DATABASE_URL=... node deployment/vps/restore.mjs <backup-directory>；只作用于空白目标。成功输出表/行/附件及验证结果，失败输出无凭据错误并回滚。
- /api/v1/health 保留既有语义，回报 provider=postgres；session cookie 的 Secure/HttpOnly 不削弱。
- 发布包白名单只包含 server、deployment/vps、构建产物和 package*.json；私有备份/密钥另行加密通道传输。
