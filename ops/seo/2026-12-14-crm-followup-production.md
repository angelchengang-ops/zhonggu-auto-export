# CRM 客户跟进提醒一期正式发布验收

2026-12-14，北京时间。用户已明确批准上线。

## 版本与启用

- [PR #51](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/51) 来自 `crm/followup-tasks-20261214`，合并前版本 `d9fe551abe5551f9967bce3fe3ae166d30947d2e`，基线 `55135736deb839a81089f96a13144972149beaf3`。12:00:04 合并为 `61ddf1fc73b55d022652f1f1642652251976038b`，相对基线前进 1 个提交，21 个文件与最终验收版本逐一核对一致。
- [正式部署](https://app.netlify.com/projects/zhonggu-auto-export/deploys/6b1f69c62097d94da31b72b0) 为 Published，显示 24 个函数。仅在 Production 环境设置 CRM_FOLLOWUP_START_AT 为 2026-12-14T12:02:00+08:00。项目可用配置为 All scopes，时间为非敏感参数。历史在手客户从启用起 7 天内梳理。没有批量迁移。
- [销售端](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49208626155)和 [PostgreSQL](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49208626216) 最终检查均完成。干净构建，174 项测试全部通过，174 个 HTML 文件、144 个站点地图地址、338 项公开页面浏览器检查。销售和管理员的 390 和 1280 像素模拟均通过。备份恢复测试仅使用 CI 隔离库。
- 正式域名使用本机 Chrome 管理员会话，只读访问待办合集。已核实 6 个分类、按负责人筛选与历史清单行数一致、12 月 21 日 12:02 的期限、记录跟进窗口及结果和说明必填。窗口已取消。没有客户写入、手动试发、客户联系、报价或公开页面修改。普通访问可能记录审计日志。
- Netlify 正式环境显示 crm-followup-reminders 为 Scheduled，每 5 分钟运行。12:05:16 首次启用后扫描，队列检查、错误、新建数量均为 0，用时 2911.60 ms。该次无须发送新通知，故未验证钉钉实际收件、实体手机或定时日报送达。

## 后续核查与回退

销售有待办时 09:00 汇总，16:00 未完成提示，17:30 主管理员日报。通知已按批准规则启用。核查真实收件需区分已受理、已送达和未确认。回退时保留客户记录及队列，先暂停提醒再按原流程回退代码，保留原启用时间。回退前复核新增跟进字段与旧版本兼容性。未测试线上数据库恢复或大规模并发。
