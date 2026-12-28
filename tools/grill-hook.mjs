#!/usr/bin/env node
/** 通用 hook：Claude Code / Trae 自动记录盘问（grill），与 Pi 扩展同一套格式与哈希链。
 *
 *  采集的两半：
 *    UserPromptSubmit → 学生的回答（prompt 字段）
 *    Stop             → agent 的问题（last_assistant_message / prompt 字段）
 *  触发开关：会话里出现过带 `<!-- grill-phase: topic|needs -->` 的提示词（斜杠命令自带）。
 *  没出现过就不记——普通 coding 对话不会被误收进盘问记录。
 *
 *  与 Pi 扩展的差别（诚实）：
 *    ① hook 拿不到"工具调用中的消息"，只记最终可见文本——对盘问刚好够；
 *    ② 收束（③ 判定 / 被推翻的假设 / 未决）不由 hook 写——那是判断，由人填；
 *    ③ 状态存在 .grill-hook.json（当前阶段、轮次、链头），随仓库走但可删。
 *
 *  hook 失败静默、退出码恒 0，不打断 agent。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const pad = (n) => String(n).padStart(2, '0');
const stamp = () => {
  const d = new Date(), p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
// 只删"独占一行"的标记——那是提示词注入那行，不是对话内容。
// 句中引用（"内部标记示例：`<!-- grill-phase: needs -->`"）必须原样保留：
// 记录是学情证据，静默改写 agent 说过的话 = 证据失真。
const stripMarker = (t) => String(t || '')
  .split('\n')
  .filter((line) => !/^[ \t]*<!--\s*grill-phase:[^>]*-->[ \t]*$/.test(line))
  .join('\n')
  .trim();
const phaseOf = (t) => {
  const m = String(t || '').match(/<!--\s*grill-phase:\s*(topic|needs|grill)\s*-->/i);
  return m ? (m[1].toLowerCase() === 'topic' ? 'topic' : 'grill') : null;
};

const root = process.cwd();
const stateFile = path.join(root, '.grill-hook.json');
const cfgFile = path.join(root, '.grill.json');

let raw = '';
try {
  for await (const chunk of process.stdin) raw += chunk;
  const data = JSON.parse(raw || '{}');
  const event = data.hook_event_name || data.event || '';
  const prompt = data.prompt || data.user_input || '';
  const answer = data.last_assistant_message || '';

  // 1) 开录：只认【学生提交】里【独占一行】的阶段标记。
  //    ① 事件必须是 UserPromptSubmit：真实会话里 agent 讨论扩展时会引用这段文字，
  //       那是 Stop 事件，不是阶段切换（旧逻辑照开，把已记的盘问覆盖成 1 条）。
  //    ② 标记必须独占一行：提示词文件是 `---\nfrontmatter\n---\n<!-- grill-phase -->`，
  //       标记前面可能有 frontmatter，所以不能要求"字符串开头"；但也不能认句中的引用
  //       （"这段什么意思：<!-- grill-phase: needs --> 是切换吗？"）。
  const head = String(prompt).slice(0, 800);
  const p = event === 'UserPromptSubmit' && /^[ \t]*<!--\s*grill-phase:/m.test(head)
    ? phaseOf(head) : null;
  if (p) {
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch { /* 没有配置就用默认 */ }
    const group = String(cfg.group || path.basename(root).match(/(?:group[-_]?|第)\s*(\d+)/i)?.[1] || '00');
    const dir = path.join(root, 'docs', 'grill');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `group-${pad(group)}-${p}-hook.md`);
    // 已有记录 → 续接，不覆盖（重发提示词 / 换会话继续都走这里）
    if (fs.existsSync(file) && fs.existsSync(stateFile)) {
      const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (st.file === file) process.exit(0);
    }
    const head = [
      `# 盘问记录 · 第 ${group} 组 · ${p === 'topic' ? '选题收敛' : '需求盘问'}`, '',
      '- 记录方式：通用 hook 自动落盘（Claude Code / Trae；可信度同 Pi 扩展，收束需人工填）',
      `- 开始时间：${stamp()}`,
      `- 模型：${data.model || '（未记录）'}`,
      '- 防篡改：每轮末尾 `<!-- h:… -->` 串成哈希链，改任一行后续全对不上', '',
    ].join('\n');
    const seed = sha(head);
    fs.writeFileSync(file, `${head}<!-- seed: ${seed} -->\n\n## ② 对话\n\n`, 'utf8');
    fs.writeFileSync(stateFile, JSON.stringify({ phase: p, group, file, chain: seed, round: 0 }), 'utf8');
    process.exit(0);
  }

  // 2) 没开录 → 不记
  if (!fs.existsSync(stateFile)) process.exit(0);
  const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));

  // 3) 学生答 → round+1；agent 问 → 挂在同轮
  let role = null, text = null;
  if (event === 'UserPromptSubmit' && prompt) { role = 'student'; text = stripMarker(prompt); }
  else if (event === 'Stop' && answer) { role = 'assistant'; text = stripMarker(answer); }
  if (!role || !text) process.exit(0);

  const round = role === 'student' ? st.round + 1 : st.round;
  const ts = stamp();
  const h = sha(`${st.chain}|${round}|${role}|${text}|${ts}`);
  const block = [
    `### 第 ${round} 轮 · ${role === 'student' ? '学生' : '助手'}`, '', text, '',
    `<!-- h: ${h} t: ${ts} -->`, '',
  ].join('\n');
  fs.appendFileSync(st.file, block, 'utf8');
  fs.writeFileSync(stateFile, JSON.stringify({ ...st, chain: h, round }), 'utf8');
} catch {
  // 静默失败
}
process.exit(0);
