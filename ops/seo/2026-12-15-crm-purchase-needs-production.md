# 中谷 CRM 采购需求发布核验

2026-12-15 北京时间 10:51 开始生产发布，随后在正式域名只读复核。

- [PR #55](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/55) 来自 codex/crm-purchase-needs-20261215，基线 a9cf266b6bed565816d5726d5ba8713410441f7f，测试提交 fed14e99f07e77933eea527a47c7d84af820b939，正式合并 fd1c3f28954384657e789d5b55ee27932fa7801b。合并前逐一核对 7 个文件和主线版本。
- [Netlify 生产部署](https://app.netlify.com/projects/zhonggu-auto-export/deploys/6b20ab4949c50b898ffd94ab) 显示 Published，提交 fd1c3f2，24 个函数。无数据库迁移。代码回退可单独 revert 该合并，先保留已录入的新字段数据，避免旧版写入丢字段。
- 增加三类多选和单台整数美元预算上下限，空值表示待确认。组合筛选按项目同时满足、价格范围相交。填写采购条件时按员工权限读取完整记录后分页，普通列表继续使用原有索引。未改公共表单、报价、原始预算及来源、负责人和跟进时限。
- [发布检查](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49450001036) 和 [PostgreSQL 集成](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49450001342) 均成功。构建、181 项测试、174 个 HTML 文件与 144 个站点地图地址、169 页共 338 次浏览器检查。管理员和销售在 390px、1280px 模拟浏览器通过。仅隔离数据库进行备份恢复。临时本地环境缺通知依赖的一项测试已在两次完整 CI 中通过。另在本地模拟存储和通知的环境跑通新增、编辑、区间校验、重开、交叉筛选。
- 正式域名 Chrome 管理员只读核实列表、新增、历史客户详情、编辑窗口和撮合交易筛选，两个窗口均取消。生产提交客户记录 0，未批量回填、未联系客户、未试发钉钉。正常查看可能产生审计日志。未在实体手机或正式销售账号写入验证。
- 旧本地日常工作区 b833216 含未提交的其他改动，本次保持原样，工作副本按远端基线独立验证。此文档记录不涉及运行代码。
