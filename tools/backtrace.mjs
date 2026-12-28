#!/usr/bin/env node
/** 反溯：从实现推出实际行为，与 AC 的 Then 对照。
 *
 *  **分层，先脚本后模型**：
 *    第一层（默认，0 token）：脚本从代码机械抽事实——分支 / 拒绝路径 / 边界 / 副作用 /
 *      判据关键词是否出现。正则能看出来的，一律不花 token。
 *    第二层（--ask，按需）：只把**脚本读不懂的点**（动态取属性、间接调用、条件缺失）连同
 *      该处前后 8 行一起交给模型，问一句话。一个存疑点一个包，token 按"片段"算而非"文件"。
 *    语义层（--judge，ATDD 对照的核心步骤）：把每条 AC 的 Then 按分号切成子句，连同事实清单
 *      交给模型逐子句判"覆盖 / 多出 / 缺失 / 无法判断"；判定必须给 file:line。
 *    --full 保留"整文件喂模型"的老路，带成本提示，只在存疑太多、脚本明显不够用时用。
 *
 *  隔离：`--cmd` 为每条（或每点）起一个**独立进程**——进程隔离=上下文隔离，
 *  避免模型复述自己写代码时的记忆，也不依赖任何 agent 的会话 API。
 *
 *  用法：
 *    node tools/backtrace.mjs --iter 2                    # 抽事实（不花 token）
 *    node tools/backtrace.mjs --iter 2 --check             # 弱比对（0 token）
 *    node tools/backtrace.mjs --iter 2 --ask               # 生成小块追问包
 *    node tools/backtrace.mjs --iter 2 --ask --cmd "agent --in {askFile} --out {outFile}"
 *    node tools/backtrace.mjs --iter 2 --judge             # GWT 语义对照：生成逐子句任务包
 *    node tools/backtrace.mjs --iter 2 --judge --cmd "agent --in {judgeFile} --out {outFile}"
 *    node tools/backtrace.mjs --iter 2 --full [--cmd "...{promptFile}...{outFile}"]
 *
 *  前置缺失硬失败（默认）：任一 AC 的定位测试文件读不到、或它没 import 到 src/ 下的实现，
 *    直接退出 1，不产出"0 条事实"的假通过。仅调试/空轮次用 `--allow-missing` 显式跳过；
 *    跳过的facts.md 会标注"不可作为验收证据"。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const flag = (n) => process.argv.includes(`--${n}`);
const root = path.resolve(arg('root', process.cwd()));
const iter = Number(arg('iter', '0'));

let gate;
try { gate = await import('../lib/gate.mjs'); }
catch {
  try { gate = await import('./gate-lib.mjs'); }
  catch { console.error('找不到门禁库'); process.exit(1); }
}
let impl;
try { impl = await import('../lib/impl-files.mjs'); }
catch {
  try { impl = await import('./impl-files.mjs'); }
  catch { console.error('找不到实现定位模块（lib/impl-files.mjs 或 tools/impl-files.mjs）'); process.exit(1); }
}
const { gatePath, aSection, parseScenarios } = gate;

if (!Number.isInteger(iter) || iter < 1) {
  console.error('用法：node tools/backtrace.mjs --iter <轮次> [--check|--ask|--judge|--full] [--allow-missing]');
  process.exit(2);
}
const gTxt = (() => { try { return fs.readFileSync(gatePath(root, iter), 'utf8'); } catch { return null; } })();
if (!gTxt) { console.error('找不到本轮闸门'); process.exit(1); }

const a = aSection(gTxt) || '';
const a1 = (() => {
  const s = a.search(/^###[ \t]*A1/m);
  if (s < 0) return '';
  const rest = a.slice(s);
  const e = rest.search(/^###[ \t]*A2/m);
  return e < 0 ? rest : rest.slice(0, e);
})();
let items = parseScenarios(a1);
const only = arg('ac', null);
if (only) items = items.filter((x) => x.id === only);
if (!items.length) { console.error('没有可反溯的 AC'); process.exit(1); }

const dir = path.join(root, 'docs', `iter-${String(iter).padStart(2, '0')}`, 'backtrace');
fs.mkdirSync(dir, { recursive: true });
const normTest = (t) => String(t || '').replace(/[:：]\s*\d+.*$/, '').replace(/^`|`$/g, '').trim();

/** Then 按分号切成子句：语义判断的单位越小，模型越不容易含糊带过，输出也越短。 */
/** 从模型输出里读 GWT 对照表；只认表行，不认散文。 */
const parseJudge = (txt) => {
  const rows = [...String(txt || '').matchAll(/^\|\s*([^|]{1,120}?)\s*\|\s*([^|]{1,80}?)\s*\|\s*(覆盖|多出|缺失|无法判断)\s*\|\s*([^|]{0,80}?)\s*\|/gm)]
    .map((m) => ({ clause: m[1], where: m[2], verdict: m[3], note: m[4] }));
  const conclusion = (String(txt || '').match(/^结论[:：]\s*(.+)$/m) || [])[1] || '';
  return { rows, conclusion: conclusion.trim() };
};

