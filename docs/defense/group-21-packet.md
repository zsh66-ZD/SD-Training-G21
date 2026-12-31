# 答辩前置单 · 第 21 组

- 生成：2026/12/31 08:55:53
- 材料：验收标准 25 条 · 有测试 25 条 · 验收记录 5 条 · 自述 1 份 · 盘问记录 有
- **一句话**：2 处需人工确认，其中高风险 0 处

## 必看（按风险排，最多 3 条）

1. **agent-notes 只有 1 份（agent-notes）**
   - 为什么：自述记录是防"1 人干 1 人签"的第三道约束，缺一份就少一个人证
   - 现场动作（30–60 秒）：另一位同学这 5 轮让 agent 做了什么、它错在哪？
2. **ywk-Y、`tests/reservation.test.ts:20`、`tests/reservation.test.ts:47`、`tests/reservation.test.ts:73`、`tests/checkin.test.ts:33`、`tests/checkin.test.ts:49`、`tests/checkin.test.ts:86`、`tests/cancel.test.ts:36`、`tests/cancel.test.ts:66`、`tests/admin-seat.test.ts:29`、`tests/permission.test.ts:29`、`tests/permission.test.ts:89`、`tests/violation-limit.test.ts:38` 在 git 里没有匹配到提交**
   - 为什么：可能只是 git 用户名与代号不一致（比如用拼音），需要人工确认；若确实没有提交，则与"负责人"矛盾
   - 现场动作（30–60 秒）：你们 git 里这两个名字分别是谁？

## 建议抽验哪条标准

**标准 1**（迭代 01，负责人 zsh66-ZD）

> 学生 A 提交 S1 09:30–11:30 预约返回 201 且 `status=reserved`；该座位该时段 `

理由：先抽第一条，快速建立基线。

## 矛盾清单

| 风险 | 现象 | 可能解释 | 问一句 |
|---|---|---|---|
| 中 | agent-notes 只有 1 份（agent-notes） | 自述记录是防"1 人干 1 人签"的第三道约束，缺一份就少一个人证 | 另一位同学这 5 轮让 agent 做了什么、它错在哪？ |
| 低 | ywk-Y、`tests/reservation.test.ts:20`、`tests/reservation.test.ts:47`、`tests/reservation.test.ts:73`、`tests/checkin.test.ts:33`、`tests/checkin.test.ts:49`、`tests/checkin.test.ts:86`、`tests/cancel.test.ts:36`、`tests/cancel.test.ts:66`、`tests/admin-seat.test.ts:29`、`tests/permission.test.ts:29`、`tests/permission.test.ts:89`、`tests/violation-limit.test.ts:38` 在 git 里没有匹配到提交 | 可能只是 git 用户名与代号不一致（比如用拼音），需要人工确认；若确实没有提交，则与"负责人"矛盾 | 你们 git 里这两个名字分别是谁？ |

## 教师现场提问提示（五问，现场选用，不交给 AI）

1. 抽一条验收标准，现场跑：先红后绿给我看。
2. 这条标准的"被拒"怎么判？为什么是这个判定结果。
3. 这一版砍掉了什么？砍掉它，谁会在什么情况下受影响。
4. 并发 / 超时 / 重复提交，哪一个你没把握？打算怎么验证。
5. 如果明天换一个人接手，你一句话告诉他"哪里最容易坏"。

---

> 这张单只报矛盾，不下结论。"可能解释"一栏是给学生解释的机会，不是判词。
