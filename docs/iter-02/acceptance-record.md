# 验收记录 · 第 2 轮

## 第 2 轮（2026-12-31）

| 验收标准 | 判定条件（抄闸门 A1 一句话） | 负责人 | 证据（测试文件 / 命令输出 / 提交） | 判定 | 验收员 |
|---|---|---|---|---|---|
| AC-2.1 | 09:45（开始后第 15 分钟整）签到返回 200，`status=checked_in`、`checkedInAt=09:45`；列表中状态为 `checked_in` | zsh66-ZD | `tests/checkin.test.ts:33`；`docs/iter-02/evidence.md` §1/§2；变异 M1、M4 打红该条 | 通过 | 待另一组 |
| AC-2.2 | 09:45:01 后下一次查询即释放：`available=true`、状态 `violated_released`、`violationCount=1`；A 再签到 409「已超时释放」；B 能约到 | ywk-Y | `tests/checkin.test.ts:49`；`docs/iter-02/evidence.md` §1/§2；变异 M2 打红该条 | 通过 | 待另一组 |
| AC-2.3 | 09:29:59 签到返回 409「未到签到时间」，状态仍为 `reserved` | zsh66-ZD | `tests/checkin.test.ts:86`；`docs/iter-02/evidence.md` §1/§2；变异 M3 打红该条 | 通过 | 待另一组 |

> "验收员"一列待另一组互验时签名确认（见 `peer-review.md`，目前尚未互验）。

---

## 未通过 / 阻断项

| 验收标准 | 为什么未通过 | 属阻断吗 | 处置（修 / 记入 retro 下轮候选） |
|---|---|---|---|
| 无 | | | |

---

## 本轮覆盖自检

- [x] 闸门 A 区每条 AC 都出现在本表（AC-2.1、AC-2.2、AC-2.3 三条齐全）
- [x] 每条的证据指向真实文件 / 命令输出，不是"口头说通过"
- [x] `node tools/ac-coverage.mjs --iter 2` 全绿（唯一提示是 W2：新增 1 个 unit 测试文件没有 `@ac`，属正常提示，单元测试不替代验收）
- [ ] 负责人列两人都有（不集中在同一人）——AC-2.1/2.3 记 zsh66-ZD，AC-2.2 记 ywk-Y；本轮实际编码仍由 zsh66-ZD 驱动，ywk-Y 的复核待其在 `peer-review.md` 与 `agent-notes.md` 补签
