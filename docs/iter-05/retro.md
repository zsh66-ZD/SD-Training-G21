# retro.md · 第 5 轮复盘

## 第 5 轮（2026-12-31）

- **卡在哪 / 怎么解**：违约记录「只读」不是加个注释，而是要有明确被拒入口——`PATCH`/`DELETE /admin/violations/:id` 必须存在并固定返回 403「违约记录不可修改或删除」（`src/app.ts:384-393`），否则测试只能断言「没这个功能」，变成 404 钝证据。另一个坑是 `GET /admin/violations` 的 `counts` 若只统计「有违约的人」，B 的 0 次就查不到；改为从所有有预约记录的学生聚合（`src/app.ts:375-379`），`items` 只放 `violated_released`（第 374 行）。还有一处流程细节：第 5 轮闸门按 A1 要求配了 2 条场景（AC-5.3 + 回归 AC-1.2），而 `ac-coverage` 要求本轮的每条场景都有红绿证据——AC-1.2 的红证据在迭代 1，只能写 `red waived` 说明，且默认 seed 的 `spot-check` 会抽到 AC-1.2 报「红证据不全」，最后用 `--ac AC-5.3` 显式生成本轮抽验单。（证据：`docs/iter-05/evidence.md` §3 的 M1–M4、`docs/iter-05/acceptance-record.md` 覆盖自检）

- **代价**：全量回归只跑 `:memory:` 真库 + HTTP `inject()`，没有真实浏览器/前端页面，也没有进程重启后的持久化验证（PRD §7 的「重启后数据仍在」仍为待验证项，仅靠 SQLite 文件型的 `createApp('data/app.db')` 可手动验证）；管理员记录无分页筛选。

- **下轮候选（结项阶段）**：写 `docs/defense/demo-script.md`（按 5 轮演示：提交预约→抢座→签到→超时释放→取消→违约上限→管理员座位与记录→越权拒绝）与 `docs/defense/code-map.md`（逐轮实体类、自动生成的表结构、DataSource 配置）；用简化版模板写实训报告（AC 编号与 `docs/iter-*/gate.md` 逐条对齐）；跑 `defense-prep` 自查；若有时间再补前端最小页面与重启持久化手测。
