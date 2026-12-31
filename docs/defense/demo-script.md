# 3 分钟演示脚本 · 第 21 组

> 题目：面向高校图书馆自习区的座位预约与签到管理
> 演示方式：**不点页面**，用真库（SQLite `:memory:`）+ 真 HTTP 入口（Fastify `inject()`）的验收测试逐条走；每条只看断言结果，不念实现。
> 统一命令（在仓库根目录）：`pnpm vitest run <文件> -t "<AC 编号>"`

## 0. 开场（10 秒）

“我们做的是自习区座位预约：学生选座位和时段预约、15 分钟内签到、超时自动释放并记违约；管理员维护座位、看记录但不能改违约记录。下面按 5 轮的唯一新增各演一条。”

## 1. 第 1 轮 · 预约与并发抢座（40 秒）

- 命令：`pnpm vitest run tests/reservation.test.ts -t "AC-1.2"`
- 讲什么：两人在同一时刻抢同一座位同一时段，**恰好 1 个 201、1 个 409「该座位该时段已被预约」**，库里只有 1 条有效预约。
- 指代码：`src/app.ts` 的 `POST /reservations`（冲突预检 + `activeKey` 唯一索引兜底，`src/entities/reservation.ts` 的 `@Index(['activeKey'], { unique: true })`）。
- 一句话点：并发不是靠“查一下再写”拦的，是数据库唯一索引兜底。

## 2. 第 2 轮 · 签到与超时自动释放（40 秒）

- 命令：`pnpm vitest run tests/checkin.test.ts -t "AC-2.2"`
- 讲什么：预约 09:30–11:30，时钟拨到 09:45:01 仍没签到 → 下一次查询时座位已变 `available=true`、该预约变 `violated_released`、违约次数变 1；本人此时再签到被拒「已超时释放」。
- 指代码：`src/domain/checkin-window.ts` 的 `checkinState()`（右闭：第 15 分钟整仍可签），`src/app.ts` 的 `releaseExpired()` 惰性结算（不跑常驻定时任务）。
- 一句话点：超时释放是“下次任何学生操作时按当前时间结算”，结果等价、不超支。

## 3. 第 3 轮 · 取消与违约上限（30 秒）

- 命令：`pnpm vitest run tests/cancel.test.ts tests/violation-limit.test.ts`
- 讲什么：未签到前取消 → 座位立即能被别人约到；已签到取消被拒；累计违约 2 次后新预约被拒「违约次数已达上限」。
- 指代码：`src/app.ts` 的 `POST /reservations/:id/cancel`（`status='cancelled'` 且 `activeKey=null`）、`src/domain/violation-limit.ts` 的 `isViolationLimitReached()`（`>=`，边界含等于）。

## 4. 第 4 轮 · 管理员维护与越权拒绝（30 秒）

- 命令：`pnpm vitest run tests/permission.test.ts -t "AC-4.2"`
- 讲什么：学生调管理员接口 403「无权限」；管理员替学生预约或签到 403「管理员不能代学生操作」，数据不变。
- 指代码：`src/app.ts` 的三个鉴权 helper：`requireStudent` / `requireAdmin` / `requireLogin`。

## 5. 第 5 轮 · 管理员看记录但不能改违约（30 秒）

- 命令：`pnpm vitest run tests/admin-records.test.ts`
- 讲什么：管理员能看全部预约与违约次数；改/删违约记录一律 403「违约记录不可修改或删除」，改完前后 `items` 条数、状态、次数都没变。
- 指代码：`src/app.ts` 的 `GET /admin/reservations`、`GET /admin/violations`、`PATCH/DELETE /admin/violations/:id`。

## 收尾（10 秒）

- 全量回归：`pnpm test` → `9 files / 21 tests passed`，覆盖 PRD 的 13 条 AC（`docs/iter-05/acceptance-record.md` 有对照表）。
- 砍掉了什么：人脸/二维码签到、小程序推送、多校区、罚款/信用分、常驻定时任务（代价见 PRD §9 与各轮 `gate.md` A2）。

## 演示前检查（自己先跑一遍）

1. 在仓库根目录执行 `pnpm test`，确认 21 条全绿、不超过 3 秒。
2. 再执行 `node tools/ac-coverage.mjs --iter 5`、`node tools/gate-check.mjs`，确认无 ✗。
3. 若现场投影字太小，直接把 `pnpm vitest run tests/admin-records.test.ts` 这种整文件输出投出来即可，不用逐条 `-t`。
4. 备用一句话（被问“为什么没有前端页面”）：按课程约束前端只做最小观察面，本轮以 HTTP 接口 + 验收测试为交付口径，页面不在验收标准里。

## 应对追问（五问备选答案）

| 追问 | 一句话答 |
|---|---|
| 先红后绿怎么证明 | `docs/iter-0N/evidence.md` 每条 AC 有 `red` / `green` / `mutation` 标记，四轮变异分别只打红对应 AC。 |
| 并发怎么保证只成功一个 | 先查冲突再写，两处都靠 `activeKey` 唯一索引兜底（DB 层冲突即 409）。 |
| 超时释放会不会漏 | 五个学生入口前都调 `releaseExpired(now)`；不依赖定时任务，按当前时间算结果一致。 |
| 哪里最容易坏 | `activeKey` 的让出（取消/超时必须置 null，否则座位永远释放不出来）；`>` 与 `>=` 的边界（第 15 分钟整、违约第 2 次）。 |
| 哪些没做 | 见 PRD §9：人脸/二维码、推送、多校区、罚款/信用分、统计报表、多语言、常驻定时任务；代价逐条写明。 |
