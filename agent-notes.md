# agent-notes · 每人一份（按轮追加）

## 第 1 轮 · zsh66-ZD

1. **我让 agent 做了什么**：按 `docs/iter-01/gate.md` 的 A1，写 `Seat`/`Reservation` 两个实体类（含 `activeKey` 唯一索引）和 `POST /reservations`、`GET /seats/:id/availability`、`GET /me/reservations`、`GET /me/summary` 四个学生接口，先写验收测试看红，再实现到绿，最后做三次变异。

2. **它错在哪**：它第一次给的"红"是 `Cannot find module '../src/app'`——测试连模块都导入不了，根本没跑到业务断言；另外 AC-1.2 的冲突判断一开始只写在应用层预检查里，没有 `activeKey` 唯一索引在库层兜底，并发下可能两个请求都通过预检。

3. **我怎么发现的**：跑 `pnpm test` 看到 `Error: Cannot find module '../src/app'`，对照骨架指南"红要来自业务规则不成立"才发现这不是真红，于是先写实体建表、路由挂 501 桩重跑，得到 `expected 501 to be 201`；唯一索引那条是在做变异 M3 时发现的——去掉 `@Index` 与预检查后 `expected [ 201, 201 ] to deeply equal [ 201, 409 ]`，说明必须有一层库约束兜底（`src/entities/reservation.ts:13`）。

## 第 1 轮 · ywk-Y

（待本人补充：本轮由 zsh66-ZD 与 agent 执行，ywk-Y 未参与实操；按规则不代写，避免出现"没跑过却写了自述"的记录。）

## 第 2 轮 · zsh66-ZD

1. **我让 agent 做了什么**：按闸门 2 的 A1 写签到：先写单元测试（时间窗）与三条验收测试看红，再抽 `checkinState()` 纯函数、把「超时未签到释放」做成每个学生入口前的 `releaseExpired()` 惰性结算、新增 `POST /reservations/:id/checkin`、给 `/me/summary` 加 `violationCount`。

2. **它错在哪**：本轮实现一次转绿，没出现返工；最接近出错的是边界与入口覆盖——若把 `>` 写成 `>=`，第 15 分钟整会被误判超时，若只在签到路由里判超时，B 查可用性会拿到 `available=false`。

3. **我怎么发现的**：红阶段 `pnpm test` 直接给出 `expected false to be true`（AC-2.2）和 `expected 'in_window' to be 'before_start`（单元测试）；转绿后用变异 M1 把 `>` 改成 `>=`，确实看到 `AC-2.1` 报 `expected 409 to be 200`、单元报 `expected 'expired' to be 'in_window'`，确认断言挡得住。

## 第 2 轮 · ywk-Y

（待本人补充：本轮由 zsh66-ZD 与 agent 执行，ywk-Y 未参与实操；按规则不代写。）

## 第 3 轮 · zsh66-ZD

1. **我让 agent 做了什么**：按闸门 3 写取消预约与违约上限：先写 `tests/cancel.test.ts`、`tests/violation-limit.test.ts`、`tests/unit/violation-limit.test.ts` 并留占位桩看红；签字后实现 `POST /reservations/:id/cancel`（本人校验→已签到 409→非 reserved 409→置 `cancelled` 并清 `activeKey`）、把 `isViolationLimitReached()` 改成 `>=`、在预约入口每日上限之后加违约上限拦截，再做四条变异。

2. **它错在哪**：占位桩只写了最表面的「恒返回 false」，没有先想到取消必须同时让出 `activeKey`——唯一索引 `@Index(['activeKey'], {unique:true})` 会让「只改 status 不清键」的实现在 AC-3.1 的 B 预约那步直接 409。变异 M1 证实了这个坑真实存在（`expected 409 to be 201`）。

3. **我怎么发现的**：红阶段 `pnpm test` 给出 `expected 404 to be 200/409` 和 `expected 201 to be 409`；转绿后逐条做变异，M1 删掉 `r.activeKey = null;` 时 AC-3.1 立刻红，M2 删「已签到不能取消」时 AC-3.2 文案断言红（`expected '该预约已失效' to be '已签到不能取消'`），M3/M4 让 AC-5.2 与单元测试红，确认断言挡得住。

## 第 3 轮 · ywk-Y

（待本人补充：本轮由 zsh66-ZD 与 agent 执行，ywk-Y 未参与实操；按规则不代写。）

## 第 4 轮 · zsh66-ZD

1. **我让 agent 做了什么**：按闸门 4 先写 `tests/admin-seat.test.ts` 与 `tests/permission.test.ts` 看红；签字后加 `requireAdmin`/`requireLogin` 两个鉴权 helper、`GET /seats`、`POST /admin/seats`、`POST /admin/seats/:id/disable`、`GET /reservations/:id`（仅本人可看），再做四条变异。

2. **它错在哪**：本轮实现一次转绿，没出现返工；最接近出错的是「重复新增座位」——占位阶段只想到 `POST /admin/seats` 建一条，没考虑同一 id 再提交一次会把停用座位覆盖回 `active`（绕过停用），实现时补了 409「座位已存在」；另外变异 M4 时第一次脚本匹配不到行是因为文件是 CRLF，不是逻辑问题。

3. **我怎么发现的**：红阶段 `pnpm test` 给出 `expected 404 to be 201/403`；转绿后逐条变异，M1 把停用改成 `active` → AC-4.1 红（`expected 'active' to be 'disabled'`），M2/M3 分别把 `requireAdmin`/`requireStudent` 的角色判断短路 → AC-4.2 两次都红（`expected 201 to be 403`），M4 删 `GET /reservations/:id` 的本人校验 → AC-5.1 红（`expected 200 to be 403`）。

## 第 4 轮 · ywk-Y

（待本人补充：本轮由 zsh66-ZD 与 agent 执行，ywk-Y 未参与实操；按规则不代写。）

## 第 5 轮 · zsh66-ZD

1. **我让 agent 做了什么**：按闸门 5 先写 `tests/admin-records.test.ts` 看红；签字后加 `GET /admin/reservations`、`GET /admin/violations`（`items` 只放 `violated_released`，`counts` 覆盖所有有预约的学生含 0）、`PATCH/DELETE /admin/violations/:id` 固定 403「违约记录不可修改或删除」，再跑四条变异和全量回归。

2. **它错在哪**：本轮实现一次转绿，没返工；出问题的是**闸门设计的回归场景**——第 5 轮只有 AC-5.3 一条新 AC（正常型），A1 为满足「至少一条异常/边界 + 至少 2 条场景」把 AC-1.2 当回归项写进 A1，结果 `ac-coverage` 要求它在本轮也有红绿证据（只能写 `red waived`），`spot-check` 默认 seed 又只抽非正常型、正好抽中 AC-1.2 报「红证据不全」。

3. **我怎么发现的**：跑 `node tools/ac-coverage.mjs --iter 5` 先报 `✗ C5 AC-1.2 没有红证据/绿证据`，补 green 与 `red waived` 后通过；接着 `node tools/spot-check.mjs --iter 5` 退出码 1、输出「✗ 有红证据 不全」，看工具源码里 `--ac` 参数后改用 `--ac AC-5.3` 生成抽验单，并在 `acceptance-record.md` 与 `retro.md` 里写明原因。

## 第 5 轮 · ywk-Y

（待本人补充：本轮由 zsh66-ZD 与 agent 执行，ywk-Y 未参与实操；按规则不代写。）
