# 迭代 5 · 红绿与变异证据

> 时间取自本机（2026-12-31，UTC+8）；验收测试走 `:memory:` 真库 + 真实 HTTP 入口，时钟注入，管理员与学生用 `x-role` 区分。本轮同时做全量回归：前四轮 12 条 AC 的 20 条测试全部复跑。

## 1. 红（先写测试，实现前必须看到失败）

签字前 `GET /admin/reservations`、`GET /admin/violations`、`PATCH/DELETE /admin/violations/:id` 四个入口都不存在，AC-5.3 因 404 而红：

```
$ pnpm test
 × AC-5.3 ...   expected 404 to be 200   （GET /admin/reservations 未实现）
 Test Files  1 failed | 8 passed (9)
      Tests  1 failed | 20 passed (21)
```

<!-- ev AC-5.3 red 2026-12-31T08:52 -->

## 2. 绿（签字 08:53 后实现到通过）

实现内容（都在 `src/app.ts`）：
- `GET /admin/reservations`（第 358 行）：`requireAdmin` → `releaseExpired` → 查全部预约按 id 返回；
- `GET /admin/violations`（第 367 行）：`requireAdmin` → 过滤 `status='violated_released'` 作 `items`（第 374 行），`counts` 覆盖所有有预约记录的学生（含 0 次，第 375/378 行）；
- `PATCH /admin/violations/:id`（第 384 行）与 `DELETE /admin/violations/:id`（第 390 行）：`requireAdmin` 后一律 403「违约记录不可修改或删除」（第 387/393 行），不写库。

```text
$ pnpm test
 ✓ tests/admin-records.test.ts (1 test)
 ✓ tests/admin-seat.test.ts (1 test)
 ✓ tests/permission.test.ts (2 tests)
 ✓ tests/cancel.test.ts (2 tests)
 ✓ tests/checkin.test.ts (3 tests)
 ✓ tests/reservation.test.ts (3 tests)
 ✓ tests/violation-limit.test.ts (1 test)
 ✓ tests/unit/checkin-window.test.ts (4 tests)
 ✓ tests/unit/violation-limit.test.ts (4 tests)
 Test Files  9 passed (9)
      Tests  21 passed (21)

$ npx tsc --noEmit
（无输出，退出码 0）
```

**全量回归**：`pnpm test` 21 条全绿，覆盖 PRD 全部 13 条 AC——AC-1.1/1.2/1.3（reservation.test.ts）、AC-2.1/2.2/2.3（checkin.test.ts）、AC-3.1/3.2（cancel.test.ts）、AC-4.1（admin-seat.test.ts）、AC-4.2/5.1（permission.test.ts）、AC-5.2（violation-limit.test.ts）、AC-5.3（admin-records.test.ts）。

<!-- ev AC-5.3 green 2026-12-31T08:54 -->
<!-- ev AC-1.2 green 2026-12-31T08:54 -->
<!-- ev AC-1.2 red waived 本轮为回归场景，AC-1.2 的红证据已在迭代 1 留档（docs/iter-01/evidence.md），本轮未新增该条测试 -->

## 3. 变异（A3 四条逐条执行：改坏 → 看到红 → 还原 → 再绿）

| # | 改的那一行 | 预期变红 | 实际结果 | 结论 |
|---|---|---|---|---|
| M1 | `src/app.ts:384` `PATCH /admin/violations/:id` 改成真的把状态写回 `reserved` 并返回 200 | AC-5.3 | `× AC-5.3`，`AssertionError: expected 200 to be 403`；其余 20 条仍绿 | 修改违约记录确实被拒、不是靠没写逻辑混过 |
| M2 | `src/app.ts:390` `DELETE /admin/violations/:id` 改成真删并返回 200 | AC-5.3 | `× AC-5.3`，`AssertionError: expected 200 to be 403`；其余 20 条仍绿 | 删除违约记录确实被拒 |
| M3 | `src/app.ts:378` `violationCount` 聚合改成恒 0 | AC-5.3 | `× AC-5.3`，`AssertionError: expected +0 to be 1`；其余 20 条仍绿 | 违约次数真实按记录统计，不是写死 |
| M4 | `src/app.ts:368` `GET /admin/violations` 的 `requireAdmin` → `requireLogin`（学生也能看） | AC-5.3 | `× AC-5.3`，`AssertionError: expected 200 to be 403`（学生 A 得了 200）；其余 20 条仍绿 | 新接口没有开权限口子 |

四次变异各自只打红 AC-5.3，其余 20 条全部保持绿（说明本轮新增断言没误伤旧场景）；每次还原后复跑 `21 passed (21)`。

<!-- ev AC-5.3 mutation 2026-12-31T08:55 -->

## 4. 还原确认

- `src/app.ts` 的 `PATCH`/`DELETE /admin/violations/:id` 回到固定 403 文案、`counts` 回到按 `violations` 过滤计数、`/admin/violations` 回到 `requireAdmin`；
- 还原后：`Test Files 9 passed (9)／Tests 21 passed (21)`，退出码 0；`npx tsc --noEmit` 退出码 0。
