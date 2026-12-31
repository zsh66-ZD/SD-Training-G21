# retro.md · 第 2 轮复盘

## 第 2 轮（2026-12-31）

- **卡在哪 / 怎么解**：签到窗口的「第 15 分钟整」既可能被 `>` 误判成超时（AC-2.1 红），也可能把毫秒写错导致 `09:45:01` 漏释放（AC-2.2 红）；两处都散在路由里以后每加一个入口就得抄一遍。解法：抽出无状态纯函数 `checkinState()`（`src/domain/checkin-window.ts:14`），窗口分钟数只读 `config.limits.CHECKIN_WINDOW_MINUTES`；超时释放做成 `releaseExpired()` 在每个学生入口前统一结算（`src/app.ts:102`），不做常驻定时任务。（证据：`src/app.ts:102`、`docs/iter-02/evidence.md` §3 的 M1/M4，trace 2026-12-31T00:44）

- **代价**：本轮砍掉「已签到到时段结束的释放」和「违约达 2 次限制预约」，只做签到 + 未签到超时释放。不砍的话，时段结束判定、取消、违约上限三条状态流转要同时改 `Reservation.status` 的 5 个值与对应测试，半天做不完，且违约上限依赖 `violationCount` 先跑通一轮。（证据：`docs/iter-02/gate.md` §A2）

- **下轮候选**：主动取消（AC-3.1）与已签到不能取消（AC-3.2）、违约上限拦截（AC-5.2），已按 `docs/整体迭代计划.md` 排在迭代 3；违约上限直接复用本轮新增的 `violationCount`（`src/app.ts:246`）。
