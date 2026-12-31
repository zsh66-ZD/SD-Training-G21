# 迭代 4 · 红绿与变异证据

> 时间取自本机（2026-12-31，UTC+8）；验收测试走 `:memory:` 真库 + 真实 HTTP 入口，时钟注入，`x-role` 区分学生/管理员。

## 1. 红（先写测试，实现前必须看到失败）

签字前 `GET /seats`、`POST /admin/seats`、`POST /admin/seats/:id/disable`、`GET /reservations/:id` 四个入口都还不存在，三条验收测试因 404 而红：

```
$ pnpm test
 × AC-4.1 ...   expected 404 to be 201   （POST /admin/seats 未实现）
 × AC-4.2 ...   expected 404 to be 403   （管理接口/单条预约查看未实现）
 × AC-5.1 ...   expected 404 to be 403   （GET /reservations/:id 未实现）
 Test Files  2 failed | 6 passed (8)
      Tests  3 failed | 17 passed (20)
```

<!-- ev AC-4.1 red 2026-12-31T08:49 -->
<!-- ev AC-4.2 red 2026-12-31T08:49 -->
<!-- ev AC-5.1 red 2026-12-31T08:49 -->

## 2. 绿（签字 08:50 后实现到通过）

实现内容（都在 `src/app.ts`）：
- `requireAdmin()`（第 69 行）：只放行 `x-role: admin`，学生调管理接口 403「无权限」；`requireLogin()`（第 84 行）用于座位列表这类公共只读数据；
- `GET /seats`（第 318 行）：返回 `[{id, status}]`，新增座位后列表可见；
- `POST /admin/seats`（第 327 行）：Zod 校验 `{id}`，重复 id 返回 409「座位已存在」（防止覆盖已停用座位，第 337 行），成功 201；
- `POST /admin/seats/:id/disable`（第 344 行）：不存在 404，置 `status='disabled'`（第 352 行）返回 200；
- `GET /reservations/:id`（第 302 行）：本人校验，非本人 403「无权限」，本人 200。

```text
$ pnpm test
 ✓ tests/permission.test.ts (2 tests)
 ✓ tests/admin-seat.test.ts (1 test)
 ✓ tests/cancel.test.ts (2 tests)
 ✓ tests/checkin.test.ts (3 tests)
 ✓ tests/reservation.test.ts (3 tests)
 ✓ tests/violation-limit.test.ts (1 test)
 ✓ tests/unit/checkin-window.test.ts (4 tests)
 ✓ tests/unit/violation-limit.test.ts (4 tests)
 Test Files  8 passed (8)
      Tests  20 passed (20)

$ npx tsc --noEmit
（无输出，退出码 0）
```

<!-- ev AC-4.1 green 2026-12-31T08:50 -->
<!-- ev AC-4.2 green 2026-12-31T08:50 -->
<!-- ev AC-5.1 green 2026-12-31T08:50 -->

## 3. 变异（A3 四条逐条执行：改坏 → 看到红 → 还原 → 再绿）

| # | 改的那一行 | 预期变红 | 实际结果 | 结论 |
|---|---|---|---|---|
| M1 | `src/app.ts:352` 停用路由 `seat.status = 'disabled'` → `'active'` | AC-4.1 | `× AC-4.1`，`AssertionError: expected 'active' to be 'disabled'`；其余 19 条仍绿 | 停用真的落库，且停用后学生约 S2 的 409 由它驱动 |
| M2 | `src/app.ts:76` `requireAdmin` 的 `if (role !== 'admin')` → `if (false && ...)` | AC-4.2 | `× AC-4.2`，`AssertionError: expected 201 to be 403`（学生 A 调新增座位竟得 201）；其余 19 条仍绿 | 学生越权被管理入口独立拦住 |
| M3 | `src/app.ts:60` `requireStudent` 的 `if (role !== 'student')` → `if (false && ...)` | AC-4.2 | `× AC-4.2`，`AssertionError: expected 201 to be 403`（管理员代预约竟得 201）；其余 19 条仍绿 | 管理员代操作被学生入口独立拦住 |
| M4 | `src/app.ts:313` 删除 `GET /reservations/:id` 的本人校验 `r.studentId !== auth.userId` | AC-5.1 | `× AC-5.1`，`AssertionError: expected 200 to be 403`（A 看到了 B 的预约）；其余 19 条仍绿 | 查看他人预约的 403 独立成立 |

四次变异各自只打红对应那条，说明三条 AC 的断言互不顶替；每次改坏后都已还原，还原后复跑 `20 passed (20)`。

<!-- ev AC-4.1 mutation 2026-12-31T08:51 -->
<!-- ev AC-4.2 mutation 2026-12-31T08:51 -->
<!-- ev AC-5.1 mutation 2026-12-31T08:51 -->

## 4. 还原确认

- `src/app.ts` 回到 `seat.status = 'disabled'`（第 352 行）、`requireAdmin`/`requireStudent` 角色判断原样、`GET /reservations/:id` 保留本人校验（第 313 行）；
- 还原后：`Test Files 8 passed (8)／Tests 20 passed (20)`，退出码 0。