const clausesOf = (then) => {
  const parts = String(then || '').split(/[；;]/).map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts : [String(then || '').trim()].filter(Boolean);
};

// ── 第一层：机械抽事实 ──────────────────────────
const RULES = [
  { kind: '分支', re: /(?:^|[^\w])(?:if|else\s+if)\s*\(([^)]{0,120})\)/ },
  { kind: '分支', re: /(?:^|[^\w])case\s+([^:]{0,60}):/ },
  { kind: '分支', re: /[\w.$]+\s*[!=]==?\s*[\w'"`.-]{1,40}\s*\?/ },
  { kind: '拒绝', re: /throw\s+new\s+[\w.]*Error\s*\(\s*['"`]([^'"`]{0,90})/ },
  { kind: '拒绝', re: /status(?:Code)?\s*[:(]\s*(\d{3})/ },
  { kind: '拒绝', re: /\breturn\s+(null|false|undefined)\b/ },
  { kind: '边界', re: /(?:>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)/ },
  { kind: '行为', re: /\b(status|state|ok|error|code)\s*:\s*['"`]?([\w-]{2,20})/ },
  { kind: '副作用', re: /\b(?:await\s+)?(?:repo|db|prisma|knex|sql|fs|fetch|axios|request)\s*[.(]/ },
];

const cache = new Map();

const scanOne = (s) => {
  const tp = normTest(s.test);
  const { files, note } = impl.collectImpl(root, tp);
  // 前置缺失：测试文件读不到、或测试里 import 的实现不在 src/ 下。
  // 这两种情况抽不出任何事实，若不硬失败，学生会误把"0 条缺口"当成"反溯通过"。
  const missing = files.length === 0
    ? { test: tp, why: note || '测试文件没有 import 到 src/ 下的实现' }
    : null;
  files.forEach((f) => cache.set(f.rel, f.body));

  const facts = [];
  const seen = new Set();
  for (const f of files) {
    f.body.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const r of RULES) {
        if (!r.re.test(line)) continue;
        const key = `${f.rel}:${i + 1}:${r.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        facts.push({ kind: r.kind, file: f.rel, line: i + 1, text: line.trim().slice(0, 110) });
      }
    });
  }

  // 返回里出现负向字面量（rejected/error/denied…）也算一条拒绝路径——
  // 否则"用返回表示拒绝"的写法会被误报成"没有拒绝判断"
  for (const f of facts.filter((x) => x.kind === '行为')) {
    if (/rejected|error|fail|denied|invalid|forbidden|unauthori/i.test(f.text)) {
      const k = `${f.file}:${f.line}:拒绝`;
      if (!seen.has(k)) { seen.add(k); facts.push({ ...f, kind: '拒绝' }); }
    }
  }

  const all = files.map((f) => f.body).join('\n');
  const keys = [...new Set((s.then || '').match(/\b\d{2,3}\b|"[^"]{2,}"|「[^」]{2,}」/g) || [])]
    .map((k) => k.replace(/["「」]/g, ''));

  const doubts = [];
  for (const f of files) {
    f.body.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (/\[\s*[a-zA-Z_$][\w$]*\s*\]/.test(line) && !/\[\s*['"]/.test(line)) {
        doubts.push({ why: '动态取属性：脚本看不出取的是哪个分支', file: f.rel, line: i + 1 });
      } else if (/(?:\?\.|this\.|ctx\.|deps\.)\w+\s*\(/.test(line)) {
        doubts.push({ why: '间接调用：被调函数可能不在给定的文件里', file: f.rel, line: i + 1 });
      }
    });
  }
  for (const k of keys) if (!all.includes(k)) doubts.push({ why: `判据里的"${k}"在实现里没出现`, file: '', line: 0 });

  // off-by-one 最常见：Given 说"已借 2 台"，实现却写 count > 2（等于 2 时不拒绝）
  const givenNums = [...new Set((s.given || '').match(/\b\d{1,3}\b/g) || [])];
  for (const n of givenNums) {
    const re = new RegExp(`(>=|<=|>|<)\\s*${n}\\b`);
    for (const f of files) {
      f.body.split('\n').forEach((line, i) => {
        const m = line.match(re);
        if (m) doubts.push({ why: `判据 Given 提到 ${n}，实现用 \`${m[1]} ${n}\` 比较——临界值含不含？（off-by-one 常在这里）`, file: f.rel, line: i + 1 });
      });
    }
  }
  if (/异常|边界|分支/.test(s.type || '') && !facts.some((x) => x.kind === '拒绝' || x.kind === '边界')) {
    doubts.push({ why: '本 AC 是异常/边界类，但实现里没抽到拒绝或边界判断', file: '', line: 0 });
  }

  return { s, tp, files, facts, keys, doubts: doubts.slice(0, 8), note, missing };
};

const snippet = (file, line, span = 8) => {
  const body = cache.get(file);
  if (!body) return '';
  const lines = body.split('\n');
  const from = Math.max(1, line - span), to = Math.min(lines.length, line + span);
  return lines.slice(from - 1, to).map((l, i) => `${from + i}: ${l}`).join('\n');
};

const renderFacts = (p) => {
  const by = (k) => p.facts.filter((f) => f.kind === k);
  const list = (arr) => (arr.length ? arr.map((f) => `- ${f.text}（${f.file}:${f.line}）`).join('\n') : '- 未见');
  return [
    `# ${p.s.id} 事实清单（脚本抽取，0 token）`, '',
    p.missing ? `> ⚠ 前置缺失：${p.missing.why}。本清单不可作为验收证据。` : '',
    p.missing ? '' : '',
    `- 测试：${p.tp}`,
    `- 实现：${p.files.map((f) => `${f.rel}（${f.lines} 行）`).join('、') || `未找到${p.note ? `：${p.note}` : ''}`}`,
    `- Given：${p.s.given || '（空）'}`, `- When：${p.s.when || '（空）'}`, `- Then：${p.s.then || '（空）'}`, '',
    '## 分支', '', list(by('分支')), '',
    '## 拒绝路径 / 返回', '', list([...by('拒绝'), ...by('行为')]), '',
    '## 边界', '', list(by('边界')), '',
    '## 副作用', '', list(by('副作用')), '',
    '## 脚本读不懂的点', '',
    p.doubts.length ? p.doubts.map((d) => `- ${d.why}${d.file ? `（${d.file}:${d.line}）` : ''}`).join('\n') : '- 无', '',
    '> 本清单**没有经过语义理解**：它只说"代码里有哪些形式的判断与返回"，',
    '> 不说"这些判断是否对应判据"。后者交给 `--ask` 或人。', '',
  ].join('\n');
};

const payload = items.map((s) => {
  const p = scanOne(s);
  fs.writeFileSync(path.join(dir, `${s.id}.facts.md`), renderFacts(p), 'utf8');
  return p;
});

// 前置缺失硬失败：默认任何一条 AC 定位不到实现就退出 1，不留"0 条事实=通过"的错觉。
// --allow-missing 仅供调试/空轮次，显式放弃这道检查。
const missingList = payload.filter((p) => p.missing);
if (missingList.length && !flag('allow-missing')) {
  console.error('反溯前置缺失——实现文件定位不到，拒绝给出"0 条缺口"的假通过：');
  for (const p of missingList) {
    console.error(`  ✗ ${p.s.id}：测试 ${p.tp} → ${p.missing.why}`);
  }
  console.error('修复：确认每条 AC 的「测试」指向真实测试文件，且该测试 import 了 src/ 下的实现。');
  console.error('（调试/空轮次才用 --allow-missing 跳过；跳过后的结果不可作为验收证据。）');
  process.exit(1);
}

if (!flag('ask') && !flag('judge') && !flag('full') && !flag('check')) {
  for (const p of payload) {
    console.log(`✓ ${p.s.id}：事实 ${p.facts.length} 条 / 存疑 ${p.doubts.length} 处 → ${path.relative(root, path.join(dir, `${p.s.id}.facts.md`))}`);
  }
  const total = payload.reduce((n, p) => n + p.doubts.length, 0);
  console.log(`\n合计 ${payload.length} 条 AC / 存疑 ${total} 处。`);
  console.log(total
    ? '下一步：`--ask` 生成小块追问包（只送存疑片段）；也可以直接看 facts.md 自己判。'
    : '脚本已经抽全，不需要花 token——直接看 facts.md 对照 Then。');
  process.exit(0);
}

// ── 弱比对 ──────────────────────────────────
if (flag('check')) {
  let bad = 0;
  for (const p of payload) {
    const res = (() => { try { return fs.readFileSync(path.join(dir, `${p.s.id}.result.md`), 'utf8'); } catch { return ''; } })();
    const all = p.files.map((f) => f.body).join('\n');
    const keyMiss = p.keys.filter((k) => !all.includes(k) && !res.includes(k));
    const needBranch = /异常|边界|分支/.test(p.s.type || '');
    const hasBranch = p.facts.some((f) => f.kind === '拒绝' || f.kind === '边界');
    const issues = [];
    if (!p.files.length) issues.push('没找到实现文件');
    if (keyMiss.length) issues.push(`Then 的关键值未出现：${keyMiss.join('、')}`);
    if (needBranch && !hasBranch) issues.push('异常/边界类判据，实现里没抽到拒绝或边界');
    if (res && !/\.(ts|tsx|js|mjs)\s*:\s*\d+/.test(res)) issues.push('模型结果里没有 file:line');

    // 有判定表就按表读：这是唯一"语义层"的产物，也是教师真正要看的东西
    const j = parseJudge(res);
    if (res.trim() && !j.rows.length) issues.push('结果里没有 GWT 对照表（格式不合规）');
    const miss = j.rows.filter((r) => r.verdict === '缺失');
    const unknown = j.rows.filter((r) => r.verdict === '无法判断');
    const extra = j.rows.filter((r) => r.verdict === '多出');
    if (miss.length) issues.push(`判定"缺失"${miss.length} 条：${miss.map((r) => r.clause.slice(0, 20)).join('、')}`);
    if (extra.length) issues.push(`判定"多出"${extra.length} 条（实现有判据外行为）`);
    if (unknown.length) issues.push(`"无法判断"${unknown.length} 条（清单不足，需人看）`);
    if (j.rows.length) {
      const need = clausesOf(p.s.then).length;
      if (j.rows.length < need) issues.push(`子句 ${need} 条但只判了 ${j.rows.length} 条`);
    }
    if (issues.length) bad += 1;
    console.log(`${issues.length ? '⚠' : '✓'} ${p.s.id}：${issues.length ? issues.join('；') : '无机械缺口'}`);
  }
  console.log(`\n${payload.length - bad}/${payload.length} 条无机械缺口（不等于"实现正确"——只说明没有可机械发现的缺口）`);
  process.exit(0);
}

// ── 第二层：只对存疑点发问 ──────────────────────
if (flag('ask')) {
  const asks = [];
  for (const p of payload) {
    if (!p.doubts.length) continue;
    const parts = [
      `# 追问 · ${p.s.id}`, '',
      '> 只回答下面的问题，只看给出的片段。不要推测未给出的代码，不要评价整体质量。', '',
      `判据：Given ${p.s.given || '（空）'}；When ${p.s.when || '（空）'}；Then ${p.s.then || '（空）'}`, '',
      '## 问题', ...p.doubts.map((d, i) => `${i + 1}. ${d.why}${d.file ? `（${d.file}:${d.line}）` : ''}`), '',
      '## 片段', '',
    ];
    for (const d of p.doubts) if (d.file) parts.push(`### ${d.file}:${d.line}`, '', '```ts', snippet(d.file, d.line), '```', '');
    // 没有行号的存疑点（如"关键词未出现"）没法给片段，就给已抽到的事实——
    // 否则模型面对一个空片段，只能瞎猜
    if (p.doubts.some((d) => !d.file)) {
      parts.push('## 已抽到的事实（供判断"是不是换了写法"）', '',
        p.facts.length ? p.facts.map((f) => `- [${f.kind}] ${f.text}（${f.file}:${f.line}）`).join('\n') : '- 无', '');
    }
    parts.push('## 回答格式', '', '按题号一行一句；每题必须给 `file:line`；看不到就写"片段里没有"。', '');
    const f = path.join(dir, `${p.s.id}.ask.md`);
    fs.writeFileSync(f, parts.join('\n'), 'utf8');
    asks.push({ id: p.s.id, ask: path.relative(root, f), n: p.doubts.length });
  }
  for (const x of asks) console.log(`✓ ${x.id}：${x.n} 个存疑点 → ${x.ask}`);
  if (!asks.length) console.log('没有存疑点——脚本抽的事实已经够用，不需要花 token');
  const cmd = arg('cmd', null);
  if (cmd) {
    let failed = 0;
    for (const x of asks) {
      const out = path.join(dir, `${x.id}.result.md`);
      const c = cmd.replace(/\{askFile\}/g, `"${path.join(root, x.ask)}"`).replace(/\{outFile\}/g, `"${out}"`);
      const r = spawnSync(c, { shell: true, encoding: 'utf8' });
      if (r.status !== 0 || !fs.existsSync(out)) { failed += 1; console.log(`✗ ${x.id}：${r.status !== 0 ? `退出码 ${r.status}` : '无结果文件'}`); }
      else console.log(`✓ ${x.id} → ${path.relative(root, out)}`);
    }
    process.exit(failed ? 1 : 0);
  }
  process.exit(0);
}

// ── 第四层：语义判定（只有这一层必须是模型） ──────────
// 输入只有"判据 + 事实清单（几十行）+ 存疑回答"，不是整份代码——
// 所以贵的是判断，不是阅读。
if (flag('judge')) {
  const jobs = [];
  for (const p of payload) {
    const cls = clausesOf(p.s.then);
    const ans = (() => { try { return fs.readFileSync(path.join(dir, `${p.s.id}.result.md`), 'utf8'); } catch { return ''; } })();
    const parts = [
      `# GWT 对照 · ${p.s.id}`, '',
      '> 你的输入只有"判据"和"代码事实清单"。**只依据清单判断，不要凭常识补全。**',
      '> 清单里没有证据的，一律写"无法判断"——写"无法判断"是正确回答，不算失败。', '',
      '## 判据', '',
      `- **Given**：${p.s.given || '（空）'}`,
      `- **When**：${p.s.when || '（空）'}`,
      `- **Then**：${p.s.then || '（空）'}`, '',
      '## Then 的子句（逐条判，不要合并）', '',
      ...cls.map((c, i) => `${i + 1}. ${c}`), '',
      '## 代码事实清单（脚本抽取，带行号）', '',
      p.facts.length ? p.facts.map((f) => `- [${f.kind}] ${f.text}（${f.file}:${f.line}）`).join('\n') : '- 无',
      '',
    ];
    if (p.doubts.length) parts.push('## 脚本读不懂的点', '', p.doubts.map((d) => `- ${d.why}${d.file ? `（${d.file}:${d.line}）` : ''}`).join('\n'), '');
    if (ans.trim()) parts.push('## 存疑点的追问回答（模型上一轮）', '', ans.trim(), '');
    parts.push('## 输出格式（严格）', '',
      '只输出一张表，一行一个子句，最后一行给结论：', '',
      '| Then 子句 | 代码证据 | 判定 | 说明 |',
      '|---|---|---|---|',
      '| （照抄子句原文） | file:line 或"清单内无" | 覆盖 / 多出 / 缺失 / 无法判断 | 一句话 |', '',
      '结论：一致 / 有缺口（写明哪几条）/ 无法判断', '',
      '判定含义：**覆盖**=清单里有对应证据；**多出**=实现有清单外行为与判据无关但有影响；',
      '**缺失**=判据要求但清单里找不到；**无法判断**=清单不足以判断（不是"看起来应该没问题"）。', '');
    const f = path.join(dir, `${p.s.id}.judge.md`);
    fs.writeFileSync(f, parts.join('\n'), 'utf8');
    jobs.push({ id: p.s.id, file: path.relative(root, f), clauses: cls.length });
  }
  for (const j of jobs) console.log(`✓ ${j.id}：${j.clauses} 个子句 → ${j.file}`);
  const cmd = arg('cmd', null);
  if (!cmd) {
    console.log('\n给模型跑（每条 AC 一个独立进程，上下文隔离）：');
    console.log('  --judge --cmd "agent --in {judgeFile} --out {outFile}"');
    process.exit(0);
  }
  let failed = 0;
  for (const j of jobs) {
    const out = path.join(dir, `${j.id}.result.md`);
    const c = cmd.replace(/\{judgeFile\}/g, `"${path.join(root, j.file)}"`).replace(/\{outFile\}/g, `"${out}"`);
    const r = spawnSync(c, { shell: true, encoding: 'utf8' });
    if (r.status !== 0 || !fs.existsSync(out)) { failed += 1; console.log(`✗ ${j.id}：${r.status !== 0 ? `退出码 ${r.status}` : '无结果文件'}`); }
    else console.log(`✓ ${j.id} → ${path.relative(root, out)}`);
  }
  process.exit(failed ? 1 : 0);
}

// ── 老路：整文件喂模型 ─────────────────────────
console.log(`\n⚠ --full 会把整份实现喂给模型（本次约 ${payload.reduce((n, p) => n + p.files.reduce((m, f) => m + f.lines, 0), 0)} 行）。`);
console.log('  先看 *.facts.md；只有存疑太多、脚本明显不够用时才用这条。');
for (const p of payload) {
  const parts = [`# 反溯 · ${p.s.id}`, '', '> 只读给出的文件，不回忆先前对话。产出事实清单，不做评价。', '',
    `判据：Given ${p.s.given || '（空）'}；When ${p.s.when || '（空）'}；Then ${p.s.then || '（空）'}`, ''];
  for (const f of p.files) parts.push(`### ${f.rel}`, '', '```ts', f.body, '```', '');
  const pf = path.join(dir, `${p.s.id}.full.md`);
  fs.writeFileSync(pf, parts.join('\n'), 'utf8');
  console.log(`✓ ${p.s.id} → ${path.relative(root, pf)}`);
}
const cmd = arg('cmd', null);
if (cmd) {
  let failed = 0;
  for (const p of payload) {
    const out = path.join(dir, `${p.s.id}.result.md`);
    const c = cmd.replace(/\{promptFile\}/g, `"${path.join(dir, `${p.s.id}.full.md`)}"`).replace(/\{outFile\}/g, `"${out}"`);
    const r = spawnSync(c, { shell: true, encoding: 'utf8' });
    if (r.status !== 0 || !fs.existsSync(out)) failed += 1;
  }
  process.exit(failed ? 1 : 0);
}
process.exit(0);
