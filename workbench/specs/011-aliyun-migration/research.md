# Research

- Decision: 复用原生 pg 直连模式；Rationale: VPS 本机数据库无需 CloudBase HTTP RPC/PGlite 工作镜像；Alternatives: 继续使用 CloudBase PG 会保留其持续计算费用。
- Decision: 原生服务 + systemd，前端在本机构建；Rationale: 两 GiB 内存和国内镜像拉取限制；Alternatives: Docker Compose 仍可后续引入，本阶段不依赖本机未安装的 Docker。
- Decision: 附件放现有 file_payloads；Rationale: 完整数据库备份可一起恢复，保留下载鉴权；Alternatives: 单独对象存储引入新费用和一致性问题，待容量增长再考虑。
- Decision: 恢复时临时把 FK 延迟检查，提交前校验后恢复属性，操作在一笔事务；Rationale: 保留自关联任务和任意表顺序，普通库所有者也能导入；不使用生产应用超级用户和禁用全部触发器。
- Decision: 不复用旧 sessions 与 wechat_nonces；Rationale: 避免验收副本接受旧 bearer；保留微信绑定和密码散列。
- Decision: 备案前环回监听，SSH 隧道验收；Rationale: 不以 HTTP 传真实密码、不公开未备案域名。服务器安装和资料迁移不依赖备案。
- Execution dependency: SSH 22 已返回 OpenSSH_9.6，用户尚需添加本次迁移公钥。没有阿里云控制台登录和本地阿里云凭据。
