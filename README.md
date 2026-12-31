# SD-Training-G21

《软件开发项目实训》第 21 组项目仓库。

## 选题

**面向高校图书馆自习区的座位预约与签到管理——设计与实现**

一句话说明：学生按座位和时段预约并按时签到，未签到超时自动释放座位并记违约，管理员维护座位、查看预约与违约记录。

- 组号：第 21 组
- 成员：

| 代号 | 姓名 | 分工 |
|---|---|---|
| zsh66-ZD | 朱思涵 | 组长；选题与需求盘问、逐轮闸门审签、驱动实现与变异、结项 |
| ywk-Y | 待本人确认 | 计划担任第 2、4 轮判据岗与互验；实际参与情况见 `agent-notes.md` |

- 技术栈：TypeScript + Fastify + TypeORM + better-sqlite3 + Zod + Vitest
- 关键规则：预约开始后 15 分钟内签到；每日预约上限 3 次；违约上限 2 次（阈值均为暂定，见 `docs/需求文档.md`）

## 如何运行

```powershell
cd C:\Users\Administrator\projects\SD-Training-G21
pnpm install
pnpm verify        # 类型检查 + 未用变量检查 + 21 条测试，应 9 个文件 21 条全绿
pnpm start
```

> 安装说明：仓库根的 `pnpm-workspace.yaml` 已放行 `better-sqlite3` 与 `esbuild` 的构建脚本（`allowBuilds`），干净克隆后直接 `pnpm install` 即可；若用 pnpm 10 及更早版本遇到 `ERR_PNPM_IGNORED_BUILDS`，改执行 `pnpm approve-builds` 或 `pnpm install --allow-build=esbuild --allow-build=better-sqlite3`。

启动后在浏览器打开 <http://localhost:3000>：

- 页面右上角切换身份：学生账号填 `A` 或 `B`，管理员账号填 `admin`。
- 学生：选座位和时段 → 查询可用 / 提交预约 → 在“我的预约”里签到或取消。
- 管理员：新增 / 停用座位；查看全部预约与违约记录（违约记录只读）。

其他命令：

```powershell
pnpm test          # 21 条测试（9 个文件）全绿
npx tsc --noEmit   # 类型检查
```

数据保存在 `data/app.db`，重启不丢；删除该文件后重启可恢复初始状态。

- 身份为请求头 `x-user-id` / `x-role` 自报（学生 `A`/`B` + `student`，管理员 `admin` + `admin`），没有登录与会话，不是真实鉴权（见 PRD §10.1）。
- 超时释放为惰性结算：预约、可用性查询、我的列表、签到、统计等入口按当前时间判定，读接口也会落库（见 PRD §10.1）。

## 仓库结构

```text
src/app.ts          Fastify 路由与鉴权、惰性超时结算
src/entities/       Seat、Reservation 两个实体（activeKey 唯一索引防抢座）
src/domain/         checkinState()、isViolationLimitReached() 纯函数
src/config.ts       config.limits：15 分钟 / 每日 3 次 / 违约 2 次
src/server.ts       本地启动入口（端口 3000）
public/index.html   学生 / 管理员单页界面
tests/              单元测试 + 逐条 AC 的集成测试
docs/               选题说明、PRD、迭代计划、盘问记录、5 轮迭代产物、轨迹
```

## 文档索引

- 选题说明：`docs/选题说明.md`
- 需求文档（PRD，13 条 AC）：`docs/需求文档.md`
- 整体迭代计划：`docs/整体迭代计划.md`
- 盘问记录：`docs/grill/`
- 各轮迭代：`docs/iter-01/` 至 `docs/iter-05/`（gate、evidence、acceptance-record、retro、peer-review、spot-check）
- 过程轨迹：`docs/trace/iter-00.jsonl` 至 `iter-05.jsonl`
- 答辩材料：`docs/defense/demo-script.md`、`docs/defense/code-map.md`、`docs/defense/group-21-packet.md`
- 自述记录：`agent-notes.md`
- 互验：`docs/iter-01/` 至 `docs/iter-05/peer-review.md`（2026-12-31 第 01 组验收，验收员何硕森；13 条 AC 判定通过，5 项流程/判据表述项不通过已整改或留档）
- 互验整改：`docs/互验整改记录.md`
- 互验交接说明（给验收组）：`docs/互验交接说明-第21组.md`
