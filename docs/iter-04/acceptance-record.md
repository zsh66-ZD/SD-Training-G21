# 验收记录 · 第 4 轮

## 第 4 轮（2026-12-31）

| 验收标准 | 判定条件（抄闸门 A1 一句话） | 负责人 | 证据（测试文件 / 命令输出 / 提交） | 判定 | 验收员 |
|---|---|---|---|---|---|
| AC-4.1 | 新增座位 201 且 `GET /seats` 列表可见；停用返回 200 `status=disabled`；学生约停用座位 409「该座位已停用」；新增座位可被约 201 | zsh66-ZD | `tests/admin-seat.test.ts:29`；`docs/iter-04/evidence.md` §1/§2；变异 M1 打红该条 | 通过 | 待另一组 |
| AC-4.2 | 学生调管理接口 403「无权限」且座位列表不变；管理员代预约/代签到 403「管理员不能代学生操作」且预约仍 `reserved`、`checkedInAt=null` | ywk-Y | `tests/permission.test.ts:29`；`docs/iter-04/evidence.md` §1/§2；变异 M2、M3 打红该条 | 通过 | 待另一组 |
| AC-5.1 | A 查看/取消/签到 B 的预约均 403「无权限」且 B 的预约 `reserved` 不变；B 本人查看 200 | zsh66-ZD | `tests/permission.test.ts:89`；`docs/iter-04/evidence.md` §1/§2；变异 M4 打红该条 | 通过 | 待另一组 |

> "验收员"一列待另一组互验时签名确认（见 `peer-review.md`，目前尚未互验）。

---

## 未通过 / 阻断项

| 验收标准 | 为什么未通过 | 属阻断吗 | 处置（修 / 记入 retro 下轮候选） |
|---|---|---|---|
| 无 | | | |

---

## 本轮覆盖自检

- [x] 闸门 A 区每条 AC 都出现在本表（AC-4.1、AC-4.2、AC-5.1 三条齐全）
- [x] 每条的证据指向真实文件 / 命令输出，不是"口头说通过"
- [x] `node tools/ac-coverage.mjs --iter 4` 全绿（提示 W2 两个 unit 文件无 `@ac`、W3 两个 unit 证据在 iter-02/03 的 evidence 里，均属正常提示）
- [ ] 负责人列两人都有（不集中在同一人）——AC-4.1/5.1 记 zsh66-ZD、AC-4.2 记 ywk-Y；本轮实际编码仍由 zsh66-ZD 驱动，ywk-Y 的复核待其在 `peer-review.md` 与 `agent-notes.md` 补签
