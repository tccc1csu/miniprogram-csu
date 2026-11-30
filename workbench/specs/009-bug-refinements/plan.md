# 实施规划

## Technical Context
沿用 Node/Express、React、原生小程序、CloudBase PG HTTPS 事务适配；不引入新基础设施。

## Constitution Check
通过：唯一后端、服务端授权、工时原子归档、封存不变、旧生产库保护、私有资料不入库外泄。六部门既有流程不变。

## Project Structure
server/article-import.js 负责受限公众号读取；server/idempotency.js 与006迁移负责创建请求去重；reports.js负责批量核定；deployment/import-directory.mjs负责本机Excel开户。两端使用同一HTTP接口，网关增加白名单。

## Implementation
先迁移与服务端测试，再权限、预览、去重、核定与账户导入，最后两端表单和展示。云端迁移先于新服务，账号导入独立事务可重跑。部署失败保留当前版本并报告。

## Validation
新增集成测试：教师四类需求、非半小时输入、创建重试/冲突、同安排/稿件、预览白名单清洗和批注保护、核定撤销越权及封存。执行全回归、移动契约、构建、浏览器及云端健康验证。

真实链接修复：先重现 `/s` 查询参数链接跳转 `/mp/wappoc_appmsgcaptcha` 的实际行为，分类识别微信验证和失效，不跟随验证页；前端补全原文打开和富文本粘贴引导。只改读取与交稿体验，不改数据库、权限、既有版本或工时。
