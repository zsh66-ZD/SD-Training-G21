#!/usr/bin/env node
/** CI 里的开工闸门核验：无论学生用 pi 还是别的 agent，闸门都成立。
 *
 *  为什么做成零依赖单文件：CI 里没有 harness 目录，也不能假设装了什么。
 *  核验逻辑与 lib/gate.mjs 保持一致（下方注释标了对应函数），改一处要同步另一处。
 *
 *  两条红线（任一命中就红，退出码 1）：
 *    R1 某个 gate.md 的批准失效——A 区在 /approve 之后被改过。
 *    R2 src/ 有实质代码，但仓库里一个有效批准的 gate 都没有。
 *
 *  不做"每一轮都必须批准"的检查——CI 不知道当前是第几轮，硬做会误报。
 *  每轮批准状态会打印成表，教师 review PR 时一眼能看出哪轮缺签字。
 *
 *  用法：
 *    node bin/gate-check.mjs                # 检查当前目录
 *    node bin/gate-check.mjs --root <path>  # 指定仓库根
 *    node bin/gate-check.mjs --json         # 机器可读输出
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', process.cwd()));
const asJson = process.argv.includes('--json');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const A_START = /^##\s*A\s*[·．.]?\s*AI\s*起草/m;
const B_START = /^##\s*B\s*[·．.]?\s*学生审核/m;
const APPROVAL_RE = /<!--\s*gate-approval\s+v1\s+h:([0-9a-f]+)\s+t:([^>]+?)\s+by:([^>]+?)\s*-->/i;

/** 对应 lib/gate.mjs 的 aSection / digestA / readApproval */
function digestA(text) {
  const t = String(text || '');
  const a = t.match(A_START), b = t.match(B_START);
  if (!a || !b) return null;
  const sec = t.slice(a.index + a[0].length, b.index).trim();
  return sha(sec.replace(/\s+/g, ' ').trim());
}
function readApproval(text) {
  const m = String(text || '').match(APPROVAL_RE);
  return m ? { hash: m[1], at: m[2].trim(), by: m[3].trim() } : null;
}

/** 找每轮迭代目录下的 gate.md（docs/iter-N/gate.md） */
function gates() {
  const docs = path.join(root, 'docs');
  if (!fs.existsSync(docs)) return [];
  return fs.readdirSync(docs)
    .filter((d) => /^iter-\d+$/.test(d))
    .map((d) => ({ dir: d, iter: Number(d.match(/\d+/)[0]), file: path.join(docs, d, 'gate.md') }))
    .filter((g) => fs.existsSync(g.file))
    .sort((a, b) => a.iter - b.iter);
}

/** src/ 是否有实质代码（排除空文件、纯注释、模板占位）。 */
function hasRealCode() {
  for (const d of ['src', 'app', 'server']) {
    const dir = path.join(root, d);
    if (!fs.existsSync(dir)) continue;
    const walk = (p) => fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => {
      const q = path.join(p, e.name);
      return e.isDirectory() ? walk(q) : [q];
    });
    for (const f of walk(dir)) {
      if (!/\.(ts|tsx|js|jsx|py|java|go|rs)$/i.test(f)) continue;
      const body = fs.readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => !/^\s*(\/\/|\/\*|\*|#|$)/.test(l))
        .join('').trim();
      if (body.length > 12) return true;
    }
  }
  return false;
}

const rows = [];
const red = [];
for (const g of gates()) {
  const text = fs.readFileSync(g.file, 'utf8');
  const d = digestA(text);
  const ap = readApproval(text);
  let status;
  if (!d) status = '结构不全';
  else if (!ap) status = '未签字';
  else if (ap.hash !== d) status = '批准失效';
  else status = '已批准';
  rows.push({ iter: g.iter, status, by: ap?.by || '', at: ap?.at || '' });
  if (status === '批准失效') red.push(`R1 迭代 ${g.iter} 的 A 区在批准后又被改动——请重新审核并由学生重新签字（pi: /approve ${g.iter}；其他 agent: node tools/approve.mjs ${g.iter} --by 名字）`);
}

const code = hasRealCode();
const anyApproved = rows.some((r) => r.status === '已批准');
if (code && !anyApproved) {
  red.push('R2 src/ 已有实质代码，但没有任何一轮闸门获得批准——AI 起草 GWT 后必须由学生签字才能开工（pi: /approve N；其他 agent: node tools/approve.mjs N --by 你的名字）');
}

if (asJson) {
  console.log(JSON.stringify({ ok: red.length === 0, code, rows, red }, null, 2));
} else {
  console.log('开工闸门核验（CI 兜底）');
  console.log('| 迭代 | 状态 | 批准人 | 时间 |');
  console.log('|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.iter} | ${r.status} | ${r.by || '—'} | ${r.at || '—'} |`);
  if (!rows.length) console.log('（没有找到 docs/iter-*/gate.md）');
  console.log(`\nsrc/ 实质代码：${code ? '有' : '无'}　有效批准：${anyApproved ? '有' : '无'}`);
  if (red.length) {
    console.log('\n❌ 未通过：');
    red.forEach((r) => console.log('  - ' + r));
  } else {
    console.log('\n✅ 通过');
  }
}
process.exit(red.length ? 1 : 0);
