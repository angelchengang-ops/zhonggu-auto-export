# 车辆智能上架发布核对记录

2026-12-18 至 2026-12-21，时间按北京时间记录。本文只记录本次发布涉及的车辆功能和已完成的验证。

## 变更及验证

| 变更 | GitHub main 合并提交 | 隔离测试 | 正式验证 |
| --- | --- | --- | --- |
| [配置名保护 #65](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/65) | 56524ba | [210 项](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/50207856205) | Netlify 已发布，目录核对通过 |
| [独立双模型复核 #66](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/66) | 5dc51a0 | [213 项](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/50263946437) | Netlify 已发布，主用通道的五语样车通过 |
| [区分校验阶段 #67](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/67) | a2c5dde | [215 项](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/50268388941) | Netlify 已发布，备用生成缺少俄语或阿语原文，系统拒绝回填 |
| [约束俄语、阿语 #68](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/68) | 3da5804 | [216 项](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/50269422205) | Netlify 已发布，备用生成的中文残留被拦截 |
| [术语表及全字段校验 #69](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/69) | 56c2315 | [217 项](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/50270508250) | Netlify 已发布，备用通道五语样车生成和复核通过 |

上述每轮均通过构建、站点检查和 340 + 338 次表单页面检查，包括 390px 与 1280px 环境。车辆数据的隔离备份恢复测试和独立 CRM 回归通过。没有用真实客户或正式询盘测试。覆盖故障切换和拒绝保留原稿的模拟测试，没有人为切断正式模型服务。

## 实际结果

- 独立车辆模型服务一次性手动部署成功。正式样车为 2026 款吉利银河星愿 410km 自在版，主用 Gemini 生成和 DeepSeek 复核通过，英、法、西、俄、阿文案均保留 Zizai 与 410 km。
- 备用为 GPT-5.4 mini 生成、Gemini 复核。最早一次只显示校验失败，后两次分别定位到语种不完整和中文残留。未通过的样车不启用备用通道，不覆盖既有内容。
- 正式车辆接口未返回过期缓存，共 48 条，均已上架，目录版本 1。缤越全景天窗版仍为南沙港 FOB USD 9,500，供应待确认。样车没有保存或发布，未修改现有报价。
- 每次实际生成均需管理员确认。审核明确拒绝时不得通过换模型绕过。通过后由管理员决定是否填入表单，保存、提交审核和发布仍为独立操作。

## 2026 年 12 月 21 日正式验收

- GitHub 主分支和 Netlify 当前发布版本均为 56c2315。6 份核心代码与测试文件已比对。复跑 24 项 Node 测试和 6 项 Python 测试，全部通过。
- 在正式后台用固定星愿样车运行备用通道。GPT-5.4 mini 生成、Gemini 3.8 Flash 复核通过，系统已启用备用通道。英、法、西、俄、阿五段文案均保留 Zizai 和 410 km，未见中文残留或自动驾驶误译。主用通道返回已通过的记录，本次没有重复生成主用样车。
- 测试前后逐条对比，48 条官网记录完全一致，目录版本 1，全部在架，未使用过期缓存。后台待审核 0 条。没有保存、送审或发布样车。
- 管理页面首次读取目录时提示车辆服务暂时不可用，重新加载及后续刷新均成功。暂未定位首次失败的原因。通道自动切换仅在隔离环境模拟，未中断生产服务。

## 版本与回退

代码来自各次最新主分支及独立开发分支。最终候选 6da858f，主分支 56c2315。日常工作区不参与本次生产构建，尚未同步。该记录独立于生产分支，不触发新的正式发布。

部署已留存车辆库备份及原网关。后续若需回退，先取得回退授权，备份新增工作并核对线上数据。网站按影响范围逆序创建还原提交并复验，避免覆盖其他业务变更。如需回退车辆模型服务，先确认网站与原接口兼容，恢复已核对版本的车辆网关并验证目录和报价，再停用独立模型服务。无需覆盖现有车辆库或 CRM。
