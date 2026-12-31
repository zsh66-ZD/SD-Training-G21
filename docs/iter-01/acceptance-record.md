# 验收记录 · 第 1 轮

## 第 1 轮（2026-12-31）

| 验收标准 | 判定条件（抄闸门 A1 一句话） | 负责人 | 证据（测试文件 / 命令输出 / 提交） | 判定 | 验收员 |
|---|---|---|---|---|---|
| AC-1.1 | 学生 A 提交 S1 09:30–11:30 预约返回 201 且 `status=reserved`；该座位该时段 `available=false`；`/me/summary` 的 `todayReservationCount=1` | zsh66-ZD | `tests/reservation.test.ts:20`；`docs/iter-01/evidence.md` §1/§2；`pnpm test` 3 passed | 通过 | 何硕森（第 01 组） |
| AC-1.2 | A、B 同时提交同一座位同一时段：恰好一个 201、一个 409 且 `message` 为「该座位该时段已被预约」；两人预约列表合计 1 条 | ywk-Y | `tests/reservation.test.ts:47`；`docs/iter-01/evidence.md` §1/§2；变异 M3 打红该条 | 通过 | 何硕森（第 01 组） |
| AC-1.3 | 当日已有 3 条预约后第 4 次提交返回 409 且 `message` 为「今日预约次数已达上限（3 次）」；列表仍为 3 条 | zsh66-ZD | `tests/reservation.test.ts:73`；`docs/iter-01/evidence.md` §1/§2；变异 M1 打红该条 | 通过 | 何硕森（第 01 组） |

> 2026-12-31 第 01 组（验收员何硕森）完成互验，逐条依据见同目录 `peer-review.md`；"判定""验收员"两列由 zsh66-ZD 按互验记录回填（未代签结论，只转录），未通过项见下表与 `docs/互验整改记录.md`。

---

## 未通过 / 阻断项

| 验收标准 | 为什么未通过 | 属阻断吗 | 处置（修 / 记入 retro 下轮候选） |
|---|---|---|---|
| 可复现性（流程/文档项） | 干净克隆后 `pnpm install` 首次报 `ERR_PNPM_IGNORED_BUILDS`（esbuild 构建脚本未获批准），须自行补 `pnpm-workspace.yaml` | 否 | 已整改：仓库补 `pnpm-workspace.yaml`（`allowBuilds: better-sqlite3 / esbuild`）并在 README 说明；干净克隆重装 + `pnpm verify` 复核 9 文件 21 条全绿（见 `docs/互验整改记录.md` #1） |

---

## 本轮覆盖自检

- [x] 闸门 A 区每条 AC 都出现在本表（AC-1.1、AC-1.2、AC-1.3 三条齐全）
- [x] 每条的证据指向真实文件 / 命令输出，不是"口头说通过"
- [x] `node tools/ac-coverage.mjs --iter 1` 全绿（3 条 AC 均有测试、红绿证据齐、有变异记录）
- [ ] 负责人列两人都有（不集中在同一人）——AC-1.1/1.3 记 zsh66-ZD，AC-1.2 记 ywk-Y；本轮实际编码由 zsh66-ZD 驱动，ywk-Y 的复核待其在 `peer-review.md` 与 `agent-notes.md` 补签
