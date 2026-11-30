# 数据变更

request_keys(user_id,key)联合主键，digest为输入摘要，result为创建结果JSON；同一事务写任务和请求记录。FK指向users；新增云端snapshot/command白名单。

其余复用versions.preview_html/preview_url、worklogs.confirmed、adjustments旧/新值与操作者时间。既有账号不修改，导入新账号使用散列密码。
