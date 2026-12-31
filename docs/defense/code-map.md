# 代码导览图 · 第 21 组

> 题目：面向高校图书馆自习区的座位预约与签到管理（TypeScript / Node 22 / Fastify / TypeORM / SQLite / Zod / Vitest）

## 1 一张图看分层

```
                     HTTP 请求（Fastify，测试用 app.inject()）
                                  │
   ┌──────────────────────────────┴──────────────────────────────┐
   │                        src/app.ts                           │
   │  鉴权 helper：requireStudent / requireAdmin / requireLogin │
   │  入口路由：预约 / 可用性 / 列表 / 详情 / 签到 / 取消          │
   │            /me/summary /seats /admin/*                       │
   │  惰性结算：releaseExpired(now)（每个学生入口前调用）           │
   └───────┬──────────────────────────────────┬──────────────────┘
           │ 调纯逻辑                          │ 调仓储
   ┌───────┴─────────────────────┐   ┌────────┴──────────────────────┐
   │ src/domain/                 │   │ src/entities/（Code First）     │
   │  checkin-window.ts          │   │  seat.ts      → seats 表        │
   │   checkinState()            │   │  reservation.ts → reservations  │
   │   checkinDeadline()         │   │   唯一索引 activeKey            │
   │  violation-limit.ts         │   └────────┬──────────────────────┘
   │   isViolationLimitReached() │            │ TypeORM DataSource
   └─────────────────────────────┘   ┌────────┴──────────────────────┐
   ┌─────────────────────────────┐   │ SQLite（better-sqlite3）        │
   │ src/config.ts               │   │  测试 :memory: / 可传文件路径    │
   │  limits：15 分钟 / 3 次 / 2 次 │   │  synchronize: true 自动建表     │
   └─────────────────────────────┘   └───────────────────────────────┘
```

## 2 目录与关键文件

| 路径 | 职责 | 关键点 |
|---|---|---|
| `src/app.ts` | 全部 HTTP 路由 + 鉴权 + 惰性释放 | 约 430 行，入口统一在 `createApp(database, { now, seats })`；**测试通过注入 `now` 拨时钟** |
| `src/config.ts` | 边界值集中配置 | `CHECKIN_WINDOW_MINUTES=15`、`DAILY_RESERVATION_LIMIT=3`、`MAX_VIOLATIONS=2`（暂定值，改边界只改这里，不动 AC 编号） |
| `src/domain/checkin-window.ts` | 签到窗口纯函数 | `checkinState(now, slotStart, window)` → `before_start` / `in_window` / `expired`；右闭区间（第 15 分钟整仍可签） |
| `src/domain/violation-limit.ts` | 违约上限纯函数 | `isViolationLimitReached(count, max)` = `count >= max`（边界含等于） |
| `src/entities/seat.ts` | 座位实体 | `id`（主键 text）、`status`（`active`/`disabled`） |
| `src/entities/reservation.ts` | 预约实体 | `activeKey` 唯一索引，`status` 取值 `reserved` / `checked_in` / `cancelled` / `violated_released` / `completed`（预留给时段结束） |
| `tests/*.test.ts` | 验收测试（13 条 AC ↔ 13 个 `it`，带 `@ac AC-n.m` 标记） | 走 `:memory:` 真库 + `inject()` 真请求 |
| `tests/unit/*.test.ts` | 纯逻辑单元测试 | 时间窗 4 条、违约上限 4 条 |
| `docs/iter-0N/` | 每轮闸门、红绿/变异证据、验收记录、复盘、抽验单 | 闸门 B 区由学生签字，签字绑定 A 区摘要 |
| `docs/trace/iter-N.jsonl` | 每轮轨迹（哈希链） | `node tools/trace-status.mjs` 可看摘要 |

## 3 DataSource 配置（`src/app.ts` 的 `createApp`）

```ts
const ds = new DataSource({
  type: 'better-sqlite3',
  database,            // 默认 ':memory:'，也可传 'data/app.db' 落盘
  entities: [Seat, Reservation],
  synchronize: true,   // Code First：实体装饰器 → 自动建表（无需手写 SQL / 迁移）
});
```

- 建库即建表：`seats`、`reservations` 两张表；`reservations` 上有 `activeKey` 唯一索引（TypeORM 自动命名为 `IDX_...`）。
- 入口 `createApp` 支持注入 `seats`（演示用初始座位）与 `now`（测试拨时钟，例如 `09:29:59` / `09:45` / `09:45:01`）。

## 4 自动生成的表结构

### 4.1 `seats`（迭代 1 建）

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | text | PK | 座位编号（如 `S1`），管理员新增时指定 |
| `status` | text | not null, default `'active'` | `active` 可约 / `disabled` 停用（迭代 4 起由管理员改） |

