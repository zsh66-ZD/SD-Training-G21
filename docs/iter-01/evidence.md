# 迭代 1 · 红绿与变异证据

> 证据由真实命令产出，时间取自本机时钟（2026-12-31，UTC+8）。所有测试跑在 `:memory:` 真库 + 真实 HTTP 入口（`app.inject`）上。

## 1. 红（先写验收测试，实现前必须看到失败）

红来自**业务规则不成立**，不是"表不存在"：签字后先写最小实体类（`src/entities/seat.ts`、`src/entities/reservation.ts`）并用 `synchronize()` 自动建表，路由先挂 501 桩，三条验收测试分别因为断言不成立而红。

```
$ pnpm test
 × AC-1.1 预约成功后座位该时段已占、当日次数加 1
   AssertionError: expected 501 to be 201
 × AC-1.2 两人同时抢同一座位同一时段只有一个成功
   AssertionError: expected [ 501, 501 ] to deeply equal [ 201, 409 ]
 × AC-1.3 当日第 4 次预约被拒且无新增
   AssertionError: expected 501 to be 201
 Test Files  1 failed (1)
      Tests  3 failed (3)
```

<!-- ev AC-1.1 red 2026-12-31T08:39 -->
<!-- ev AC-1.2 red 2026-12-31T08:39 -->
<!-- ev AC-1.3 red 2026-12-31T08:39 -->

## 2. 绿（实现到通过）

实现内容：`src/app.ts` 的 `POST /reservations`、`GET /seats/:id/availability`、`GET /me/reservations`、`GET /me/summary`；边界值集中在 `src/config.ts` 的 `config.limits`；冲突由"重叠查询 + `activeKey` 唯一索引"双保险。

```
$ pnpm test
 ✓ tests/reservation.test.ts (3 tests) 257ms
 Test Files  1 passed (1)
      Tests  3 passed (3)

$ npx tsc --noEmit
（无输出，退出码 0）
```

<!-- ev AC-1.1 green 2026-12-31T08:40 -->
<!-- ev AC-1.2 green 2026-12-31T08:40 -->
<!-- ev AC-1.3 green 2026-12-31T08:40 -->

## 3. 变异（A3 三条逐条执行，改坏 → 看到红 → 还原 → 再绿）

| # | 改的那一行 | 预期变红 | 实际结果 | 结论 |
|---|---|---|---|---|
| M1 | `src/config.ts`：`DAILY_RESERVATION_LIMIT: 3` → `4` | AC-1.3 | `× AC-1.3`，`expected 201 to be 409`；AC-1.1/1.2 仍绿 | 边界不是摆设 |
| M2 | `src/app.ts`：预约成功写入 `status: 'reserved'` → `'booked'` | AC-1.1 | `× AC-1.1`，`expected 'booked' to be 'reserved'`；AC-1.2/1.3 仍绿 | 状态断言有效 |
| M3 | `src/entities/reservation.ts` 去掉 `@Index(['activeKey'], { unique: true })`，且 `src/app.ts` 的冲突预检查短路为 `false && ...` | AC-1.2 | `× AC-1.2`，`expected [ 201, 201 ] to deeply equal [ 201, 409 ]`；AC-1.1/1.3 仍绿 | 并发抢座判据靠真实约束，不靠运气 |

三次变异均只打红对应那一条，说明三条断言各管各的、没有互相顶替。

<!-- ev AC-1.3 mutation 2026-12-31T08:41 -->
<!-- ev AC-1.1 mutation 2026-12-31T08:41 -->
<!-- ev AC-1.2 mutation 2026-12-31T08:41 -->

## 4. 覆盖率与还原确认

- 变异改动的两处已还原：`src/config.ts` 回到 `3`，`src/app.ts` 回到 `status: 'reserved'` 且冲突检查恢复，`@Index` 唯一约束恢复。
- 还原后复跑：`Test Files 1 passed (1)／Tests 3 passed (3)`，退出码 0。
