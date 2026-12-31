# agent-notes · 每人一份（按轮追加）

## 第 1 轮 · zsh66-ZD

1. **我让 agent 做了什么**：按 `docs/iter-01/gate.md` 的 A1，写 `Seat`/`Reservation` 两个实体类（含 `activeKey` 唯一索引）和 `POST /reservations`、`GET /seats/:id/availability`、`GET /me/reservations`、`GET /me/summary` 四个学生接口，先写验收测试看红，再实现到绿，最后做三次变异。

2. **它错在哪**：它第一次给的"红"是 `Cannot find module '../src/app'`——测试连模块都导入不了，根本没跑到业务断言；另外 AC-1.2 的冲突判断一开始只写在应用层预检查里，没有 `activeKey` 唯一索引在库层兜底，并发下可能两个请求都通过预检。

3. **我怎么发现的**：跑 `pnpm test` 看到 `Error: Cannot find module '../src/app'`，对照骨架指南"红要来自业务规则不成立"才发现这不是真红，于是先写实体建表、路由挂 501 桩重跑，得到 `expected 501 to be 201`；唯一索引那条是在做变异 M3 时发现的——去掉 `@Index` 与预检查后 `expected [ 201, 201 ] to deeply equal [ 201, 409 ]`，说明必须有一层库约束兜底（`src/entities/reservation.ts:13`）。

## 第 1 轮 · ywk-Y

（待本人补充：本轮由 zsh66-ZD 与 agent 执行，ywk-Y 未参与实操；按规则不代写，避免出现"没跑过却写了自述"的记录。）
