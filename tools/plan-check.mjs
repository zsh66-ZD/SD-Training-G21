#!/usr/bin/env node
/** 核对《整体迭代计划》与 PRD 是否一致。
 *
 *  为什么必须机器核对：排期在两份文档里各写一遍，人对不齐。
 *  PRD 加了场景忘了排，计划里写了 PRD 已删的编号，§3 漏抄两条——
 *  这三种错都不会让任何东西报错，只会在第 5 轮变成"这条怎么没人做"。
 *
 *  三条红线（任一命中就红，退出码 1）：
 *    C1 计划里出现的场景编号，PRD 里没有（凭空冒出来的需求）
 *    C2 PRD 标"必须"的故事，有场景没被任何一轮排进去（必须项漏做）
 *    C3 PRD 里有、但哪一轮都没排的场景，没有出现在 §3"全课不做什么"（悄悄省掉）
 *
 *  不检查"每轮模块是否自洽、条数是否合适"这类软约束——那要人判断，硬查会误报。
 *
 *  用法：
 *    node bin/plan-check.mjs                      # 读 docs/需求文档.md + docs/整体迭代计划.md
 *    node bin/plan-check.mjs --root <path>
 *    node bin/plan-check.mjs --json
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', process.cwd()));
const asJson = process.argv.includes('--json');

const exist = (p) => fs.existsSync(p);
const read = (p) => fs.readFileSync(p, 'utf8');

/** 找 PRD：允许几个常见文件名 */
function findPrd() {
  for (const n of ['docs/需求文档.md', 'docs/PRD.md', 'docs/prd.md', 'docs/requirements.md']) {
    if (exist(path.join(root, n))) return path.join(root, n);
  }
  return null;
}
/** 找整体迭代计划 */
function findPlan() {
  for (const n of ['docs/整体迭代计划.md', 'docs/迭代计划.md', 'docs/plan.md']) {
    if (exist(path.join(root, n))) return path.join(root, n);
  }
  return null;
}

const AC = /AC-\d+\.\d+(?:\.\d+)?/g;
const uniq = (a) => [...new Set(a)];

/** 从 PRD 里抽：所有场景编号 + 标"必须"的故事下的场景。
 *  结构约定：`### 6.x US-n　标题` 下面是故事元信息（含"优先级：必须"）与场景清单。 */
