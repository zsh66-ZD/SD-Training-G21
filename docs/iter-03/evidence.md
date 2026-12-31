# 迭代 3 · 红绿与变异证据

> 时间取自本机（2026-12-31，UTC+8）；验收测试走 `:memory:` 真库 + 真实 HTTP 入口，时钟注入，可拨到 09:00 / 09:35 / 09:46 / 10:16。

## 1. 红（先写测试，实现前必须看到失败）

签字前只有占位桩 `src/domain/violation-limit.ts`（恒返回 `false`），`POST /reservations/:id/cancel` 路由还不存在，预约入口也没有违约上限判断。三条验收测试分别因断言不成立而红（行号与闸门 A1 一致）：

```
$ pnpm test
 × AC-3.1 ...   expected 404 to be 200   （取消路由尚未实现）
 × AC-3.2 ...   expected 404 to be 409
 × AC-5.2 ...   expected 201 to be 409   （违约 2 次后未拦）
 × 违约恰好 2 次：达到上限（边界含等于）  expected false to be true
 × 违约超过上限：仍视为已限制           expected false to be true
 Test Files  2 failed | 4 passed (6)
      Tests  5 failed | 12 passed (17)
```

<!-- ev AC-3.1 red 2026-12-31T08:41 -->
<!-- ev AC-3.2 red 2026-12-31T08:41 -->
<!-- ev AC-5.2 red 2026-12-31T08:41 -->
<!-- ev unit violation-limit.test.ts red 2026-12-31T08:41 -->

## 2. 绿（签字 08:47 后实现到通过）

实现内容：
- `src/domain/violation-limit.ts`：`isViolationLimitReached(violationCount, maxViolations)` = `violationCount >= maxViolations`（边界含等于：N=2 时第 2 次违约后就拦，第 1 次后仍可约）；
- `src/app.ts` 预约入口：在每日上限判断之后、重叠判断之前，统计本人 `status='violated_released'` 的条数，达 `config.limits.MAX_VIOLATIONS` 即返回 409「违约次数已达上限」，不写库；
- `src/app.ts` 新增 `POST /reservations/:id/cancel`：先 `releaseExpired()` 惰性结算，404 座位/预约不存在，403 非本人，`checked_in` → 409「已签到不能取消」，非 `reserved` → 409「该预约已失效」；`reserved` → 置 `status='cancelled'` 且 `activeKey=null`（让出唯一键），返回 200 与更新后的 DTO。

```
$ pnpm test
 ✓ tests/unit/violation-limit.test.ts (4 tests)
 ✓ tests/unit/checkin-window.test.ts (4 tests)
 ✓ tests/violation-limit.test.ts (1 test)
 ✓ tests/cancel.test.ts (2 tests)
 ✓ tests/reservation.test.ts (3 tests)
 ✓ tests/checkin.test.ts (3 tests)
 Test Files  6 passed (6)
      Tests  17 passed (17)

$ npx tsc --noEmit
（无输出，退出码 0）
```

<!-- ev AC-3.1 green 2026-12-31T08:49 -->
<!-- ev AC-3.2 green 2026-12-31T08:49 -->
<!-- ev AC-5.2 green 2026-12-31T08:49 -->
<!-- ev unit violation-limit.test.ts green 2026-12-31T08:49 -->

## 3. 变异（A3 四条逐条执行：改坏 → 看到红 → 还原 → 再绿）

| # | 改的那一行 | 预期变红 | 实际结果 | 结论 |
|---|---|---|---|---|
| M1 | `src/app.ts` 取消路由：删掉 `r.activeKey = null;` | AC-3.1 | `× AC-3.1`，`AssertionError: expected 409 to be 201`（B 约同一座位时段被唯一索引顶成 409）；其余 16 条仍绿 | 取消必须让出唯一键，否则座位永远释放不出来 |
| M2 | `src/app.ts` 取消路由：删掉 `if (r.status === 'checked_in') ... '已签到不能取消'` | AC-3.2 | `× AC-3.2`，`AssertionError: expected '该预约已失效' to be '已签到不能取消'`；其余 16 条仍绿 | 已签到分支被独立守住，不是靠兜底文案混过去 |
| M3 | `src/domain/violation-limit.ts`：`>=` 改成 `>` | AC-5.2 + 单元「违约恰好 2 次」 | `× 违约恰好 2 次`；`× AC-5.2`，`expected 201 to be 409`；其余 15 条仍绿 | 边界含等于（第 2 次即拦）有效 |
| M4 | `src/domain/violation-limit.ts`：恒 `return false` | AC-5.2 + 单元 2 条 | `× 违约恰好 2 次`、`× 违约超过上限`、`× AC-5.2`（`expected 201 to be 409`）；其余 14 条仍绿 | 上限拦截确实由该函数驱动 |

四次变异各自只打红对应那条，说明三条 AC 的断言互不顶替；每次改坏后都已还原，还原后复跑 `17 passed (17)`。

<!-- ev AC-3.1 mutation 2026-12-31T08:50 -->
<!-- ev AC-3.2 mutation 2026-12-31T08:50 -->
<!-- ev AC-5.2 mutation 2026-12-31T08:50 -->
<!-- ev unit violation-limit.test.ts mutation 2026-12-31T08:50 -->

## 4. 还原确认

- `src/app.ts` 取消路由保留 `r.activeKey = null;`（第 264 行）与 `已签到不能取消` 分支；
- `src/domain/violation-limit.ts` 回到 `return violationCount >= maxViolations;`；
- 还原后：`Test Files 6 passed (6)／Tests 17 passed (17)`，退出码 0。
