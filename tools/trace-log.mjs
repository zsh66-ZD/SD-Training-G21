#!/usr/bin/env node
/** 跨 agent 的轨迹补记：非 Pi 环境（Claude Code / Trae / DSH / WorkBuddy）用它追加事件。
 *
 *  用法（每个 key 一个参数，--text 等字符串会脱敏后入库）：
 *    node tools/trace-log.mjs --iter 2 --who human --kind instruction --text "实现审批接口"
 *    node tools/trace-log.mjs --iter 2 --who human --kind correction --text "不对，审批人要写审批者"
 *    node tools/trace-log.mjs --iter 2 --who agent --kind tool --tool write --path src/a.ts
 *    node tools/trace-log.mjs --iter 2 --who system --kind verify --cmd "pnpm verify" --result red
 *
 *  诚实边界：这是**手动补记**，不是自动采集——Pi 扩展那边是 tool_call 自动落盘。
 *  所以非 Pi 的轨迹完整性依赖学生/agent 是否照记；验收看的是关键节点（纠偏、验证），
 *  不是事件总数。缺关键节点会在 trace-report 里标出来。
 */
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
const { appendTrace } = trace;

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const iter = Number(arg('iter', 0));
const who = arg('who', 'human');
const kind = arg('kind', 'instruction');
const text = arg('text', null);
const cmd = arg('cmd', null);
const result = arg('result', null);
const tool = arg('tool', null);
const target = arg('path', null);

if (!Number.isInteger(iter) || iter < 1) {
  console.error('用法：node tools/trace-log.mjs --iter <轮次> --who <human|agent|system> --kind <instruction|correction|tool|verify|event> [--text ...] [--cmd ...] [--result ...] [--tool ...] [--path ...]');
  process.exit(1);
}
if (!['human', 'agent', 'system'].includes(who)) {
  console.error('--who 只能是 human / agent / system');
  process.exit(1);
}
if (!text && !cmd && !tool) {
  console.error('至少要给 --text / --cmd / --tool 之一，否则记下来的是空事件');
  process.exit(1);
}

const root = path.resolve(arg('root', process.cwd()));
// 同步当前轮次给 hooks（Claude Code / Trae 的自动采集读它）
try { (await import('node:fs')).writeFileSync(path.join(root, '.trace-iter'), String(iter) + '\n', 'utf8'); } catch { /* 不影响补记 */ }
const event = { who, kind };
if (text !== null) event.text = text;
if (cmd !== null) event.cmd = cmd;
if (result !== null) event.result = result;
if (tool !== null) event.tool = tool;
if (target !== null) event.path = target;

const e = appendTrace(root, iter, event);
console.log(`✓ 已记入第 ${iter} 轮轨迹：${who} / ${kind} / ${e.t.slice(11, 19)}`);
