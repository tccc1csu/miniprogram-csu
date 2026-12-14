# Implementation Plan: 阿里云迁移

**Branch**: feat/unified-cloud-workbench | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

## Summary

保留统一 Express/React 后端，新增显式 postgres 生产运行模式；云环境导出全部关系记录和附件后，只导入空目标。阿里云用原生 PostgreSQL + Node.js + systemd，避免两 GiB 主机本地构建和额外容器常驻开销。备案前服务只监听环回，通过 SSH 隧道与本地 TLS 验收，腾讯云仍是权威。

## Technical Context

- Language/Version: Node.js 24、现有 JavaScript。
- Dependencies: Express 5、pg 8、ExcelJS；测试 Node test / supertest；前端 Vite 本机构建。
- Storage: 现有 001—008 共 41 张关系表。附件导入 file_payloads BYTEA，随 pg_dump 一起备份；不额外购买云数据库。
- Target: Alibaba Cloud Linux 4，2 vCPU / 2 GiB / 40 GiB，47.117.50.100。
- Goals: 当前全部角色与用例验收；控制 Node 堆和 PG 连接，禁止公网 PG。
- Constraints: 域名未备案、SSH 登录待用户添加公钥；旧服务不改，不启用验收副本通知/调度。
- Scope: 支持 VPS 部署，不改变六部门业务。小程序入口正式切换等待备案；不在本阶段替换生产登录流程。

## Constitution Check

业务基准和新决定留痕通过；关系型权威与服务端权限保留；原事务/归档/工时和封存不变；新增恢复失败测试及真实原生 PG 验证，分别标明本地与远程证据。设计后复核无原则例外。

## Project Structure

- server/runtime-config.js、index.js、db.js：显式 provider、限连接和受控后台开关。
- deployment/vps/restore.mjs：完整性、目标保护、事务、依赖、附件和序列恢复。
- deployment/vps/package.mjs、服务单元与配置：脱敏发布包、持久库、自动启动。
- tests/vps-migration.test.js：恢复安全边界和回归。
- specs/011-aliyun-migration/：本次规格、设计、任务及验证。

## Complexity Tracking

无新增业务架构；复用已有原生 pg 驱动与数据库附件路径。正式入口暂不切换。
