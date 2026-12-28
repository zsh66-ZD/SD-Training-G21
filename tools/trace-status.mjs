#!/usr/bin/env node
/** 查看某一轮的 coding 轨迹摘要（原 pi 扩展 `/trace-status` 的 CLI 等价）。
 *
 *  为什么从扩展里搬出来：它只读文件、只打印，不需要拦截也不需要在会话里——
 *  按"能事后补的就不进插件"这条判据，它该是脚本。同理，以后看轨迹不该再加命令。
 *
 *  用法：
 *    node tools/trace-status.mjs            # 当前轮次（读 .trace-iter）
 *    node tools/trace-status.mjs --iter 3
 */
import path from 'node:path';
import fs from 'node:fs';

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
const { readTrace, analyzeTrace, resolveIter } = trace;

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', process.cwd()));
const iterArg = arg('iter', null);
const iter = iterArg ? Number(iterArg) : resolveIter(root);

const r = readTrace(root, iter);
if (r.missing) {
  console.log(`第 ${iter} 轮还没有轨迹事件（开始 coding 后会自动记录；非 Pi 用 trace-log 补记）`);
  process.exit(0);
}

const m = analyzeTrace(r.events);
console.log(`第 ${iter} 轮轨迹：${m.total} 事件 / 人 ${m.humanTurns} / agent ${m.agentTurns} / 纠偏 ${m.corrections} / 验证 ${m.verifies}`);
console.log(`红 ${m.reds} / 绿 ${m.greens} / 工具调用 ${m.toolCalls}` + (Object.keys(m.byTool).length ? `（${Object.entries(m.byTool).map(([k, v]) => `${k} ${v}`).join(' / ')}）` : ''));
console.log(r.ok ? '哈希链完整' : `⚠ 哈希链在第 ${r.brokenAt} 条断裂（事件可能被改过）`);

// 有断点就用退出码表达，方便 CI / 教师脚本判断
process.exit(r.ok ? 0 : 1);