### 4.2 `reservations`（迭代 1 建，迭代 2/3 扩展语义）

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | integer | PK autoincrement | 预约编号 |
| `seatId` | text | not null | 座位编号 |
| `studentId` | text | not null | 学生账号（`x-user-id`） |
| `slotStart` | integer | not null | 时段开始（epoch ms） |
| `slotEnd` | integer | not null | 时段结束（epoch ms） |
| `status` | text | not null, default `'reserved'` | `reserved` → `checked_in` / `cancelled` / `violated_released`（`completed` 预留） |
| `activeKey` | text | **unique, nullable** | `${seatId}\|${slotStart}\|${slotEnd}`；仅有效预约（`reserved`/`checked_in`）非空，取消或超时释放置 `null` |
| `createdDay` | text | not null | 本地自然日 `YYYY-MM-DD`，用于每日预约次数上限（按自然日，不按 24 小时滚动） |
| `checkedInAt` | integer | nullable | 签到时刻（epoch ms） |
| `createdAt` | integer | not null | 创建时刻 |

> `activeKey` 唯一索引是并发抢座与“取消后能再约”的关键：两人同时插入同一 key，数据库只放行一条；取消/释放必须置 `null`，否则座位永远约不回来。

## 5 逐轮增量的实体类 / 字段 / 入口

| 轮次 | 新增实体类 / 字段 | 新增入口（`src/app.ts`） | 新增纯逻辑 | 对应 AC |
|---|---|---|---|---|
| 1 | `Seat`（id, status）、`Reservation` 全部字段 + `activeKey` 唯一索引 | `POST /reservations`、`GET /seats/:id/availability`、`GET /me/reservations`、`GET /me/summary` | — | AC-1.1/1.2/1.3 |
| 2 | 无新字段；`status` 新增取值 `violated_released`，`activeKey` 可置空 | `POST /reservations/:id/checkin`；`/me/summary` 增加 `violationCount`；5 个学生入口前加 `releaseExpired()` | `checkin-window.ts`：`checkinState()` | AC-2.1/2.2/2.3 |
| 3 | 无新字段；`status` 新增取值 `cancelled` | `POST /reservations/:id/cancel`；预约入口加违约上限拦截 | `violation-limit.ts`：`isViolationLimitReached()` | AC-3.1/3.2/5.2 |
| 4 | 无新字段；`Seat.status` 开始有 `disabled` 写入 | `GET /seats`、`POST /admin/seats`、`POST /admin/seats/:id/disable`、`GET /reservations/:id`；新增 `requireAdmin`/`requireLogin` | — | AC-4.1/4.2/5.1 |
| 5 | 无新实体/字段；违约记录来自 `status='violated_released'` | `GET /admin/reservations`、`GET /admin/violations`、`PATCH/DELETE /admin/violations/:id`（固定 403） | — | AC-5.3 + 全量回归 |

**为什么只有 2 个实体**：课程规模约束核心实体 ≤ 2；所有状态（签到、取消、违约、违约次数）都落在 `Reservation.status` 与查询聚合上，没有为“违约”另建实体。

## 6 指定人指认速查（被点到时看这里）

| 被问到 | 看哪 |
|---|---|
| 并发抢座怎么保证只成功一个 | `src/entities/reservation.ts` 的 `@Index(['activeKey'], { unique: true })`；`src/app.ts` 的 `hasActiveOverlap` + `isUniqueViolation` 捕获 |
| 第 15 分钟整到底能不能签 | `src/domain/checkin-window.ts` 的 `checkinState`（`nowMs > deadline` 才 expired） |
| 超时释放在哪里触发 | `src/app.ts` 的 `releaseExpired`：在预约、可用性、我的列表、签到、统计、管理员查询前调用 |
| 违约几次会被限制 | `src/config.ts` 的 `MAX_VIOLATIONS: 2` + `src/domain/violation-limit.ts` 的 `>=` |
| 学生为什么不能调管理接口 | `src/app.ts` 的 `requireAdmin`：`role !== 'admin'` → 403「无权限」 |
| 管理员为什么不能代操作 | `src/app.ts` 的 `requireStudent`：`role !== 'student'` → 403「管理员不能代学生操作」 |
| 管理员为什么改不了违约记录 | `src/app.ts` 的 `PATCH/DELETE /admin/violations/:id` 固定 403「违约记录不可修改或删除」 |

## 7 哪里最容易坏（交接一句话）

1. **`activeKey` 让出**：取消、超时释放、违约三处都要 `activeKey: null`，少一处座位就再也约不到（迭代 3 变异 M1 实测 `expected 409 to be 201`）。
2. **`>` 与 `>=` 的边界**：签到窗口 `nowMs > deadline`（右闭）；违约上限 `count >= max`（含等于）。
3. **惰性释放的入口覆盖**：任何新的学生查询入口如果忘了先 `releaseExpired(now)`，就会看到“已过期但还占着”的座位。
