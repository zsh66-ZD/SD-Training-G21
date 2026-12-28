#!/usr/bin/env node
/** 抽验证据：选一条 AC，生成抽验单，核验它"现在站得住"的前提。
 *
 *  为什么不自动改代码：**语义变异必须人来决定改哪一行**。
 *  正则替换 TS 不可靠；而"清空实现文件"这种钝变异只能证明"测试依赖这个模块"，
 *  证明不了"断言有意义"——那恰恰是抽验要查的东西。
 *  所以脚本负责**选点 + 前置核验 + 出单**，人负责 30 秒的改坏与还原。
 *
 *  选点规则（可复现）：
 *    · 优先非"正常"类型（异常/边界/分支）——造假与糊弄最可能出现在这些难写对的场景
 *    · 用 seed（默认组号+轮次）做确定性挑选，同一组同一轮每次抽到同一条
 *
 *  用法：
 *    node tools/spot-check.mjs --iter 2
 *    node tools/spot-check.mjs --iter 2 --ac AC-2.2
 *    node tools/spot-check.mjs --iter 2 --n 2 --seed 03
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', process.cwd()));
const iter = Number(arg('iter', '0'));
const wantAc = arg('ac', null);
const flag = (n) => process.argv.includes(`--${n}`);
const n = Number(arg('n', '1'));
const seedStr = arg('seed', null) || `${path.basename(root)}|${iter}`;

let gate;
try { gate = await import('../lib/gate.mjs'); }
catch {
  try { gate = await import('./gate-lib.mjs'); }
  catch { console.error('找不到门禁库（lib/gate.mjs 或 tools/gate-lib.mjs）'); process.exit(1); }
}
const { gatePath, aSection, parseScenarios } = gate;

if (!Number.isInteger(iter) || iter < 1) {
  console.error('用法：node tools/spot-check.mjs --iter <轮次> [--ac AC-n.m] [--n 2]');
  process.exit(2);
}

const gTxt = (() => { try { return fs.readFileSync(gatePath(root, iter), 'utf8'); } catch { return null; } })();
if (!gTxt) { console.error(`找不到本轮闸门：docs/iter-${String(iter).padStart(2, '0')}/gate.md`); process.exit(1); }

const a = aSection(gTxt) || '';
const a1 = (() => {
  const s = a.search(/^###[ \t]*A1/m);
  if (s < 0) return '';
  const rest = a.slice(s);
  const e = rest.search(/^###[ \t]*A2/m);
  return e < 0 ? rest : rest.slice(0, e);
})();
const items = parseScenarios(a1);
if (!items.length) { console.error('A1 里没有解析到 AC-n.m'); process.exit(1); }

// ── 选点 ─────────────────────────────────────
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
let picked;
if (wantAc) {
  picked = items.filter((x) => x.id === wantAc);
  if (!picked.length) { console.error(`闸门里没有 ${wantAc}`); process.exit(1); }
} else {
  const hard = items.filter((x) => !/正常/.test(x.type || ''));
  const pool = hard.length ? hard : items;
  const start = hash(seedStr) % pool.length;
  picked = Array.from({ length: Math.min(n, pool.length) }, (_, k) => pool[(start + k) % pool.length]);
}

// ── 前置核验 ──────────────────────────────────
const normTest = (t) => String(t || '').replace(/[:：]\s*\d+.*$/, '').replace(/^`|`$/g, '').trim();
const evFile = path.join(root, 'docs', `iter-${String(iter).padStart(2, '0')}`, 'evidence.md');
const evTxt = (() => { try { return fs.readFileSync(evFile, 'utf8'); } catch { return ''; } })();
const evOf = (id) => [...evTxt.matchAll(/<!--\s*ev\s+(AC-\d+\.\d+(?:\.\d+)?)\s+(red|green|mutation)\s+([^\s>]+)\s*-->/g)]
  .filter((m) => m[1] === id).map((m) => ({ kind: m[2], at: m[3] }));
const iterHasMutation = /<!--\s*ev\s+AC-\d+\.\d+(?:\.\d+)?\s+mutation\s+[^\s>]+\s*-->/.test(evTxt);

const rows = picked.map((s) => {
  const tp = normTest(s.test);
  const abs = path.join(root, tp);
  const txt = (() => { try { return fs.readFileSync(abs, 'utf8'); } catch { return null; } })();
  const ev = evOf(s.id);
  return {
    ...s,
    tp,
    checks: {
      测试文件: txt !== null,
      有at_mark: Boolean(txt && new RegExp(`@ac\\s+${s.id.replace(/\./g, '\\.')}\\b`).test(txt)),
      有红证据: ev.some((e) => e.kind === 'red'),
      有绿证据: ev.some((e) => e.kind === 'green'),
    },
    redAt: ev.find((e) => e.kind === 'red')?.at || '',
    greenAt: ev.find((e) => e.kind === 'green')?.at || '',
  };
});

// ── 自动变异（可选）：单点翻转 → 跑测试 → 自动还原 ──────────
const impl = await import('../lib/impl-files.mjs').catch(() => import('./impl-files.mjs'));

if (flag('suggest')) {
  for (const r of rows) {
    const { files } = impl.collectImpl(root, r.tp);
    const cands = impl.mutationCandidates(files);
    console.log(`${r.id}（${r.tp}）候选变异点：`);
    if (!cands.length) { console.log('  （没有可自动翻转的点；手动改一处实现再跑）'); continue; }
    for (const c of cands.slice(0, 6)) console.log(`  ${c.file}:${c.line}  ${c.from} → ${c.to}   ${c.snippet}`);
  }
  process.exit(0);
}

const mutateAt = arg('mutate', null);
if (mutateAt) {
  // 格式 file:line；AC 用 --ac 指定（不指定就取抽中的第一条）
  const m = String(mutateAt).match(/^(.+?):(\d+)$/);
  if (!m) { console.error('用法：--mutate <file:line>，例如 --mutate src/use-cases/approve.ts:3'); process.exit(2); }
  const target = m[1];
  const lineNo = Number(m[2]);
  const ac = wantAc || picked[0].id;
  const row = rows.find((r) => r.id === ac);
  if (!row) { console.error(`--ac 与抽中的 AC 对不上（收到 ${ac}）`); process.exit(2); }

  const abs = path.join(root, target);
  const before = fs.readFileSync(abs, 'utf8');
  const cands = impl.candidatesAtLine(before, lineNo);
  if (!cands.length) {
    console.error(`${target}:${lineNo} 没有可自动变异的标记（>= <= > < === !== && || true false，或比较常量）`);
    process.exit(2);
  }
  const pick = Number(arg('pick', '0'));
  if (!Number.isInteger(pick) || pick < 0 || pick >= cands.length) {
    console.error(`--pick 越界；这一行有 ${cands.length} 个候选：`);
    cands.forEach((c, i) => console.error(`  [${i}] ${c.kind}：${c.from} → ${c.to}`));
    process.exit(2);
  }
  if (cands.length > 1) {
    console.log(`这一行有 ${cands.length} 个候选，用第 ${pick} 个：`);
    cands.forEach((c, i) => console.log(`  [${i}] ${c.kind}：${c.from} → ${c.to}`));
  }
  const flipped = impl.applyCandidate(before, lineNo, cands[pick]);
  if (!flipped) { console.error(`${target}:${lineNo} 找不到候选片段「${cands[pick].from}」`); process.exit(2); }

  const cmdTpl = arg('cmd', null);
  if (!cmdTpl) {
    console.error('需要 --cmd，例如 --cmd "npx vitest run {test}"（{test} 会替换成该 AC 的测试文件）');
    process.exit(2);
  }
  const cmd = cmdTpl.replace(/\{test\}/g, `"${row.tp}"`);

  let out = '', status = 0, restored = false;
  try {
    fs.writeFileSync(abs, flipped.text, 'utf8');
    const r = spawnSync(cmd, { shell: true, encoding: 'utf8', cwd: root });
    status = r.status === null ? 1 : r.status;
    out = `${r.stdout || ''}\n${r.stderr || ''}`.trim();
  } finally {
    // 无论跑成什么样都必须还原；还原不回去要大声报错，不能静默
    fs.writeFileSync(abs, before, 'utf8');
    restored = fs.readFileSync(abs, 'utf8') === before;
  }
  if (!restored) { console.error(`✗ 还原失败！${target} 可能已被改坏，请立刻 git checkout -- ${target}`); process.exit(3); }

  const assertionFailed = status !== 0 && /AssertionError|expected|toBe|toEqual|FAIL|✗|Assertion/i.test(out);
  const compileError = status !== 0 && /Cannot find module|SyntaxError|TS\d+|Transform failed/i.test(out);
  // 别把"没变红"一律归因"断言太弱"——实测里真因是实现边界写错、测试输入压根不在边界上。
  // 两种原因都列出来，下一步动作也不同。
  const verdict = status === 0 ? '没变红（可能断言太弱，也可能测试输入不在边界上）'
    : assertionFailed ? '变红（断言失败）'
    : compileError ? '报错但不是断言失败（钝变异，不算数）'
    : '变红（原因未识别）';

  const iso = new Date().toISOString().slice(0, 16);
  const tail = out.split('\n').slice(-40).join('\n').replace(/-->/g, '-- >');
  fs.appendFileSync(evFile, `\n### ${ac} · 变异 ${target}:${lineNo}（${flipped.from} → ${flipped.to}）\n\n` +
    `\`\`\`text\n${tail}\n\`\`\`\n<!-- ev ${ac} mutation ${iso} -->\n`, 'utf8');

  console.log(`变异：${target}:${lineNo}  ${flipped.from} → ${flipped.to}`);
  console.log(`测试：${row.tp}　退出码 ${status}`);
  console.log(`判读：${verdict}`);
  console.log(`已还原：${restored ? '是' : '否'}　证据已追加 mutation 标记（${ac}）`);
  process.exit(verdict.startsWith('变红（断言失败') ? 0 : 1);
}

// ── 出单 ─────────────────────────────────────
// 到秒 + 无空格：同一分钟内连续抽两次不会互相覆盖，文件名也不会带空格
const stamp = new Date().toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '');
const outDir = path.join(root, 'docs', `iter-${String(iter).padStart(2, '0')}`);
const uniq = Math.random().toString(36).slice(2, 6);  // 同秒连抽两次也不抢文件名
const outFile = path.join(outDir, `spot-check-${stamp}-${uniq}.md`);
const lines = [
  `# 抽验单 · 第 ${iter} 轮`, '',
  `- 生成：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
  `- 选点种子：\`${seedStr}\`（同一组同一轮抽到同一条；换人复核可换 seed）`,
  `- 本轮有变异记录：${iterHasMutation ? '是' : '**否（先补 A3 的变异，再来抽验）**'}`, '',
  '## 抽到哪条', '',
  '| AC | 类型 | Then（原文） | 测试文件 | 红证据时间 | 绿证据时间 |',
  '|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.id} | ${r.type || '—'} | ${(r.then || '').replace(/\|/g, '\\|').slice(0, 60)} | \`${r.tp}\` | ${r.redAt || '缺'} | ${r.greenAt || '缺'} |`),
  '', '## 前置核验', '',
];
for (const r of rows) {
  const ok = Object.values(r.checks).every(Boolean);
  lines.push(`- ${r.id}：${ok ? '✓ 可以抽验' : '✗ 先补证据'}（` +
    Object.entries(r.checks).map(([k, v]) => `${k}${v ? '✓' : '✗'}`).join(' / ') + '）');
}
lines.push('', '## 现场三分钟', '',
  '- [ ] **改坏**：在实现里改一行（`>=`→`>`、删一个 `if`、常量改一位）——改哪行由学生自己说，教师看是否改在关键处',
  '- [ ] **看红**：只跑这条 AC 的测试，必须红；把失败输出原文贴进 `evidence.md`，标 `mutation`',
  '- [ ] **还原**：改回去，再跑一次必须绿',
  '- [ ] **签字**：教师确认"红→绿"都真实发生', '',
  '> 判读：改坏后**不变红**，通常是断言太弱（常见：只断言状态码，不断言数据变化）；',
  '> 改坏后**报错但没断言失败**（例如 import 崩了），是钝变异，不算数——换一处再改。', '',
  '教师签字：____________　　日期：__________', '');

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, lines.join('\n'), 'utf8');

const bad = rows.filter((r) => !Object.values(r.checks).every(Boolean));
console.log(`抽验单：${path.relative(root, outFile)}`);
for (const r of rows) {
  console.log(`  ${r.id}（${r.type || '?'}）→ ${r.tp}`);
  if (!Object.values(r.checks).every(Boolean)) {
    console.log(`    ✗ ` + Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k).join('、') + ' 不全');
  }
}
if (!iterHasMutation) console.log('  ⚠ 本轮还没有变异记录（A3 未做）');
process.exit(bad.length ? 1 : 0);
