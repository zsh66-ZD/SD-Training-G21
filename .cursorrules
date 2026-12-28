# AGENTS.md — 软件开发项目实训

> 本文件对 Pi / Codex / WorkBuddy 自动生效。
> Claude Code 读 `CLAUDE.md`，Trae 读 `.trae/rules/project_rules.md`，Cursor 读 `.cursorrules`——
> 安装脚本把**同一份内容**写到对应位置。**换 agent 不换规则。**
>
> **适用范围与强度**：下面的规矩**对所有 agent 同样适用**，但保证强度不同——
> Pi 会在写代码前**实时拦住**；其他 agent 只能在**提交时**和 **push 后**核验（`.git/hooks/pre-commit` + CI）。
> 也就是说：非 Pi 的违规会先落盘、再被拦回来；`--no-verify` 能绕过钩子，但绕不过 CI。**规矩不变，别当等价控制。**

## 硬规矩（违反则提交失败）

1. **写 `src/` / `app/` / `server/` 之前，必须有本轮批准**：
   `docs/iter-N/gate.md` 的 A 区（AI 起草的判据）与 B 区（学生逐条审核）齐全，且带 `gate-approval` 签字行。
2. **AI 不许自己签字。** 签字只能由学生执行：`node tools/approve.mjs N --by 名字`（Pi 里也可 `/approve N`）。
   Pi 会剥掉你写进文件的批准行；其他 agent 剥不掉，但提交钩子与 CI 会核验签字是否仍有效。
3. **先写测试、看到红，再写实现。** 红证据贴进 `docs/iter-N/evidence.md`，只贴失败输出原文，不改写。
4. 一条验收标准对一条测试。`Then` 写可观察的结果（字段值 / 条数 / 界面状态 / 退出码），
   不写"更友好""更顺畅"；Web 可写状态码，桌面 / 本地工具写界面提示或退出码。
5. 不发明 PRD 里没有的 `AC-n.m`，也不因为做不完就删掉 PRD 场景。
   要改需求回 PRD 改，不在代码里悄悄改。
6. **每个开发轮次要留 coding 轨迹**（结课提交物）。Pi 由扩展自动记；
   **Claude Code / Trae 由项目 hooks 自动记**（`install-cross-agent.mjs` 已装，需在各自设置里启用一次）；
   **DSH 等（本课程未做插件）用 `trace-log.mjs` 补记**——至少记：人改需求/纠偏的话、每次跑测试的红绿结果。
   不能因为"不是 Pi"就完全没有轨迹；缺关键节点的会在学情分析里标出来。

## 常用命令

```bash
pnpm verify                  # 类型检查 + lint + 全部测试（提交前必跑）
node tools/gate-check.mjs    # 门禁核验：批准是否有效、有无未签字代码
node tools/plan-check.mjs    # PRD ↔ 整体迭代计划一致性
node tools/approve.mjs N --by 名字       # 学生签字（非 Pi）
node tools/trace-log.mjs --iter N --who human --kind correction --text "..."   # 补记纠偏（非 Pi）
node tools/trace-log.mjs --iter N --who system --kind verify --cmd "pnpm verify" --result red  # 补记红
node tools/trace-report.mjs  # 期末：产学情分析 + 报告素材
```

（开发仓库里脚本在 `harness/bin/` 而非 `tools/`——提交前钩子会自动找。）

## 产物位置

| 路径 | 是什么 |
|---|---|
| `docs/需求文档.md` | PRD：用户故事 + 场景清单，只写"要什么" |
| `docs/整体迭代计划.md` | 5 轮排期；排期只在这里排，PRD 不写"哪一轮做" |
| `docs/iter-N/gate.md` | 本轮判据闸门：A 区 AI 起草，B 区学生审核签字 |
| `docs/iter-N/evidence.md` | 红证据、反向验证记录 |
| `docs/iter-N/retro.md` | 每轮三行复盘：卡在哪/代价/下轮候选（规则候选的唯一来源） |
| `docs/iter-N/acceptance-record.md` | 验收记录，评分唯一依据 |
| `docs/grill/` | 盘问记录（手工记录要标 `记录方式：手工`） |
| `docs/trace/iter-N.jsonl` | **coding 轨迹**（结课提交物）：Pi 自动记 / 其他 agent 补记，带哈希链 |
| `docs/trace/学情分析.md` | 教师看：纠偏 / 验证 / 人主动度（不评分） |
| `docs/trace/报告素材.md` | 学生写报告用：取舍与反思的证据，不是正文 |
| `agent-notes.md` | 每人每轮三行：我让 agent 做了什么 / 它错在哪 / 我怎么发现的（与轨迹交叉看） |

## 项目补充（本项目专属，≤10 条）

> 这里只写**这个仓库的事实**：命令、路径、字段名、某个反直觉的约定。
> 不写通用道理（那是上面硬规矩的事），也不写"要认真写代码"这类。
>
> - **上限 10 条，满了先删一条再加。** 不设限额，规则文件必然越滚越长，最后没人读完。
> - **来源**：`retro.md` 里**连续两轮重复出现且有证据**的卡点，学生确认后手写进来；一次性结论只留 retro。
> - **agent 不得自行追加或删改本节**——自改规则会自我强化，越滚越偏。
> - **与上面硬规矩冲突时，以硬规矩为准。**

| # | 条目 | 首次出现 | 证据 |
|---|---|---|---|
| 1 | 例：测试要单跑用 `pnpm vitest run tests/xxx.test.ts`，`pnpm test` 会跑全量、慢 | 第 2 轮 | `package.json` |
| 2 | | | |

写不进这张表，说明它还不够具体。

## 不做的事

- 不把密钥、token、个人隐私写进仓库。
- 不改 `.git/`，不执行会删文件的命令。
- 不为了赶进度跳过闸门——没签字的产物进不了仓库，写了也白写。
