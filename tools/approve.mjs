#!/usr/bin/env node
/** 学生签字：任何 agent 都能用的 /approve 等价命令。
 *
 *  pi 里用 `/approve N`（扩展拦得住 AI 自签）；其他 agent 用：
 *    node tools/approve.mjs 2 --by 张三
 *
 *  诚实边界：AI 也能跑这条命令——进程内拦截拿不走，这是换 agent 的代价。
 *  三道补偿：① --by 必须写学生名，教师核签字人；② 提交前钩子和 CI 核验签字是否仍有效；
 *  ③ agent-notes.md 写"我让 agent 做了什么"，与签字人交叉核对。
 *  所以这里签的不是"我发誓没让 AI 代劳"，而是"本轮判据我审过，签字人是我"。
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const iter = Number(process.argv[2]);
const by = arg('by', null);
if (!Number.isInteger(iter) || iter < 1) {
  console.error('用法：node tools/approve.mjs <轮次> --by <你的名字>');
  process.exit(1);
}
if (!by || !by.trim()) {
  console.error('必须写 --by <你的名字>。签字要能追溯到人，不写"学生"。');
  process.exit(1);
}

const root = path.resolve(arg('root', process.cwd()));
// 开发仓库在 harness/bin/，发布包把门禁脚本平铺在 tools/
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

// 同步当前轮次给轨迹 hook（Claude Code / Trae 读它决定写哪个 iter-N.jsonl）
try { fs.writeFileSync(path.join(root, '.trace-iter'), String(iter) + '\n', 'utf8'); } catch { /* 不影响签字 */ }

const r = gate.sign(root, iter, by.trim());
if (!r.ok) {
  console.error(`✗ 签字失败：${r.reason}`);
  if (r.reasons) for (const x of r.reasons) console.error(`  - ${x}`);
  process.exit(1);
}
const file = gate.gatePath(root, iter);
console.log(`✓ 第 ${iter} 轮已签字：${by.trim()}`);
console.log(`  签字绑定当前 A 区摘要；改 A 区任一行，签字自动失效。`);
console.log(`  文件：${path.relative(root, file)}`);
