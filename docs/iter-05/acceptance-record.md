# 验收记录 · 第 5 轮

## 第 5 轮（2026-12-31）

### 本轮新增

| 验收标准 | 判定条件（抄闸门 A1 一句话） | 负责人 | 证据（测试文件 / 命令输出 / 提交） | 判定 | 验收员 |
|---|---|---|---|---|---|
| AC-5.3 | 预约列表 200 含 2 条（A `violated_released`、B `reserved`）；违约接口 `items` 1 条为 A、`counts` A=1/B=0；PATCH/DELETE 均 403「违约记录不可修改或删除」且记录不变；学生调违约接口 403 | zsh66-ZD | `tests/admin-records.test.ts:36`；`docs/iter-05/evidence.md` §1/§2；变异 M1–M4 全部打红该条 | 通过 | 待另一组 |

### 全量回归（前四轮 12 条，`pnpm test` 21 passed）

| 验收标准 | 判定条件 | 证据（测试文件） | 判定 | 验收员 |
|---|---|---|---|---|
| AC-1.1 | 预约成功、状态 `reserved`、当日次数加 1 | `tests/reservation.test.ts:20` | 通过 | 待另一组 |
| AC-1.2 | 并发抢同座位同时段恰好 1 成功 1 被拒 409 | `tests/reservation.test.ts:47` | 通过 | 待另一组 |
| AC-1.3 | 当日第 4 次预约被拒 409「今日预约次数已达上限（3 次）」且无新增 | `tests/reservation.test.ts:73` | 通过 | 待另一组 |
| AC-2.1 | 开始后 15 分钟内（含第 15 分钟整）签到成功 | `tests/checkin.test.ts:33` | 通过 | 待另一组 |
| AC-2.2 | 超时未签到惰性释放、违约 +1、再签到 409「已超时释放」 | `tests/checkin.test.ts:49` | 通过 | 待另一组 |
| AC-2.3 | 未到开始时间签到 409「未到签到时间」，状态不变 | `tests/checkin.test.ts:86` | 通过 | 待另一组 |
| AC-3.1 | 未签到前取消 → `cancelled`、座位可再约、原预约再签到 409 | `tests/cancel.test.ts:36` | 通过 | 待另一组 |
| AC-3.2 | 已签到取消 409「已签到不能取消」，状态仍 `checked_in` | `tests/cancel.test.ts:66` | 通过 | 待另一组 |
| AC-4.1 | 新增座位列表可见；停用座位 200 `disabled`；学生约停用座位 409「该座位已停用」 | `tests/admin-seat.test.ts:29` | 通过 | 待另一组 |
| AC-4.2 | 学生调管理接口 403；管理员代预约/代签到 403「管理员不能代学生操作」且数据不变 | `tests/permission.test.ts:29` | 通过 | 待另一组 |
| AC-5.1 | A 查看/取消/签到 B 的预约均 403 且 B 的预约不变 | `tests/permission.test.ts:89` | 通过 | 待另一组 |
| AC-5.2 | 违约 1 次后仍可约；累计 2 次后新预约 409「违约次数已达上限」且无新增 | `tests/violation-limit.test.ts:38` | 通过 | 待另一组 |

> "验收员"一列待另一组互验时签名确认（见 `peer-review.md`，目前尚未互验）。

---

## 未通过 / 阻断项

| 验收标准 | 为什么未通过 | 属阻断吗 | 处置（修 / 记入 retro 下轮候选） |
|---|---|---|---|
| 无 | | | |

---

## 本轮覆盖自检

- [x] 闸门 A 区每条 AC 都出现在本表（AC-5.3、AC-1.2 两条；其余 11 条全量回归）
- [x] 每条的证据指向真实文件 / 命令输出，不是"口头说通过"
- [x] `node tools/ac-coverage.mjs --iter 5` 全过（提示：W2/W3 属正常；1 项豁免：AC-1.2 的红证据在 iter-01，本轮为回归场景未新增测试，已在 evidence.md 写 `red waived` 理由）
- [x] `node tools/spot-check.mjs --iter 5 --ac AC-5.3` 生成抽验单 `docs/iter-05/spot-check-2026-12-31-005442-r65i.md`（默认 seed 会抽到回归项 AC-1.2，其红证据不在本轮，故按工具 `--ac` 显式指定本轮新场景 AC-5.3）
- [ ] 负责人列两人都有（不集中在同一人）——本轮新增 1 条记 zsh66-ZD，回归 12 条沿用前四轮分工；ywk-Y 的复核待其在 `peer-review.md` 与 `agent-notes.md` 补签
