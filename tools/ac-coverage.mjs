#!/usr/bin/env node
/** ATDD 三点对齐检查：AC ↔ 验收测试 ↔ 红绿/变异证据。
 *
 *  查什么（硬问题，任一不过退出码 1）：
 *    C0 本轮闸门是否已批准（未批准不许开工，也不该有测试）
 *    C1 每条 AC 有没有指到测试文件，文件在不在
 *    C2 该文件里有没有 `@ac AC-n.m` 标记（一条测试可标多条）
 *    C3 该文件里至少有一个测试用例（it / test）
 *    C4 验收测试不许引用领域内部模块：认 from / import() / require() / vi.mock / jest.mock，
 *       并把 `@/`、`~/`、`/` 三种写法归一后再比对（import type 放行）
 *    C5 每条 AC 在 evidence.md 里有红有绿；本轮至少一条变异记录。
 *       做不到可以豁免（`red waived 理由` / `mutation waived 理由`，理由 ≥6 字），豁免会在末尾打印
 *
 *  警告（不挡）：
 *    W1 测试里的 @ac 指向任何闸门都没有的编号（幽灵 AC）
 *    W2 unit 测试不在验收覆盖里（正常，仅提示它们不替代 AC）
 *    W3 tests/unit/ 下的测试文件没有红绿证据（TDD 要求先红后绿；警告不拦，教师可见）
 *    W4 同一条 AC（或 unit 文件）连续 3 次红证据无绿（TDD 熔断线；警告不拦，提示停手诊断）
 *
 *  用法：node bin/ac-coverage.mjs --iter 2 [--root .] [--quiet]
 *  可配置 .atdd.json：{ "forbidden": ["src/domain/", "src/infra/"] }
 */
import fs from 'node:fs';
import path from 'node:path';

// 开发仓库在 harness/bin/，发布包把门禁脚本平铺在 tools/（与 approve.mjs 同一套回退）
let gate;
try {
  gate = await import('../lib/gate.mjs');
} catch {
  try {
    gate = await import('./gate-lib.mjs');
  } catch {
    console.error('找不到门禁库（lib/gate.mjs 或 tools/gate-lib.mjs）。发布包要带上它。');
    process.exit(1);
  }
}
const { gatePath, aSection, parseScenarios, verify } = gate;

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', process.cwd()));
const iter = Number(arg('iter', '0'));
const quiet = process.argv.includes('--quiet');
const say = (...a) => { if (!quiet) console.log(...a); };

const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };

if (!Number.isInteger(iter) || iter < 1) {
  console.error('用法：node bin/ac-coverage.mjs --iter <轮次>');
  process.exit(2);
}

// ── 配置 ─────────────────────────────────────
const defaults = { forbidden: ['src/domain/', 'src/infra/', 'src/db/'] };
let cfg = defaults;
const cfgTxt = read(path.join(root, '.atdd.json'));
if (cfgTxt) {
  try {
    const j = JSON.parse(cfgTxt);
    cfg = { ...defaults, ...j };
  } catch { console.error('⚠ .atdd.json 不是合法 JSON，用默认配置'); }
}
const forbidden = cfg.forbidden.map((p) => p.split(path.sep).join('/'));

// ── C0 批准 ──────────────────────────────────
const hard = [];
const warn = [];
/** 去重：多条 AC 指向同一测试文件时，同一个 import 违规只报一次。 */
const pushHard = (msg) => { if (!hard.includes(msg)) hard.push(msg); };
const gFile = gatePath(root, iter);
const gTxt = read(gFile);
if (!gTxt) {
  console.error(`✗ 找不到本轮闸门：${rel(gFile)}\n  先让 AI 起草 A 区（/gate ${iter}），再让学生签字。`);
  process.exit(1);
}
const v = verify(root, iter);
if (!v.ok) {
  pushHard(`C0 第 ${iter} 轮未批准：${v.reason}——没签字不许写代码和测试`);
}

