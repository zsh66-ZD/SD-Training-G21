#!/usr/bin/env node
/** T1 现场取证：把 hook 收到的原始事件存下来，用来确认字段名。
 *
 *  为什么需要它：Claude Code / Trae 的 PostToolUse 到底给不给"工具结果"
 *  （输出、退出码、成败），官方文档没逐字确认，各家版本也可能不同。
 *  在没见过真实 payload 之前写代码，写出来的很可能是一段永不触发的分支——
 *  而在对账表里表现为"该组没有红绿"，看起来像学生没跑测试。这比不做更糟。
 *
 *  所以先取证，再实现。
 *
 *  用法（两种都行）：
 *    1) 挂成 hook：见 docs/T1-现场取证-Claude与Trae.md
 *    2) 手工灌一条：echo '{"hook_event_name":"PostToolUse",...}' | node tools/hook-probe.mjs
 *
 *  输出：`.probe/<时间>-<事件名>.json`（已脱敏、已截断）
 *
 *  三条硬约束：
 *    - 永远退出码 0：取证不能打断开发
 *    - 不往 stdout 写：部分 agent 会把 hook 的 stdout 注入上下文
 *    - 先脱敏再落盘：payload 里可能有学生代码与密钥
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', process.cwd()));
const quiet = process.argv.includes('--quiet');

/** 单条字符串上限：太长的输出对"确认字段名"没用，还会把学生代码整段带出来 */
const MAX_STR = 1200;
const MAX_ITEMS = 40;
const MAX_FILE = 256 * 1024;

const redact = (s) => {
  let t = String(s);
  // 纯 token 形态：sk-xxx / ghp_xxx / AKIAxxx
  t = t.replace(/\b(sk-|ghp_|github_pat_|AKIA)[A-Za-z0-9_-]{8,}/g, '$1***');
  // key=value 形态
  t = t.replace(
    /(api[_-]?key|secret|password|passwd|access[_-]?token|token|authorization|bearer)(["']?\s*[:=]\s*)["']?[^\s"',}]+/gi,
    '$1$2***',
  );
  return t;
};

/** 深度截断：保结构、砍长串，让人能一眼看出"有哪些字段" */
const trim = (v, depth = 0) => {
  if (typeof v === 'string') {
    const s = redact(v);
    return s.length > MAX_STR ? `${s.slice(0, MAX_STR)}…(truncated ${s.length - MAX_STR} chars)` : s;
  }
  if (Array.isArray(v)) {
    const out = v.slice(0, MAX_ITEMS).map((x) => trim(x, depth + 1));
    if (v.length > MAX_ITEMS) out.push(`…(and ${v.length - MAX_ITEMS} more items)`);
    return out;
  }
  if (v && typeof v === 'object') {
    if (depth > 8) return '…(depth limit)';
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = trim(x, depth + 1);
    return out;
  }
  return v;
};

let raw = '';
try {
  for await (const chunk of process.stdin) raw += chunk;
} catch { /* 读不到就按空处理 */ }

let payload = null;
let parseError = null;
try { payload = raw ? JSON.parse(raw) : null; } catch (e) { parseError = String(e).slice(0, 200); }

// 事件名用于文件名：各家的写法不同，都试一遍
const eventName = String(
  payload?.hook_event_name || payload?.event || payload?.hookName || payload?.hook || payload?.type
    || (parseError ? 'parse-failed' : 'unknown'),
).replace(/[^\w-]/g, '_').slice(0, 40);

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 23);
const uniq = Math.random().toString(36).slice(2, 6);   // 同一秒内多次触发也不用抢文件名
const dir = path.join(root, '.probe');
const file = path.join(dir, `${stamp}-${uniq}-${eventName}.json`);

const body = {
  _probe: {
    version: 1,
    receivedAt: new Date().toISOString(),
    cwd: root,
    argv: process.argv.slice(2).filter((a) => a.startsWith('--')),
    rawBytes: Buffer.byteLength(raw || ''),
    parseError,
    note: '已脱敏（密钥类字段置 ***）、长串截断；只用于确认字段名，不发学生代码',
  },
  payload: payload === null ? null : trim(payload),
  rawHead: payload === null && raw ? redact(raw).slice(0, MAX_STR) : undefined,
};

let text = JSON.stringify(body, null, 2);
if (text.length > MAX_FILE) {
  body.payload = '…(payload omitted: file too large)';
  text = JSON.stringify(body, null, 2).slice(0, MAX_FILE);
}

try {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  if (!quiet) {
    // 只写 stderr：stdout 可能被 agent 注入上下文
    const keys = payload && typeof payload === 'object' ? Object.keys(payload).join(', ') : '(parse failed)';
    console.error(`[probe] 已存 ${path.relative(root, file)}  顶层字段: ${keys}`);
  }
} catch (e) {
  if (!quiet) console.error(`[probe] 写入失败（不影响开发）：${String(e).slice(0, 120)}`);
}

// 永远 0：取证是旁路，不能打断任何东西
process.exit(0);
