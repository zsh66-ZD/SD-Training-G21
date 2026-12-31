# 互验记录 · 第 1 轮

> 放 `docs/iter-01/peer-review.md`，由第 01 组（验收组）填。
> 本记录依据：`git clone https://github.com/zsh66-ZD/SD-Training-G21.git` 后在本机实跑，命令与输出见下。

---

## 第 1 轮（2026-12-31）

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
| AC-1.1 | ☑通过 □不通过 | `tests/reservation.test.ts:20` 断言 201、`status=reserved`、`available=false`、当日次数 1，四段齐全；我跑 `pnpm vitest run tests/reservation.test.ts` 3 条全绿 |
| AC-1.2 | ☑通过 □不通过 | `tests/reservation.test.ts:47` 断言 `[201, 409]`、`message` 原文、两人列表合计 1 条。他们 `evidence.md` §3 的 M3（去掉唯一索引并短路预检查）能得到 `[201,201]`，说明这条断言真能抓住"两边都成功"；我复核了 `src/entities/reservation.ts` 的 `@Index(['activeKey'], {unique:true})` 仍在 |
| AC-1.3 | ☑通过 □不通过 | `tests/reservation.test.ts:73` 先造 3 条再打第 4 条，断言 409 + 提示原文 + 列表仍 3 条；`src/config.ts` 的 `DAILY_RESERVATION_LIMIT: 3` 与提示文案同源 |

## 2. 对抗条目（必填至少 1 条）

| 争议点 | 我为什么不通过 | 对方为什么坚持 | 最后怎么收场 |
|---|---|---|---|
| 干净克隆后 `pnpm install` 走不通（可复现性） | 我按交接说明 §1 原样执行，第一步就报 `ERR_PNPM_IGNORED_BUILDS`（esbuild 构建脚本未批准），必须自己补 `pnpm-workspace.yaml` 才能继续。说明里写的是"第一次装依赖慢一点属正常"，没提这一步。**我判这一项不通过**（流程/文档项，不影响功能判定） | 交接说明与 `agent-notes.md` 的记录显示他们本机装得通（他们本机大概跑过 `pnpm approve-builds`，但这一步没进仓库，新环境复现不了） | 我方自行加临时 `pnpm-workspace.yaml` 后继续判；功能三条判通过，可复现性这项维持不通过，要求写进 README |

## 3. 一句话建议

把"可复现"当成判据的一部分写进 README：补一个 `pnpm-workspace.yaml`（`allowBuilds`），别让下一组 clone 下来第一步就卡在 `ERR_PNPM_IGNORED_BUILDS`。
