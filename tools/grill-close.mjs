#!/usr/bin/env node
/** 给 hook 自动记的盘问记录收尾：写 ③ 收束 + meta，让 grill:report 能正常汇总。
 *
 *  为什么不让 hook 自动做：判定 / 被推翻的假设 / 未决是**判断**，
 *  必须由学生自己填——这三栏空着恰恰是"这轮只是互相确认"的证据。
 *
 *  用法：
 *    node tools/grill-close.mjs --verdict 有条件通过 --reason "数量上限答不出来" \
 *      --refuted "本以为归还即释放名额，问完发现仍占额度" --open "重试幂等未定：会重复记录"
 *  （--refuted / --open 可多次给）
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const all = (n) => {
  const out = [];
  for (let i = 0; i < process.argv.length; i++) if (process.argv[i] === `--${n}`) out.push(process.argv[i + 1]);
  return out.filter(Boolean);
};
const root = path.resolve(arg('root', process.cwd()));
const stateFile = path.join(root, '.grill-hook.json');
if (!fs.existsSync(stateFile)) {
  console.error('找不到 .grill-hook.json——本仓库没有进行中的 hook 盘问记录');
  process.exit(1);
}
const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
if (!fs.existsSync(st.file)) {
  console.error(`记录文件不存在：${st.file}`);
  process.exit(1);
}
const verdict = arg('verdict', '（未收束）');
const reason = arg('reason', '');
const refuted = all('refuted');
const open = all('open');

const txt = fs.readFileSync(st.file, 'utf8');
const rounds = (txt.match(/^### 第 \d+ 轮 · 学生$/gm) || []).length;
const strip = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/^###.*$/gm, '').replace(/\s/g, '').length;
const studentChars = [...txt.matchAll(/### 第 \d+ 轮 · 学生\n\n([\s\S]*?)\n\n<!--/g)].reduce((s, m) => s + strip(m[1]), 0);
const aiChars = [...txt.matchAll(/### 第 \d+ 轮 · 助手\n\n([\s\S]*?)\n\n<!--/g)].reduce((s, m) => s + strip(m[1]), 0);

const meta = {
  phase: st.phase, group: st.group, verdict, rounds, studentChars, aiChars,
  open: open.length, decisions: 0, refuted: refuted.length, manual: false,
  source: 'grill-hook', chain: st.chain, endedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
};
const lines = ['', '## ③ 收束', '', `**判定：${verdict}**`, ''];
if (reason) lines.push(`依据：${reason}`, '');
lines.push('### 被推翻的假设', '', refuted.length ? refuted.map((x) => `- ${x}`).join('\n') : '（空——这轮可能只是互相确认）', '');
lines.push('### 未决', '', open.length ? open.map((x, i) => `${i + 1}. ${x}`).join('\n') : '（无）', '');
lines.push('', `<!-- grill-meta ${JSON.stringify(meta)} -->`, '');
fs.appendFileSync(st.file, lines.join('\n'), 'utf8');
fs.unlinkSync(stateFile);
console.log(`✓ 已收束：${path.relative(root, st.file)}（${rounds} 轮，判定 ${verdict}）`);
