# Tasks: 阿里云迁移

**Input**: spec.md、plan.md、research.md、data-model.md、contracts/deployment.md。

## Phase 1: Setup

- [x] T001 明确部署替代决定、备案前权威和无删除边界，记录于 specs/decisions.md 和 specs/011-aliyun-migration/spec.md。
- [x] T002 通过 Spec Kit 模板解析生成规划与设计、完成质量检查，记录于 specs/011-aliyun-migration/plan.md。

## Phase 2: Foundation

- [x] T003 在 server/runtime-config.js、server/index.js、server/db.js 实现显式生产 provider、有限连接和后台开关，遵照 data-model.md 的 Target.provider 与 Target.jobs。

## Phase 3: US1 完整恢复

独立验收：全部行和附件一致，损坏/非空导入失败且回滚。

- [x] T004 [US1] 在 deployment/vps/restore.mjs 验证并恢复快照、FK、identity 和空目标保护，遵照 data-model.md 的 Backup.format、Backup.sha256、Backup.tables、Backup.sessions。
- [x] T005 [US1] 在 deployment/vps/restore.mjs 验证附件并填充数据库附件载荷，遵照 data-model.md 的 Attachment.id、Attachment.size、Attachment.sha256。
- [x] T006 [US1] 在 tests/vps-migration.test.js 检查恢复、权限/封存、损坏回滚、非空保护和序列，恢复用户接受的既有完整备份，记录 specs/011-aliyun-migration/validation.md。

  范围变更：最新导出实际报 DATABASE_RESOURCE_ISOLATED；2026-12-14 用户明确接受现有数据，不再要求本阶段取得最新快照。测试和 2026-12-09 revision 354 完整备份恢复全部通过；未把失败导出记为成功，未擅自恢复付费资源。

## Phase 4: US2 独立服务

独立验收：目标重启后登录、报表、附件仍可用，数据库不对公网暴露。

- [x] T007 [US2] 在 deployment/vps/package.mjs 生成白名单发布包，提供 deployment/vps/workbench.service、环境样例和备份服务。
- [x] T008 [US2] 通过 SSH 在目标安装和初始化关系数据库，复制发布包并恢复，私有证据保存 .data/vps-migration/，结果写 specs/011-aliyun-migration/validation.md。
- [x] T009 [US2] 在目标进行原生 PG、角色/附件/报表和重启验收，结果写 specs/011-aliyun-migration/validation.md。

## Phase 5: US3 切换准备

独立验收：文档明确备案后两端最终同步和回退边界。

- [x] T010 [US3] 在 deployment/vps/README.md 说明 SSH 隧道、备案/HTTPS、微信身份迁移、两端停写同步和腾讯云退订前置检查。

## Phase 6: Verification

- [x] T011 运行新增用例、现有 npm test 和前端构建，记录 specs/011-aliyun-migration/validation.md；检查发布包不含密钥、备份或个人文件。
- [x] T012 在 specs/011-aliyun-migration/validation.md 明确本机/远程已完成与未完成，不提前标记正式切换或退款完成。
- [x] T013 合并同事提交 f847411，运行业务与迁移检查、构建并部署阿里云私有预览，验证新增通知及审核工时。

## Dependencies

T001 → T002 → T003；T004/T005 → T006；T006/T007 + SSH 权限 → T008 → T009。T010 可在等待权限时进行。T011/T012 汇总证据。

## Parallel opportunities

T007 发布包文档与 T004 恢复逻辑无文件冲突，可独立准备；本轮采用顺序执行，不创建子任务聊天。

## Implementation strategy

先完成可携带资料和空目标恢复工具，再部署验收副本；备案和最终同步独立于本阶段，不提前切换正式入口。
