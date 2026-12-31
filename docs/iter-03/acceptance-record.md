# 验收记录 · 第 3 轮

## 第 3 轮（2026-12-31）

| 验收标准 | 判定条件（抄闸门 A1 一句话） | 负责人 | 证据（测试文件 / 命令输出 / 提交） | 判定 | 验收员 |
|---|---|---|---|---|---|
| AC-3.1 | 取消返回 200 且 `status=cancelled`；B 查到 `available=true` 且预约 201；A 再签到 409；列表中该条为 `cancelled` | zsh66-ZD | `tests/cancel.test.ts:36`；`docs/iter-03/evidence.md` §1/§2；变异 M1 打红该条 | 通过 | 待另一组 |
| AC-3.2 | 已签到取消返回 409「已签到不能取消」；列表中状态仍为 `checked_in` | zsh66-ZD | `tests/cancel.test.ts:66`；`docs/iter-03/evidence.md` §1/§2；变异 M2 打红该条 | 通过 | 待另一组 |
| AC-5.2 | 违约 1 次后仍可约（r2=201）；累计 2 次后新预约 409「违约次数已达上限」；列表仍只有 2 条 | ywk-Y | `tests/violation-limit.test.ts:38`；`docs/iter-03/evidence.md` §1/§2；变异 M3、M4 打红该条 | 通过 | 待另一组 |

> "验收员"一列待另一组互验时签名确认（见 `peer-review.md`，目前尚未互验）。

---

## 未通过 / 阻断项

| 验收标准 | 为什么未通过 | 属阻断吗 | 处置（修 / 记入 retro 下轮候选） |
|---|---|---|---|
| 无 | | | |

---

## 本轮覆盖自检

- [x] 闸门 A 区每条 AC 都出现在本表（AC-3.1、AC-3.2、AC-5.2 三条齐全）
- [x] 每条的证据指向真实文件 / 命令输出，不是"口头说通过"
- [x] `node tools/ac-coverage.mjs --iter 3` 全绿（提示 2 条：W2 有 2 个 unit 测试文件没有 `@ac` 属正常；W3 指 `checkin-window.test.ts` 的红/绿证据在 iter-02 的 evidence 里而非本轮，属正常）
- [ ] 负责人列两人都有（不集中在同一人）——三条记 zsh66-ZD / ywk-Y；本轮实际编码仍由 zsh66-ZD 驱动，ywk-Y 的复核待其在 `peer-review.md` 与 `agent-notes.md` 补签