// ── 解析 A1 ──────────────────────────────────
const a = aSection(gTxt) || '';
const a1 = (() => {
  const s = a.search(/^###[ \t]*A1/m);
  if (s < 0) return '';
  const rest = a.slice(s);
  const e = rest.search(/^###[ \t]*A2/m);
  return e < 0 ? rest : rest.slice(0, e);
})();
const items = parseScenarios(a1);
if (!items.length) hard.push('A1 里没有解析到 AC-n.m——闸门格式可能不对');

// ── 每个 AC 三项检查 ───────────────────────────
const normTestPath = (t) => String(t || '').replace(/[:：]\s*\d+.*$/, '').replace(/^`|`$/g, '').trim();
const acFiles = new Map();
const rows = [];

for (const s of items) {
  const tp = normTestPath(s.test);
  const row = { id: s.id, file: tp || '（未写）', ok: true, notes: [] };
  if (!tp || tp === '待写') {
    pushHard(`C1 ${s.id} 没指到测试文件（闸门「测试」字段为空或写"待写"）`);
    row.ok = false;
    rows.push(row);
    continue;
  }
  acFiles.set(s.id, tp);
  const abs = path.join(root, tp);
  const txt = read(abs);
  if (txt === null) {
    pushHard(`C1 ${s.id} 指向的测试文件不存在：${tp}`);
    row.ok = false;
    rows.push(row);
    continue;
  }
  if (!new RegExp(`@ac\\s+${s.id.replace(/\./g, '\\.')}\\b`).test(txt)) {
    pushHard(`C2 ${tp} 里没有 \`@ac ${s.id}\` 标记——挂了不知道是哪条 AC`);
    row.ok = false;
  }
  if (!/\b(it|test)(\.(only|skip|each))?\s*\(/.test(txt)) {
    pushHard(`C3 ${tp} 里没有测试用例（it/test）`);
    row.ok = false;
  }
  // C4 import 越界（只对验收测试；import type 放行）
  // 认五种写法：from / import() / require() / vi.mock() / jest.mock()。
  // mock 内部模块是"测实现"的头号写法，不认它等于放走一半。
  for (const line of txt.split('\n')) {
    if (/^\s*import\s+type\b/.test(line)) continue;
    const specs = [
      ...[...line.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]),
      ...[...line.matchAll(/(?:vi|jest)\.(?:do)?[mM]ock\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]),
    ];
    for (const spec of specs) {
      // 归一成仓库相对路径的候选：
      // 相对路径直接解析；@/ ~/ 别名按"原样"和"src/ 下"各试一次；/ 开头按仓库根
      let cands = null;
      if (spec.startsWith('.')) {
        cands = [rel(path.resolve(path.dirname(abs), spec))];
      } else if (/^[@~]\//.test(spec)) {
        const rest = spec.replace(/^[@~]\//, '');
        cands = [rest, `src/${rest}`];
      } else if (spec.startsWith('/')) {
        cands = [rel(path.resolve(root, `.${spec}`))];
      }
      if (!cands) continue; // 包依赖不管
      const hit = cands.find((c) => forbidden.some((f) => c.startsWith(f)));
      if (hit) {
        pushHard(`C4 ${tp} 引用了内部模块 ${hit}（写法：\`${spec}\`）——验收测试不许伸手到内部层，走用例入口；只作类型请用 import type`);
        row.ok = false;
      }
    }
  }
  rows.push(row);
}

// ── C5 证据 ──────────────────────────────────
const evFile = path.join(root, 'docs', `iter-${String(iter).padStart(2, '0')}`, 'evidence.md');
const evTxt = read(evFile) || '';
const ev = [...evTxt.matchAll(/<!--\s*ev\s+(AC-\d+\.\d+(?:\.\d+)?)\s+(red|green|mutation)\s+([^\s>]+)\s*-->/g)]
  .map((m) => ({ id: m[1], kind: m[2], at: m[3] }));

// 豁免：不是"没要求"，是"这轮做不到，且写清了为什么"。
// 必须带理由（≥6 字），并会在末尾打印——可见才敢放。
const MIN_WHY = 6;
const waiveRed = new Map();
const waiveBadWhy = [];
for (const m of evTxt.matchAll(/<!--\s*ev\s+(AC-\d+\.\d+(?:\.\d+)?)\s+red\s+waived\s+([\s\S]*?)\s*-->/g)) {
  const why = m[2].replace(/\s+/g, ' ').trim();
  if (why.replace(/\s/g, '').length < MIN_WHY) waiveBadWhy.push(`${m[1]} 的红证据豁免没写清理由（至少 ${MIN_WHY} 字）`);
  else waiveRed.set(m[1], why);
}
let waiveMutation = null;
for (const m of evTxt.matchAll(/<!--\s*ev\s+mutation\s+waived\s+([\s\S]*?)\s*-->/g)) {
  const why = m[1].replace(/\s+/g, ' ').trim();
  if (why.replace(/\s/g, '').length < MIN_WHY) waiveBadWhy.push(`变异豁免没写清理由（至少 ${MIN_WHY} 字）`);
  else waiveMutation = why;
}
for (const b of waiveBadWhy) pushHard(`C5 ${b}`);
const waivers = [];

if (!evTxt) pushHard(`C5 本轮没有 ${rel(evFile)}——红证据与变异记录没落盘`);
for (const s of items) {
  const mine = ev.filter((e) => e.id === s.id);
  if (!mine.some((e) => e.kind === 'red')) {
    if (waiveRed.has(s.id)) waivers.push(`${s.id} 红证据 → ${waiveRed.get(s.id)}`);
    else pushHard(`C5 ${s.id} 没有红证据（先写测试必须看到失败）；确实做不到就写 \`<!-- ev ${s.id} red waived 为什么 -->\``);
  }
  if (!mine.some((e) => e.kind === 'green')) pushHard(`C5 ${s.id} 没有绿证据（实现后要跑过一次）`);
}
if (ev.length && !ev.some((e) => e.kind === 'mutation')) {
  if (waiveMutation) waivers.push(`本轮变异 → ${waiveMutation}`);
  else pushHard('C5 本轮没有变异记录——没有它，"绿"可能只是断言太弱；本轮确实没有可变异点就写 `<!-- ev mutation waived 为什么 -->`');
}

// ── 警告：幽灵 AC / unit 测试 ────────────────────
const allAc = new Set();
const docsDir = path.join(root, 'docs');
if (fs.existsSync(docsDir)) {
  for (const d of fs.readdirSync(docsDir)) {
    if (!/^iter-\d+$/.test(d)) continue;
    const t = read(path.join(docsDir, d, 'gate.md'));
    if (!t) continue;
    const aa = aSection(t) || '';
    const s = aa.search(/^###[ \t]*A1/m);
    if (s < 0) continue;
    const rest = aa.slice(s);
    const e = rest.search(/^###[ \t]*A2/m);
    for (const sc of parseScenarios(e < 0 ? rest : rest.slice(0, e))) allAc.add(sc.id);
  }
}
const scanTests = (dir) => {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...scanTests(p));
    else if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(ent.name)) out.push(p);
  }
  return out;
};
let unitCount = 0;
const unitFiles = [];
for (const f of scanTests(path.join(root, 'tests'))) {
  const t = read(f) || '';
  for (const m of t.matchAll(/@ac\s+(AC-\d+\.\d+(?:\.\d+)?)/g)) {
    if (!allAc.has(m[1])) warn.push(`W1 ${rel(f)} 标了 ${m[1]}，但任何闸门里都没有这条 AC（幽灵编号）`);
  }
  if (/tests[\\/]unit[\\/]/.test(f) && !/@ac\s/.test(t)) {
    unitCount += 1;
    unitFiles.push(path.basename(f));
  }
}
if (unitCount) warn.push(`W2 有 ${unitCount} 个 unit 测试文件没有 @ac——正常，但记住它们不替代验收`);

// W3：unit 测试也要 TDD——有 unit 文件就得有红绿证据。
// 证据标记 <!-- ev unit <文件名> red|green <时间> -->，与 AC 证据分开，不参与 C5 硬检查。
// 只警告不拦：单元测试"不算验收、不评分"（课程取舍），但流程要求先红后绿，教师看得见。
const evUnit = [...evTxt.matchAll(/<!--\s*ev\s+unit\s+(\S+)\s+(red|green)\s+([^\s>]+)\s*-->/g)]
  .map((m) => ({ file: m[1], kind: m[2] }));
for (const name of unitFiles) {
  const hasRed = evUnit.some((e) => e.file === name && e.kind === 'red');
  const hasGreen = evUnit.some((e) => e.file === name && e.kind === 'green');
  if (!hasRed || !hasGreen) {
    const miss = [!hasRed && '红', !hasGreen && '绿'].filter(Boolean).join('/');
    warn.push(`W3 unit 测试 ${name} 缺${miss}证据（TDD 要求先红后绿）——在 evidence.md 补 \`<!-- ev unit ${name} red/green 时间 -->\``);
  }
}

// W4：TDD 熔断线——同一条 AC（或 unit 文件）连续 3 次红证据无绿，提示停手换策略，别空耗 Token。
// 仍只警告不拦：熔断是给模型的流程纪律，机器只把"卡住了"这件事摆到台面上，不判"未做"。
// 按 evidence.md 里的出现顺序计数（与 C5 同源、不增加记录负担）；green 清零，mutation 不影响。
const RED_LIMIT = 3;
const redStreak = new Map();
for (const e of ev) {
  if (e.kind === 'red') redStreak.set(e.id, (redStreak.get(e.id) || 0) + 1);
  else if (e.kind === 'green') redStreak.set(e.id, 0);
}
for (const [id, n] of redStreak) {
  if (n >= RED_LIMIT) {
    warn.push(`W4 ${id} 连续 ${n} 次红证据无绿（熔断线 ${RED_LIMIT}）——停手，做四步诊断（留证→稳定红/最小复现/定位→换策略→举手或标未做），别试第 ${n + 1} 次`);
  }
}
const unitStreak = new Map();
for (const e of evUnit) {
  if (e.kind === 'red') unitStreak.set(e.file, (unitStreak.get(e.file) || 0) + 1);
  else if (e.kind === 'green') unitStreak.set(e.file, 0);
}
for (const [name, n] of unitStreak) {
  if (n >= RED_LIMIT) {
    warn.push(`W4 unit 测试 ${name} 连续 ${n} 次红证据无绿（熔断线 ${RED_LIMIT}）——停手诊断，别继续硬磨`);
  }
}

// ── T4：把轮次写给各 agent 的 hook ──────────────
// 学生可能直接 /tdd 2 而没先 /gate 2；hooks 进程与这里不共享内存，
// 所以用一个 `.trace-iter` 文件当共享变量，避免事件串到旧轮次。
try { fs.writeFileSync(path.join(root, '.trace-iter'), String(iter) + '\n', 'utf8'); } catch { /* 不影响检查 */ }

// ── T2：把"这一轮被检查过"锚进哈希链 ─────────────
// 与测试红绿不同：红绿由 agent 的工具结果自动记（Pi），这里记的是"检查动作"本身。
// 对账时按 cmd 前缀排除，避免把"自检通过"当成"测试变绿"。
try {
  const tr = await import('../lib/trace.mjs').catch(() => import('./trace-lib.mjs'));
  tr.appendTrace(root, iter, {
    who: 'system', kind: 'verify',
    cmd: `ac-coverage --iter ${iter}`,
    result: hard.length ? 'red' : 'green',
    // 豁免也入链：终端打印只有当事人看得到，链上的记录教师能查
    waived: waivers.length,
    ...(waivers.length ? { waiver: waivers.join(' | ').slice(0, 300) } : {}),
  });
} catch { /* 轨迹不是必需：写不进去不影响检查结论 */ }

// ── 输出 ────────────────────────────────────
if (!quiet) {
  const pad = (s, n) => String(s).padEnd(n);
  console.log(`第 ${iter} 轮 · AC 覆盖检查`);
  console.log(`${pad('AC', 10)}${pad('验收测试', 40)}结果`);
  console.log('─'.repeat(66));
  for (const r of rows) console.log(`${pad(r.id, 10)}${pad(r.file, 40)}${r.ok ? '✓' : '✗'}`);
  console.log('');
}
for (const w of [...new Set(warn)]) console.log(`⚠ ${w}`);
if (waivers.length) {
  console.log('⚠ 豁免（可见，教师判）：');
  for (const w of waivers) console.log(`  - ${w}`);
  console.log('');
}
if (hard.length) {
  for (const h of hard) console.log(`✗ ${h}`);
  console.log(`\n${hard.length} 个硬问题。修完再跑一次。`);
  process.exit(1);
}
console.log(`✓ 第 ${iter} 轮全过：${items.length} 条 AC 都有测试、红绿证据齐、本轮有变异记录${waivers.length ? `（含 ${waivers.length} 项豁免，见上）` : ''}`);
