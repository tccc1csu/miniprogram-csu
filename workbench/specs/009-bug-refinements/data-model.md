# 数据变更

request_keys(user_id,key)联合主键，digest为输入摘要，result为创建结果JSON；同一事务写任务和请求记录。FK指向users；新增云端snapshot/command白名单。

其余复用versions.preview_html/preview_url、worklogs.confirmed、adjustments旧/新值与操作者时间。既有账号不修改，导入新账号使用散列密码。
# 排版审阅增量

version_annotations新增anchor_type（text/image，默认text）和image_index（图片锚点才有，从0计数）。文字保留start/end/quote校验；图片使用start=end=0及服务器生成的图片引用。始终关联task/version/stage/actor；原版本HTML与旧偏移不重写。007本地迁移与对应云迁移同序实施，RPC兼容旧容器缺省字段。