function parsePrd(text) {
  const t = String(text || '');
  const all = uniq(t.match(AC) || []);

  // 按 US 切块，找出"优先级：必须"的故事里出现过的编号
  const must = new Set();
  // 标题可能写成 `### US-1`、`### 6.1 US-1`、`#### US-1` —— 允许前置编号
  const usBlocks = [...t.matchAll(/^#{3,4}[^\n]*?\b(US-\d+)\b[^\n]*$/gm)];
  for (let i = 0; i < usBlocks.length; i++) {
    const start = usBlocks[i].index;
    const end = i + 1 < usBlocks.length ? usBlocks[i + 1].index : t.length;
    const block = t.slice(start, end);
    if (/优先级[^\n]*必须/.test(block) || /\*\*必须\*\*/.test(block)) {
      (block.match(AC) || []).forEach((x) => must.add(x));
    }
  }
  return { all, must, stories: usBlocks.length };
}

/** 从整体计划抽：§2 表里每轮排的场景；§3 里列的场景。 */
function parsePlan(text) {
  const t = String(text || '');
  // §2 到 §3 之间是路线表
  const s2 = t.search(/^##\s*2[^\n]*$/m);
  const s3 = t.search(/^##\s*3[^\n]*$/m);
  const routeBlk = s2 > -1 ? t.slice(s2, s3 > -1 ? s3 : t.length) : '';
  const s4 = t.search(/^##\s*4[^\n]*$/m);
  const cutBlk = s3 > -1 ? t.slice(s3, s4 > -1 ? s4 : t.length) : '';

  // 每轮一行：| 1 | 2 | ... | AC-1.1、AC-1.2 | ...
  const byIter = [];
  for (const line of routeBlk.split('\n')) {
    const m = line.match(/^\|\s*(\d)\s*\|\s*(\d)\s*\|([^\n]*)$/);
    if (!m) continue;
    byIter.push({ iter: Number(m[1]), day: Number(m[2]), acs: uniq(m[3].match(AC) || []) });
  }
  return {
    scheduled: uniq(byIter.flatMap((r) => r.acs)),
    cut: uniq(cutBlk.match(AC) || []),
    byIter,
    hasRoute: byIter.length > 0,
  };
}

const prdFile = findPrd();
const planFile = findPlan();
const red = [];
const info = [];

if (!prdFile) red.push('找不到 PRD（docs/需求文档.md）——没有它无法核对');
if (!planFile) red.push('找不到整体迭代计划（docs/整体迭代计划.md）');

let prd = { all: [], must: new Set(), stories: 0 };
let plan = { scheduled: [], cut: [], byIter: [], hasRoute: false };
if (prdFile) prd = parsePrd(read(prdFile));
if (planFile) plan = parsePlan(read(planFile));

if (planFile && !plan.hasRoute) red.push('整体迭代计划里读不到 §2 的路线表（表格行要写成 | 1 | 2 | … |）');

if (prdFile && planFile && plan.hasRoute) {
  const prdSet = new Set(prd.all);
  const sched = new Set(plan.scheduled);
  const cut = new Set(plan.cut);

  // C1：计划里有、PRD 里没有
  const ghost = plan.scheduled.filter((x) => !prdSet.has(x));
  if (ghost.length) {
    red.push(`C1 计划里排了 PRD 中不存在的场景：${ghost.join('、')}——要么改计划，要么先把它们补进 PRD`);
  }

  // C2：必须项没排。**不看它是否写进 §3**——"必须"的定义是"不做系统不成立"，
  // 真要做不完，应该回 PRD 把它的优先级降成"应该"，不能只在计划里砍掉。
  const missMust = [...prd.must].filter((x) => !sched.has(x));
  if (missMust.length) {
    red.push(
      `C2 PRD 标"必须"的场景没排进任何一轮：${missMust.join('、')}——` +
        `真要砍就回 PRD 改优先级（降成"应该"），不要在计划里悄悄砍`,
    );
  }
  if (missMust.some((x) => cut.has(x))) {
    const bad = missMust.filter((x) => cut.has(x));
    red.push(`C2b 这些场景是"必须"级，却被写进了 §3 当作砍掉：${bad.join('、')}——优先级与计划自相矛盾`);
  }

  // C3：非必须项里，既没排也没进 §3（悄悄省掉）
  const silent = prd.all.filter((x) => !sched.has(x) && !cut.has(x) && !prd.must.has(x));
  if (silent.length) {
    red.push(`C3 PRD 里有、但既没排进 5 轮、也没写进 §3：${silent.join('、')}——不许悄悄省掉，要写清代价`);
  }

  info.push(`PRD 共 ${prd.all.length} 条场景（${prd.stories} 个故事），其中"必须" ${prd.must.size} 条`);
  info.push(`计划排了 ${plan.scheduled.length} 条，§3 砍了 ${plan.cut.length} 条`);
  for (const r of plan.byIter) info.push(`  迭代 ${r.iter}（半天 ${r.day}）：${r.acs.length} 条 ${r.acs.join('、') || '（空）'}`);
}

if (asJson) {
  console.log(JSON.stringify({ ok: red.length === 0, prd, plan, red, info }, null, 2));
} else {
  console.log('PRD ↔ 整体迭代计划 一致性核对');
  console.log(`  PRD：${prdFile ? path.relative(root, prdFile) : '缺失'}`);
  console.log(`  计划：${planFile ? path.relative(root, planFile) : '缺失'}`);
  if (info.length) { console.log(''); info.forEach((l) => console.log('  ' + l)); }
  console.log('');
  if (red.length) {
    console.log('❌ 未通过：');
    red.forEach((r) => console.log('  - ' + r));
  } else if (prdFile && planFile) {
    console.log('✅ 通过：计划与 PRD 一致');
  }
}
process.exit(red.length ? 1 : 0);
