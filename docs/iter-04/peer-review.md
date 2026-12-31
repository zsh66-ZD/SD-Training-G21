# 互验记录 · 第 4 轮

> 放 `docs/iter-04/peer-review.md`，由第 01 组（验收组）填。
> 本记录依据：`git clone https://github.com/zsh66-ZD/SD-Training-G21.git` 后在本机实跑，命令与输出见下。

---

## 第 4 轮（2026-12-31）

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
| AC-4.1 | ☑通过 □不通过 | `tests/admin-seat.test.ts:29` 四段齐全：新增 201 + `GET /seats` 含 S9 + 停用 200 `status=disabled` + 学生约停用座位 409「该座位已停用」 |
| AC-4.2 | ☑通过 □不通过 | **我做了变异独立验证**：把 `src/app.ts` 的 `requireStudent` 里 `role !== 'student'` 改成放行 admin，跑 `pnpm vitest run tests/permission.test.ts -t "AC-4.2"` → `AssertionError: expected 201 to be 403`，说明"管理员不能代学生操作"这条是被断言守着的 |
| AC-5.1 | ☑通过 □不通过 | `tests/permission.test.ts:89` 覆盖查看/取消/签到三个动作的 403，且断言 B 的预约仍 `reserved`（不只看状态码） |

## 2. 对抗条目（必填至少 1 条）

| 争议点 | 我为什么不通过 | 对方为什么坚持 | 最后怎么收场 |
|---|---|---|---|
| "越权 403"名不副实 | 身份靠 `x-user-id`/`x-role` 自报，改个请求头就变管理员；我判"AC-4.2/AC-5.1 的判定条件表述不通过"（应写成"请求头自报角色前提下的越权拒绝"），功能本身不推翻 | 他们在交接说明 §4 第 7 条主动写了"不是真实鉴权、PRD 把登录划在范围外"，认为已如实披露 | 维持功能通过；要求在这两条的判定条件里加"非真实鉴权"的限定语。分歧留档 |

## 3. 一句话建议

"403 越权"的判据成立前提是请求头已自报角色；建议在验收记录的判定条件里加一句"非真实鉴权"，别让答辩时被理解成做了权限系统。
