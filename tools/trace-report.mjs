#!/usr/bin/env node
/** 从 coding 轨迹产出两份东西：
 *    1. docs/trace/学情分析.md  —— 教师看：纠偏 / 验证 / 人主动度 / 工具分布 / 每轮节奏
 *    2. docs/trace/报告素材.md  —— 学生看：取舍与反思的原始证据（不是代写）
 *
 *  用：node tools/trace-report.mjs [--root <仓库>]
 *
 *  不评分。指标只是入口，判断仍由教师做——把"纠偏次数多"直接当高分，会激励刷记录。
 */
import fs from 'node:fs';
import path from 'node:path';

// 兼容两种布局：课程包 harness/bin/（../lib/trace.mjs）与学生仓 tools/（trace-lib.mjs 平铺）
let trace;
try {
  trace = await import('../lib/trace.mjs');
} catch {
  try {
    trace = await import('./trace-lib.mjs');
  } catch {
    console.error('找不到轨迹库（lib/trace.mjs 或 tools/trace-lib.mjs）。发布包要带上它。');
    process.exit(1);
  }
}
const { readTrace, analyzeTrace, reportMaterial } = trace;

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', process.cwd()));
const dir = path.join(root, 'docs', 'trace');
if (!fs.existsSync(dir)) {
  console.error(`找不到轨迹目录：${dir}`);
  console.error('先让 agent 记几轮，或跑 node tools/trace-log.mjs 手动补记。');
  process.exit(1);
}

const files = fs.readdirSync(dir).filter((f) => /^iter-\d+\.jsonl$/.test(f)).sort();
if (!files.length) {
  console.error('docs/trace/ 里没有 iter-N.jsonl 文件');
  process.exit(1);
}

let all = [];
const rows = [];
const broken = [];
for (const f of files) {
  const iter = Number(f.match(/\d+/)[0]);
  const r = readTrace(root, iter);
  if (!r.ok) broken.push(`迭代 ${iter}：哈希链在第 ${r.brokenAt} 条断裂（事件可能被改过）`);
  const m = analyzeTrace(r.events);
  all = all.concat(r.events);
  rows.push({ iter, ...m, chain: r.ok, evs: r.events });
}

/** 读本轮 evidence.md 里的机器标记（与 ac-coverage 同一套格式）。 */
const EV_RE = /<!--\s*ev\s+(AC-\d+\.\d+(?:\.\d+)?)\s+(red|green|mutation)\s+([^\s>]+)\s*-->/g;
const readEvidence = (iter) => {
  const f = path.join(root, 'docs', `iter-${String(iter).padStart(2, '0')}`, 'evidence.md');
  if (!fs.existsSync(f)) return null;
  const evs = [...fs.readFileSync(f, 'utf8').matchAll(EV_RE)].map((m) => ({ id: m[1], kind: m[2] }));
  return {
    red: evs.filter((e) => e.kind === 'red').length,
    green: evs.filter((e) => e.kind === 'green').length,
    mutation: evs.filter((e) => e.kind === 'mutation').length,
    acs: new Set(evs.map((e) => e.id)).size,
  };
};

/** 证据与轨迹对账：证据是自述，轨迹是链上的事实。不一致不等于造假，但值得问一句。 */
const reconcile = (r) => {
  const ev = readEvidence(r.iter);
  const isCheck = (e) => String(e.cmd || '').startsWith('ac-coverage');
  const tests = r.evs.filter((e) => e.kind === 'verify' && !isCheck(e));
  const tRed = tests.filter((e) => /red|fail|失败/i.test(String(e.result || ''))).length;
  const tGreen = tests.filter((e) => /green|pass|通过/i.test(String(e.result || ''))).length;
  const checks = r.evs.filter(isCheck).length;
  const errs = r.evs.filter((e) => e.kind === 'error').length;

  let verdict = '一致';
  if (!r.evs.length) verdict = '无轨迹（非 Pi / 未采集）';
  else if (!ev) verdict = '⚠ 无 evidence.md';
  else if (ev.red > 0 && tRed + tGreen === 0) verdict = '⚠ 证据有红，轨迹无测试运行';
  else if (tRed > 0 && ev.red === 0) verdict = '⚠ 轨迹有失败，证据未记';
  else if (ev.red === 0 && ev.green > 0) verdict = '⚠ 只有绿，没有红';
  else if (ev.mutation === 0) verdict = '⚠ 无变异记录';
  return { ev, tRed, tGreen, checks, errs, verdict };
};

