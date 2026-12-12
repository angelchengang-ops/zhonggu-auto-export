# CRM 数据切换

正式入口仍由 Netlify 提供。生产环境配置 CRM_STORAGE_MODE=controlled 后，每次操作读取私有 Blobs 中的 pg-cutover/state。公开表单在切换窗口和 PostgreSQL 模式下按提交编号写独立收件，成功持久化才返回成功。Netlify 定时函数每分钟处理待入库收件，确认办公室数据库中存在对应记录后才把通知送入现有钉钉队列。销售直接通过原后台操作办公室数据库。

## NAS

在独立项目目录放置 compose.yaml 和 schema.sql，先创建 backups 目录。数据库只监听项目的 Unix socket。db 的健康探针运行 SELECT 1，schema 成功后退出属正常。backup 每晚北京时间 21:00 起生成 pg_dump 自定义格式备份，保留最近两周的本机文件。确认 Hyper Backup 所选 docker 共享文件夹中勾选了此子目录，并验证实际的家庭副本。

联调服务通过 compose.gateway.yaml 与基础配置一起运行。准备 gateway.py、storage.py、Dockerfile、schema.sql、migrate.py 和 .dockerignore。将新的随机传输密钥作为只读文件挂载到网关，UID 17761 有读取权限，其他普通用户无读取权限。Netlify 的 CRM_STORAGE_KEY 与该文件一致。CRM_STORAGE_URL 必须是已验证 TLS 的专用 /crm-storage/v1 路径，由现有受控代理仅转发该路径至本地 18746。禁止公开数据库或 DSM 端口。生产密钥只配置在正式站的函数作用域，预览与 CI 使用独立测试资源。

## 切换及核对

1. 在隔离环境确认 Netlify 到 NAS 的双向请求、管理员与销售范围、旧卡片权限与指向。数据库和家中备份须实测还原；CI 用模拟数据验证相同结构。
2. 由私有运维环境运行 cutover.cjs blobs 初始化控制记录，再执行 cutover.cjs drain。配置生产函数后发布一个网站版本。旧版本写操作排空后，再确认旧部署地址和后台任务无法继续向旧表写入。网站新收件继续保存在 Netlify。
3. 通过 export.cjs 导出到部署目录以外的独占私有文件。它会连续核对两次原始记录、所有者标记和恢复登记。保持旧源快照原样留存。
4. 在空目标库内运行 migrate.py load 和 migrate.py verify。导入事务验证完整原始记录、每条备注、负责人、测试标记及元数据。若源数据继续变化，停留在 drain，再取新的可信快照，并用新的空目标核对；不得清空已使用的数据库。
5. cutover.cjs postgres <私有快照文件> 再核验当前源版本、原始资料、标记和实际 NAS 数据库，使用条件写入一次切换。监视 pending 收件、定时函数错误与钉钉队列。核验原客户及旧卡片；生产隔离测试按既有认证和每日查重规则操作。
6. 确认 Hyper Backup 下次备份确实含有新的逻辑备份文件。从家庭 NAS 取出样本在独立空库还原，核对记录与跟进数据；检查办公室单盘故障后的恢复凭据和代码是否另有保管。

## 异常处理

处于 drain 时保留已接受的收件并修正故障。PostgreSQL 已接受过销售修改后，不能直接指回旧快照。需要回退时先暂停员工写入，继续接收网站原始询盘，将变更后的客户、跟进和隔离登记导回单独的新目标，完整核对后再切换。外部 webhook 的不确定发送记录保留在独立回执中，须核对接收端结果后再决定重发。
