# 迭代 5 · 判据闸门

## A · AI 起草

### A0 本轮取自哪些用户故事

- **US-5（违约约束与记录）** → 本轮取 AC-5.3（管理员查看记录且不能改违约记录）
- **全量回归**：前四轮 12 条 AC（AC-1.1、AC-1.2、AC-1.3、AC-2.1、AC-2.2、AC-2.3、AC-3.1、AC-3.2、AC-4.1、AC-4.2、AC-5.1、AC-5.2）在本轮不做新实现，只用 `pnpm test` 回归确认 21 条测试全绿（每轮新增一条验收，跳到 21 条）

### A1 判据（一个场景一段）

#### AC-5.3　管理员查看记录且不能改违约记录
- **类型**：正常
- **Given**：管理员已登录（`x-user-id: ADM, x-role: admin`）；库中座位 S1、S2、S3；学生 A 有 S1 09:30–11:30 的预约且时钟拨到 09:46 已超时未签到（1 条违约）；学生 B 有 S2 10:00–12:00 的 `reserved` 预约
- **When**：管理员 `GET /admin/reservations` 查全部预约；`GET /admin/violations` 查违约记录与各学生违约次数；管理员 `PATCH /admin/violations/:id` 改状态为 `reserved`；管理员 `DELETE /admin/violations/:id`；学生 A `GET /admin/violations`
- **Then**：预约列表 200 且含 2 条（A 的 `violated_released`、B 的 `reserved`）；违约接口 200 且 `items` 仅 1 条为 A 的 `violated_released`、`counts` 里 A=1、B=0；PATCH 与 DELETE 均 403 且 `message=违约记录不可修改或删除`，之后违约记录仍 1 条、状态仍 `violated_released`、A 违约次数仍 1、预约列表中该条仍 `violated_released`；学生 A 调违约接口 403
- **级别**：L2
- **测试**：`tests/admin-records.test.ts:36`

#### AC-1.2　并发抢同一座位（回归，异常）
- **类型**：异常
- **Given**：学生 A、B 均已登录；座位 S1 在 09:30–11:30 时段空闲；测试时钟 2026-12-31 09:00
- **When**：A、B 同时提交座位 S1、09:30–11:30 的预约（`Promise.all` 并发两条 `POST /reservations`）
- **Then**：恰好 1 条返回 201、1 条返回 409 且 `message=该座位该时段已被预约`；库中该座位该时段只有 1 条有效预约，归属于 201 的那一方
- **级别**：L3
- **测试**：`tests/reservation.test.ts:47`

### A2 本轮不做什么

| 砍掉的 | 谁的什么需求这轮没被满足 |
|---|---|
| 本轮不做管理员记录的分页、筛选、导出 | 管理员要看「某一天某座位」的明细只能自己在全量列表里翻 |
| 本轮不做管理员修改预约状态（取消/补签）的任何入口，违约记录保持只读 | 管理员发现误判违约时没有任何更正手段（按 PRD 明确不做，留作已知限制） |
| 本轮不做前端页面（仍只有 HTTP 接口，测试用 `inject()` 打真实请求） | 演示时需用接口/测试输出观察，不能点页面 |

### A2b 新增场景申请（默认留空）

| 想补的情况 | 为什么 PRD 当时没想到 | 建议编号 | 学生确认（是/否） |
|---|---|---|---|
| 无 | | | |

### A3 反向验证（变异）

- 把 `PATCH /admin/violations/:id` 的 `return reply.code(403)...` 改成真的写库把状态改成 `reserved`，AC-5.3 应变红（记录被改）。
- 把 `DELETE /admin/violations/:id` 改成删掉该条并返回 200，AC-5.3 应变红（违约列表条数变 0）。
- 把 `GET /admin/violations` 的违约次数聚合改成恒 0（不按状态过滤），AC-5.3 应变红（A 的次数应为 1）。
- 把 `GET /admin/violations` 的 `requireAdmin` 换成 `requireLogin`（学生也能看），AC-5.3 应变红（学生 A 得 200 而非 403）。

## B · 学生审核

### B1 逐条批注

- B-AC-1.2 回归已核对，无改动（08:53）
- B-AC-5.3 已核对，无改动（08:53）

### B2 本轮我的判断

- **AI 最可能脑补的一处是**：`GET /admin/violations` 的 `counts` 只统计「有违约的人」，这样 `counts.find(B)` 会得到 `undefined`，AC-5.3 的「B=0」断言就落空甚至报错。已确认 counts 要对「有预约记录的所有学生」都给出条目（含 0）。
- **我特意加严的一条是**：改/删违约记录被拒后，不只断言 403，还重新查了 `GET /admin/violations` 与 `GET /admin/reservations` 确认条数、状态、违约次数全部没变，防止「先删再返回 403」；同时断言学生调 `/admin/violations` 仍 403，防止新接口开权限口子。

逐条核对后确认 AI 未脑补，理由是：查看预约/违约记录、违约次数、改与删违约记录被拒，都出自 `docs/需求文档.md` AC-5.3 与权限矩阵；Then 均为状态码、文案与列表数据。

**本轮新增实体 / 字段核对**：

| 新增的实体类 / 字段 | 被哪条 `AC-n.m` 逼出来 | 唯一约束用什么装饰器 / 删除关联 | 谁可改 |
|---|---|---|---|
| 无新增实体/字段；沿用 `Reservation.status='violated_released'` 作为违约记录来源 | AC-5.3 查违约记录与违约次数 | 不涉及库约束 | 违约记录只读，管理员改/删一律 403 |
| 无新增字段；新增 `GET /admin/reservations`、`GET /admin/violations`、`PATCH /admin/violations/:id`、`DELETE /admin/violations/:id` 四个入口 | AC-5.3 管理员查看记录、改删被拒 | 不涉及库约束 | 仅管理员（`requireAdmin`）；后两个入口固定 403 |

<!-- gate-approval: 由 /approve 命令写入，学生勿手动编辑 -->

---

## 开工前自检（学生做，AI 只读）

- [ ] A1 每个场景都是独立一段、六行齐全（没有又退回表格）
- [ ] A1 每条 Then 都是机器能判的，没有 L1 混进来
- [ ] A1 每条都指到了测试文件
- [ ] A2 每一行都写了"谁的什么需求没被满足"
- [ ] A3 写了变异方法和预期变红的场景编号
- [ ] B1 每个 `B-AC-n.m` 都有判断与理由，不是清一色"同意"
- [ ] B2 写清了 AI 可能脑补的一处
- [ ] 批准标记存在，且与 A 区内容匹配（改过 A 区就要重新 `/approve`）

<!-- gate-approval v1 h:9bfe762b8fd7158d t:2026-12-31 08:53 by:zsh66-ZD -->
