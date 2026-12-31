# 迭代 2 · 红绿与变异证据

> 时间取自本机（2026-12-31，UTC+8）；验收测试走 `:memory:` 真库 + 真实 HTTP 入口，时钟通过 `createApp(':memory:', { now })` 注入，可精确拨到 09:29:59 / 09:45 / 09:45:01。

## 1. 红（先写测试，实现前必须看到失败）

实现前只有占位桩 `src/domain/checkin-window.ts`（恒返回 `in_window`），签到路由还不存在；三条验收测试分别因断言不成立而红。

```
$ pnpm test
 × 早于开始时间 1 毫秒：不能签到        AssertionError: expected 'in_window' to be 'before_start'
 × 超过开始时间 + 15 分钟 1 毫秒：已超时  AssertionError: expected 'in_window' to be 'expired'
 × AC-2.1 ... 期望 200，实际 404（签到路由尚未实现）
 × AC-2.2 ... 期望 available=true，实际 false（超时座位还没被释放）
 × AC-2.3 ... 期望 409，实际 404
 Test Files  2 failed | 1 passed (3)
      Tests  5 failed | 5 passed (10)
```

<!-- ev AC-2.1 red 2026-12-31T08:42 -->
<!-- ev AC-2.2 red 2026-12-31T08:42 -->
<!-- ev AC-2.3 red 2026-12-31T08:42 -->
<!-- ev unit checkin-window.test.ts red 2026-12-31T08:42 -->

## 2. 绿（实现到通过）

实现内容：
- `src/domain/checkin-window.ts`：纯函数 `checkinDeadline()` / `checkinState()`，右闭区间 `slotStart <= now <= slotStart + 15min`；
- `src/app.ts`：`releaseExpired(nowMs)` 惰性结算（把 `reserved` 且 `slotStart < now - 15min` 的预约批量置为 `violated_released`、`activeKey=null`），在预约、可用性查询、我的列表、签到、统计五个入口前调用；新增 `POST /reservations/:id/checkin`；`GET /me/summary` 增加 `violationCount`。

```
$ pnpm test
 ✓ tests/unit/checkin-window.test.ts (4 tests)
 ✓ tests/checkin.test.ts (3 tests)
 ✓ tests/reservation.test.ts (3 tests)
 Test Files  3 passed (3)
      Tests  10 passed (10)

$ npx tsc --noEmit
（无输出，退出码 0）
```

<!-- ev AC-2.1 green 2026-12-31T08:44 -->
<!-- ev AC-2.2 green 2026-12-31T08:44 -->
<!-- ev AC-2.3 green 2026-12-31T08:44 -->
<!-- ev unit checkin-window.test.ts green 2026-12-31T08:44 -->

## 3. 变异（A3 四条逐条执行：改坏 → 看到红 → 还原 → 再绿）

| # | 改的那一行 | 预期变红 | 实际结果 | 结论 |
|---|---|---|---|---|
| M1 | `src/domain/checkin-window.ts`：`nowMs > checkinDeadline(...)` → `>=` | AC-2.1 + 单元「第 15 分钟整」 | `× AC-2.1`（`expected 409 to be 200`）；单元 `× 开始后第 15 分钟整`；AC-2.2/2.3 仍绿 | 右闭边界不是摆设 |
| M2 | `src/app.ts`：`releaseExpired` 写入 `status: 'violated_released'` → `'cancelled'` | AC-2.2 | `× AC-2.2`，`AssertionError: expected 'cancelled' to be 'violated_released'`；其余仍绿 | 释放状态断言有效 |
| M3 | `src/app.ts`：删掉签到路由里 `if (state === 'before_start')` 那一行 | AC-2.3 | `× AC-2.3`（`expected 200 to be 409`）；其余仍绿 | 「未到时间」被独立守住 |
| M4 | `src/domain/checkin-window.ts`：`checkinDeadline` 写死 10 分钟（`10 * 60 * 1000`） | 单元「第 15 分钟整」+ AC-2.1 | 单元 `× 第 15 分钟整`、`× AC-2.1`；AC-2.2/2.3 仍绿 | 窗口长度只从 `config.limits` 来 |

四次变异各自只打红对应那条，说明三条 AC 的断言互不顶替；每次改坏后都已还原，还原后复跑 `10 passed (10)`。

<!-- ev AC-2.1 mutation 2026-12-31T08:45 -->
<!-- ev AC-2.2 mutation 2026-12-31T08:45 -->
<!-- ev AC-2.3 mutation 2026-12-31T08:45 -->
<!-- ev unit checkin-window.test.ts mutation 2026-12-31T08:45 -->

## 4. 还原确认

- `src/domain/checkin-window.ts` 回到 `nowMs > checkinDeadline` 与 `slotStart + windowMinutes * 60 * 1000`；
- `src/app.ts` 回到 `status: 'violated_released'` 且保留 `before_start` 判断。
- 还原后：`Test Files 3 passed (3)／Tests 10 passed (10)`，退出码 0。
