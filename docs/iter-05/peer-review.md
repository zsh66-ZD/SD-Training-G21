# 互验记录 · 第 5 轮

> 放 `docs/iter-05/peer-review.md`，由第 01 组（验收组）填。
> 本记录依据：`git clone https://github.com/zsh66-ZD/SD-Training-G21.git` 后在本机实跑，命令与输出见下。

---

## 第 5 轮（2026-12-31）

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
| AC-5.3 | ☑通过 □不通过 | `tests/admin-records.test.ts:36` 覆盖：预约列表 200 含 2 条、`items` 只放违约 1 条、`counts` 含 0 次、PATCH/DELETE 均 403「违约记录不可修改或删除」且记录不变、学生调违约接口 403；`pnpm verify` 该文件 1 条通过 |
| 回归 12 条（AC-1.1～AC-5.2） | ☑通过（带保留）□不通过 | `pnpm verify` 21 条全绿，回归确实跑过。**但**这 12 行在 `iter-05/acceptance-record.md` 里只有 4 列（AC、判定条件、证据、判定），与表头 6 列（含负责人、验收员）对不上，见对抗条目 |

## 2. 对抗条目（必填至少 1 条）

| 争议点 | 我为什么不通过 | 对方为什么坚持 | 最后怎么收场 |
|---|---|---|---|
| 回归 12 行缺列 + 第 5 轮抽验靠显式指定 AC 才生成 | ① 12 行只有 4 列，负责人与验收员两栏缺失，格式不合规；② `iter-05/gate.md` 的 A1 把回归项 AC-1.2 写成场景，导致 `ac-coverage` 要求本轮红证据、只能写 `red waived`，随后用 `spot-check --iter 5 --ac AC-5.3` 显式指定才生成抽验单——**我判这两项流程不通过**（AC-5.3 功能判定通过） | 他们交接说明 §4 第 2 条主动披露了这件事，认为"记录方式问题、已留痕在 evidence/retro/trace"，不算绕过 | 维持 AC-5.3 通过；两项要求写进结项说明，并在 `iter-05/acceptance-record.md` 补齐 12 行的负责人与验收员两栏。分歧留档 |

## 3. 一句话建议

第 5 轮的 A1 别把回归项 AC-1.2 写成"本轮场景"：写进去会让 `ac-coverage` 要求本轮也有它的红证据，最后靠 `spot-check --ac AC-5.3` 绕开，看着像在迁就工具。改成在 A1 里单列"回归清单（不产红证据）"更干净。
