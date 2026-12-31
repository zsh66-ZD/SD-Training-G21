# 互验记录 · 第 3 轮

> 放 `docs/iter-03/peer-review.md`，由第 01 组（验收组）填。
> 本记录依据：`git clone https://github.com/zsh66-ZD/SD-Training-G21.git` 后在本机实跑，命令与输出见下。

---

## 第 3 轮（2026-12-31）

**验收组**：第 01 组　　**被验组**：第 21 组　　**验收员**：何硕森（第 01 组）
**签名**：何硕森　2026-12-31（本人指示代录，签字责任由本人承担）

---

## 0. 我实跑了什么（全组通用）

| 命令 | 结果 |
|---|---|
| `git clone https://github.com/zsh66-ZD/SD-Training-G21.git` | 成功（main，depth 1） |
| `pnpm install` | **第一次失败**：`ERR_PNPM_IGNORED_BUILDS … Ignored build scripts: esbuild@0.28.2`。临时加 `pnpm-workspace.yaml`（`allowBuilds` 里放 `better-sqlite3`、`esbuild`）后成功 |
| `pnpm verify` | 退出码 0；`Test Files 9 passed (9)`、`Tests 21 passed (21)` |
| `node tools/*` | 未逐个跑（本轮判据以测试与代码为准，覆盖工具的结果引用他们自己的 `evidence.md`，我抽查了时间戳） |

## 1. 逐条判定（对着被验组的 `acceptance-record.md`）

| 验收标准 | 我判 | 我依据什么（跑了什么命令 / 看了哪行） |
|---|---|---|
| AC-3.1 | ☑通过 □不通过 | `tests/cancel.test.ts:36` 断言 200 + `status=cancelled` + 座位 `available=true` + B 预约 201 + 原预约再签到被拒，链路完整 |
| AC-3.2 | ☑通过 □不通过 | `tests/cancel.test.ts:66` 断言 409 + 提示原文「已签到不能取消」+ 状态仍 `checked_in`，不是只判状态码 |
| AC-5.2 | ☑通过 □不通过 | **我做了变异独立验证**：把 `src/domain/violation-limit.ts` 的 `violationCount >= maxViolations` 改成 `>`（上限含等于改成不含），跑 `pnpm vitest run tests/violation-limit.test.ts -t "AC-5.2"` → `AssertionError: expected 201 to be 409`，说明"累计 2 次即锁"的边界有断言守着 |

## 2. 对抗条目（必填至少 1 条）

| 争议点 | 我为什么不通过 | 对方为什么坚持 | 最后怎么收场 |
|---|---|---|---|
| 违约次数=状态条数这个口径没写进判据 | `src/app.ts` 里 `countBy({ studentId, status: 'violated_released' })` 直接当违约次数，判据只写"累计 2 次"。我判"口径未定义"不通过（判据完整性，功能判定不推翻） | 他们验收记录与我实测都一致通过，认为实现即口径、无需另写 | 维持功能通过；建议把口径写进 PRD 的字段说明。分歧留档 |

## 3. 一句话建议

AC-5.2 的"违约次数"目前是用 `status = violated_released` 的条数算的，一旦以后加了" revoked"状态就会算漏；建议改成独立计数列或写明这个口径。
