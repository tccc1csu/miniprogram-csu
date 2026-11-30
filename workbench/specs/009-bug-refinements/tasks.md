# 实施任务

## 基础与合约
- [x] T001 完成006数据库与云迁移、创建幂等事务和集成测试（server/idempotency.js、tests/refinements.test.js）。
## US1、US3、US7
- [x] T002 教师需求权限、同派发/稿件去重及半小时验证（server/domain.js、jobs.js）。
## US2
- [x] T003 安全公众号读取及旧版导入保护（server/article-import.js、app.js）。
## US6
- [x] T004 批量核定/取消、整批权限与审计（server/reports.js）。
## US4
- [x] T005 通讯录专用导入、dry-run、冲突报告及重跑验证（deployment/import-directory.mjs）。
## 两端界面 US1–US7
- [x] T006 网页提交锁、读取预览、任务折叠、批量核定、提醒步进（src/）。
- [x] T007 小程序对应入口、表单、正文、折叠、核定和网关白名单（miniprogram/、cloudfunctions/workbenchGateway）。
## 验证交付
- [x] T008 回归、构建、浏览器验证与CloudBase代码检查。
- [x] T009 云迁移、部署、通讯录开户及非破坏性线上验证。
- [x] T010 更新决定、必要文档和验证记录，检查私有资料后交付。

依赖：T001→T002–T005→T006–T007→T008→T009→T010。同文件修改顺序执行。

## 真实公众号链接修复
- [x] T011 重现临时预览链接的验证跳转，新增查询参数、验证页、外域跳转及页面错误分类回归。
- [x] T012 修复验证误报，补齐打开原文与粘贴导入入口；回归富文本保存、清洗和批注链路。
- [x] T013 执行测试、CloudBase语义检查、云端更新及原真实链接非破坏性验证，更新记录并同步GitHub。
