#!/usr/bin/env node
/** 通用 hook：Claude Code / Trae 的自动轨迹采集，写进同一份 docs/trace/iter-N.jsonl。
 *
 *  这是"非 Pi 也能自动"的答案——它们都有 hooks：
 *    Claude Code: .claude/settings.json → PostToolUse / UserPromptSubmit
 *    Trae:        .trae/hooks.json     → PostToolUse / UserPromptSubmit（字段名兼容 Claude）
 *
 *  hook 从 stdin 收 JSON（不是命令行参数）。本脚本兼容两家格式：
 *    { hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: {...} }
 *    { hook_event_name: 'UserPromptSubmit', prompt: '...' }
 *
 *  hook 失败绝不能影响 agent 主流程：全部 try/catch，退出码恒为 0。
 *  轮次：优先读 .trace-iter（由 /gate N 或 trace-log.mjs --iter 约定），否则记 0。
 *  轨迹失败不会影响门禁——批准状态仍由 gate-check.mjs 在提交时核验。
 */
import fs from 'node:fs';
import path from 'node:path';

// 开发仓库在 harness/bin/ → ../lib/trace.mjs；发布包平铺在 tools/ → ./trace-lib.mjs
let appendTrace;
try {
  ({ appendTrace } = await import('../lib/trace.mjs'));
} catch {
  ({ appendTrace } = await import('./trace-lib.mjs'));
}

const root = path.resolve(process.cwd());
const iterFile = path.join(root, '.trace-iter');
const iter = fs.existsSync(iterFile) ? Number(fs.readFileSync(iterFile, 'utf8').trim()) || 0 : 0;

let raw = '';
try {
  for await (const chunk of process.stdin) raw += chunk;
  const data = JSON.parse(raw || '{}');
  const event = data.hook_event_name || data.event || '';
  const tool = data.tool_name || '';
  const input = data.tool_input || {};

  if (event === 'UserPromptSubmit') {
    appendTrace(root, iter, {
      who: 'human', kind: 'instruction',
      text: String(data.prompt || '').slice(0, 2000),
    });
  } else if (event === 'PostToolUse' && tool) {
    const e = { who: 'agent', kind: 'tool', tool };
    if (tool === 'Write' || tool === 'Edit') e.path = input.file_path || input.path || '';
    else if (tool === 'Bash' || tool === 'RunCommand') e.cmd = String(input.command || '').slice(0, 300);
    appendTrace(root, iter, e);
  }
  // 其他事件不记，避免噪声
} catch {
  // 静默失败：hook 不能打断 agent
}
process.exit(0);
