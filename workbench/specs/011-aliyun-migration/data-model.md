# Data Model

没有新增业务表，沿用现有 41 张表；新目标不带 CloudBase 管理面表。

## Backup

- Backup.format: 必须为 youth-workbench-backup-v1。
- Backup.sha256: 必须等于 JSON.stringify(snapshot) 的 SHA-256。
- Backup.tables: 必须与目标业务表集合完全一致；只清空初始迁移播种的规则/政策，不覆盖已有业务。
- Backup.sessions: 导入后为空，用户重新登录；wechat_nonces 同样清空。

## Attachment

- Attachment.id: 必须可安全用作单层备份文件名，并对应 files.id。
- Attachment.size、Attachment.sha256: 必须与导出字节一致；保留元数据并填入 file_payloads。

## Target

- Target.provider: production 只允许显式 cloudbase-http 或 postgres；postgres 必须有 DATABASE_URL。
- Target.jobs: 验收副本关闭调度，正式切换后开启；未配置外部通知不伪造消息发送。

任务自关联和 workflow_policy identity 在事务恢复时处理；封存内容逐值保留。
