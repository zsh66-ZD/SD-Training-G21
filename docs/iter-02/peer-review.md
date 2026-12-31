# 互验记录 · 第 2 轮

> 放 `docs/iter-02/peer-review.md`，由第 01 组（验收组）填。
> 本记录依据：`git clone https://github.com/zsh66-ZD/SD-Training-G21.git` 后在本机实跑，命令与输出见下。

---

## 第 2 轮（2026-12-31）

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
| AC-2.1 | ☑通过 □不通过 | **我做了变异独立验证**：把 `src/domain/checkin-window.ts` 的 `nowMs > checkinDeadline(...)` 改成 `>=`（右闭改右开），跑 `pnpm vitest run tests/checkin.test.ts -t "AC-2.1"` → `AssertionError: expected 409 to be 200`，只这一条红、另两条 skipped。说明"第 15 分钟整仍可签到"这个边界是被断言守着的 |
| AC-2.2 | ☑通过 □不通过 | `tests/checkin.test.ts:49` 五个观察点齐全：`available=true`、状态 `violated_released`、`violationCount=1`、再签到 409「已超时释放」、B 能约到 201。惰性释放的语义与 PRD"下一次操作即释放"一致 |
| AC-2.3 | ☑通过 □不通过 | `tests/checkin.test.ts:86` 用 09:29:59（开始前 1 秒）做边界，断言 409 + 提示原文 + 状态仍 `reserved`；不是随便挑个时间点 |

## 2. 对抗条目（必填至少 1 条）

| 争议点 | 我为什么不通过 | 对方为什么坚持 | 最后怎么收场 |
|---|---|---|---|
| AC-2.2 的释放靠"读操作"触发 | `GET /seats/:id/availability` 与 `GET /me/summary` 会落库改状态，我判"读接口有副作用"是设计缺陷：判据只写了"下一次操作即释放"，没写清允许 GET 落库。**我判这一项记录不通过**（判据表述项，AC-2.2 功能判定仍通过） | 他们 `iter-02/gate.md` 的 A2 已写明"不做常驻定时任务、按下一次操作判定"，认为这是为半天工期限定的合理取舍，且测试覆盖到了 | 维持功能通过；要求把"读操作可触发释放"补进 PRD 或接口注释。分歧留档，不返工 |

## 3. 一句话建议

GET 接口写库（查询触发释放）这件事，建议在 PRD 写一句"允许惰性释放由读操作触发"，否则后面换人看到 `GET /availability` 会改库会以为写错了。