const total = analyzeTrace(all);
const out = [];
out.push('# Coding 轨迹 · 学情分析', '');
out.push('> 机器从事件流算出，不评分、不排名。**纠偏多不等于学得好**——它只说明轨迹里留下了纠偏动作，');
out.push('> 教师仍要看纠偏的内容是否真有判断。学生自述见 `agent-notes.md`，两者交叉看。', '');
if (broken.length) {
  out.push('## ⚠ 轨迹完整性', '');
  broken.forEach((b) => out.push(`- ${b}`));
  out.push('');
}
out.push('## 总览', '');
out.push('| 指标 | 值 | 怎么读 |');
out.push('|---|---|---|');
out.push(`| 事件总数 | ${total.total} | Pi 自动采集；非 Pi 为手动补记，数量不可横向比 |`);
out.push(`| 人的动作 | ${total.humanTurns} | 含指令与纠偏 |`);
out.push(`| agent 动作 | ${total.agentTurns} | 含工具调用与说明 |`);
out.push(`| 纠偏 | ${total.corrections} | 人明确说"不对 / 改成 / 不是这个"的次数 |`);
out.push(`| 验证 | ${total.verifies} | 跑测试 / 看红绿；ATDD 要求先红后绿 |`);
out.push(`| 红 / 绿 | ${total.reds} / ${total.greens} | 只有绿没有红，要问"测试是不是先写的" |`);
out.push(`| 被动回复 | ${total.passive} | "继续 / 好的 / 嗯"这类；占比高说明参与度低 |`);
out.push(`| 工具调用 | ${total.toolCalls} | ${Object.entries(total.byTool).map(([k, v]) => `${k} ${v}`).join(' / ') || '无'} |`);
out.push('');
out.push('## 逐轮', '');
out.push('| 轮 | 事件 | 人 | agent | 纠偏 | 验证 | 豁免 | 链 |');
out.push('|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  // 豁免数取自 ac-coverage 写进链的 waived 字段：终端没说，链上有
  const waived = r.evs.filter((e) => e.kind === 'verify' && String(e.cmd || '').startsWith('ac-coverage') && Number(e.waived) > 0)
    .reduce((n, e) => Math.max(n, Number(e.waived)), 0);
  out.push(`| ${r.iter} | ${r.total} | ${r.humanTurns} | ${r.agentTurns} | ${r.corrections} | ${r.verifies} | ${waived || '—'} | ${r.chain ? '✓' : '✗'} |`);
}
out.push('');
out.push('## 证据与轨迹对账', '');
out.push('> **参考信号，不是判据。** 非 Pi 环境只有手工补记，出现"证据有红、轨迹无记录"多半是采集方式差异，');
out.push('> 不代表造假；Pi 环境里这条就不该出现，出现了要问一句。', '');
out.push('| 轮 | 证据（红/绿/变异） | 轨迹（测试红/绿） | 自检 | 错误 | 对账 |');
out.push('|---|---|---|---|---|---|');
for (const r of rows) {
  const c = reconcile(r);
  const evTxt = c.ev ? `${c.ev.red}/${c.ev.green}/${c.ev.mutation}（${c.ev.acs} 条 AC）` : '无 evidence.md';
  out.push(`| ${r.iter} | ${evTxt} | ${c.tRed}/${c.tGreen} | ${c.checks} | ${c.errs} | ${c.verdict} |`);
}
out.push('');
out.push('怎么读这几列：**轨迹的"测试红/绿"是命令结果的自动记录**（Pi 才全），');
out.push('"自检"是 `ac-coverage` 跑过的次数（不区分成败，失败会在总览里体现），"错误"是非测试命令的失败次数。');
out.push('');

out.push('## 用这份表时要问的四个问题', '');
out.push('1. 纠偏发生在哪一轮？那一轮是不是本题目最危险的点？');
out.push('2. 红绿记录齐吗？如果只有绿，先看 `evidence.md` 有没有红证据。');
out.push('3. 对账表里有没有 ⚠？有的话先分清是"采集方式差异"还是"证据没落地"。');
out.push('4. 人的动作高度集中在某一轮吗？若是，另一位成员是否只是签了字（`agent-notes.md` 交叉核）。');
out.push('');

const anaFile = path.join(dir, '学情分析.md');
fs.writeFileSync(anaFile, out.join('\n'), 'utf8');

const matFile = path.join(dir, '报告素材.md');
fs.writeFileSync(matFile, reportMaterial(all) + '\n', 'utf8');

console.log(`已生成：${path.relative(root, anaFile)}`);
console.log(`已生成：${path.relative(root, matFile)}`);
console.log(`共 ${files.length} 轮 / ${total.total} 事件${broken.length ? `，${broken.length} 轮哈希链异常` : ''}`);
