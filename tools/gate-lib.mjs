import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** 开工闸门：AI 起草 GWT → 学生逐条审核 → 学生签字 → AI 才准写 src/。
 *
 *  设计要点（三条，缺一不可）：
 *  1. **批准绑定内容**：批准行里存 A 区（AI 起草区）的摘要。改 A 区任一行，摘要对不上，批准自动失效。
 *  2. **批准只能由人签**：pi 里是 `/approve`（扩展拦得住 AI 自签）；其他 agent 用 `bin/approve.mjs --by 名字`。
 *     后者 AI 也能跑——这是换 agent 的代价，靠 by 字段 + 提交前钩子 + CI + agent-notes 交叉核对补偿。
 *     AI 若在 write/edit 里塞一行假的批准，pi 扩展会剥掉它（见 index.ts 的 tool_call 钩子）。
 *  3. **门禁只拦代码区**：写 docs/ 不拦（要写草案和批注），写 src/ 才拦。
 *
 *  为什么不做"AI 自己判 GWT 合格就放行"：那等于让被审的人自己签字。
 */

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

/** A/B 区的分隔：靠模板里的二级标题。用正则而非硬编码行号，允许学生改排版。 */
const A_START = /^##\s*A\s*[·．.]?\s*AI\s*起草/m;
const B_START = /^##\s*B\s*[·．.]?\s*学生审核/m;
const APPROVAL_RE = /<!--\s*gate-approval\s+v1\s+h:([0-9a-f]+)\s+t:([^>]+?)\s+by:([^>]+?)\s*-->/i;

export function gatePath(root, iter) {
  return path.join(root, 'docs', `iter-${String(iter).padStart(2, '0')}`, 'gate.md');
}

/** 从路径里取轮次：docs/iter-3/gate.md → 3；取不到返回 null。 */
export function iterFromPath(file) {
  const m = String(file).replace(/\\/g, '/').match(/docs\/iter-(\d+)\//);
  return m ? Number(m[1]) : null;
}

/** 切出 A 区正文（从 A 标题到 B 标题之前）。找不到结构返回 null。 */
export function aSection(text) {
  const t = String(text || '');
  const a = t.match(A_START);
  const b = t.match(B_START);
  if (!a || !b) return null;
  return t.slice(a.index + a[0].length, b.index).trim();
}

/** A 区摘要——批准签的就是这个。空白差异不影响，改词/改编号/改判据就会变。 */
export function digestA(text) {
  const a = aSection(text);
  return a === null ? null : sha(a.replace(/\s+/g, ' ').trim());
}

/** 从文本里取批准行。没有返回 null。 */
export function readApproval(text) {
  const m = String(text || '').match(APPROVAL_RE);
  if (!m) return null;
  return { hash: m[1], at: m[2].trim(), by: m[3].trim() };
}

/** 生成批准行。只有 /approve 命令会调用它——AI 写出来的不算。 */
export function approvalLine(hash, by, at = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}:${p(at.getMinutes())}`;
  return `<!-- gate-approval v1 h:${hash} t:${stamp} by:${by} -->`;
}

/** 剥掉文本里的批准行——AI 的任何写入都要过这一道，防止它自己签字。 */
export function stripApproval(text) {
  return String(text || '').replace(APPROVAL_RE, '').replace(/\n{3,}/g, '\n\n');
}

/** 核验批准：文件存在 + A 区结构完整 + 批准行存在 + 摘要匹配。 */
export function verify(root, iter) {
  const file = gatePath(root, iter);
  if (!fs.existsSync(file)) return { ok: false, reason: `没有 ${path.relative(root, file)}`, file };
  const text = fs.readFileSync(file, 'utf8');
  const d = digestA(text);
  if (!d) return { ok: false, reason: '闸门文件缺少 A/B 区结构', file };
  const ap = readApproval(text);
  if (!ap) return { ok: false, reason: '学生尚未批准（没有 gate-approval 行）', file };
  if (ap.hash !== d) return { ok: false, reason: 'A 区在批准后被改过，批准已失效，请重新审核并 /approve', file };
  return { ok: true, by: ap.by, at: ap.at, file };
}

/** 解析 A1 里的场景段落：`#### AC-n.m　标题` + 六行字段。
 *
 *  为什么用段落而不是表格：一个场景要带"类型/Given/When/Then/级别/测试"六项，
 *  排成表格后每格极窄、改一处容易串行，而且塞不下"为什么这么判"。
 *  段落式每场景一块，机器按 `#### AC-` 切块，再按 `**字段**：` 取行，容错更好。
 */
export function parseScenarios(a1) {
  const src = String(a1 || '');
  const heads = [...src.matchAll(/^#{3,4}[ \t]*(AC-\d+\.\d+(?:\.\d+)?)[^\n]*$/gm)];
  const out = [];
  for (let i = 0; i < heads.length; i++) {
    const id = heads[i][1];
    const bodyStart = heads[i].index + heads[i][0].length;
    const bodyEnd = i + 1 < heads.length ? heads[i + 1].index : src.length;
    const body = src.slice(bodyStart, bodyEnd);
    // 字段名可有多个写法（中英混用），按顺序试
    const field = (...names) => {
      for (const name of names) {
        const m = body.match(new RegExp(`\\*\\*${name}\\*\\*\\s*[：:]\\s*([^\\n]*)`, 'i'));
        if (m && m[1] !== undefined) return m[1].trim();
      }
      return '';
    };
    out.push({
      id,
      given: field('Given', '前置'),
      when: field('When', '动作'),
      then: field('Then', '预期'),
      level: field('级别', '级'),
      test: field('测试', '测试文件'),
      type: field('类型'),
      body,
    });
  }
  return out;
}

/** 在批准状态下，学生改了 B 区（批注）——批准仍有效，因为签的是 A 区。
 *  但若 A 区没通过格式检查，/approve 会拒绝签发。 */
export function checkA(text) {
  const a = aSection(text);
  if (a === null) return { ok: false, reasons: ['找不到 A 区'] };
  const reasons = [];
  const a1 = a1Section(a);
  const items = parseScenarios(a1);
  if (items.length === 0) reasons.push('A1 里没有 AC-n.m 场景段落（要写成 `#### AC-n.m` 开头的一段）');
  if (items.length === 1) reasons.push('本轮场景少于 2 条（一个主路径至少配一条异常或边界）');
  for (const it of items) {
    if (!it.given) reasons.push(`${it.id} 缺 Given`);
    if (!it.when) reasons.push(`${it.id} 缺 When`);
    if (!it.then) reasons.push(`${it.id} 缺 Then`);
    if (!/^L[23]$/.test(it.level)) reasons.push(`${it.id} 级别不是 L2/L3（当前：${it.level || '空'}）`);
    // 测试必须是"文件:行"，不能是占位符——否则签字时全绿、到 ac-coverage 才炸（C1）
    if (!it.test) reasons.push(`${it.id} 没写测试文件`);
    else if (/^(待补|待写|待填|待填写|待定|占位|无|tbd|todo|—|-)$/i.test(it.test) || !/[:：]/.test(it.test)) {
      reasons.push(`${it.id} 的测试是占位符「${it.test}」——写成 文件:行，例如 tests/borrow.test.ts:6`);
    }
    if (/(友好|顺畅|易用|体验好|更好|优化)/.test(it.then)) {
      reasons.push(`${it.id} 的 Then 用了不可判定的形容词（L1）`);
    }
  }
  // 全是"正常"场景等于没想异常：文案一直这么要求，但此前没校验
  if (items.length >= 2 && !items.some((it) => /异常|边界/.test(it.type || ''))) {
    reasons.push('四条场景全是「正常」：至少补一条「异常」或「边界」');
  }
  if (!/变异|反向验证|变红/.test(a)) reasons.push('A3 没写反向验证（变异）');
  return { ok: reasons.length === 0, reasons, items: items.length };
}

/** 只取 A1「判据」那一小节，避免 A0 里出现的 AC-n.m 被误当成场景。 */
function a1Section(a) {
  const src = String(a || '');
  const start = src.search(/^###\s*A1[^\n]*$/m);
  if (start < 0) return '';
  const rest = src.slice(start);
  const end = rest.search(/^###\s*A2[^\n]*$/m);
  return end < 0 ? rest : rest.slice(0, end);
}

/** 学生签字的前置条件：A 区合格 + B 区有逐条批注。 */
export function checkB(text) {
  const a = aSection(text);
  const bMatch = text.match(B_START);
  if (!a || !bMatch) return { ok: false, reasons: ['找不到 A/B 区'] };
  const b = text.slice(bMatch.index + bMatch[0].length);
  const reasons = [];
  const items = parseScenarios(a1Section(a)).map((s) => s.id);
  let anyChange = false;

  for (const id of items) {
    const esc = id.replace(/\./g, '\\.');

    // 写法一（改动过的场景）：段式批注
    // 结束锚点不能用 `$`（/m 下它匹配每行行尾，段落会立刻截断）
    const m = b.match(new RegExp(`^#{3,4}[ \\t]*B-${esc}[^\\n]*\\n([\\s\\S]*?)(?=^#{3,4}[ \\t]*B-AC-|^###[ \\t]*B2|(?![\\s\\S]))`, 'm'));

    // 写法二（确认无改动的场景）：单行 + 时间戳。
    // 减负的边界：**没改过的场景不需要写三段**，但必须体现"这一刻我看过"。
    const line = b.match(new RegExp(`^[ \\t]*[-*][ \\t]*B-${esc}[^\\n]*已核对[^\\n]*`, 'm'));

    if (!m && !line) {
      reasons.push(`B1 里没有 ${id} 的批注：改过的写成 \`#### B-${id}\`，没改的写一行 \`- B-${id} 已核对，无改动（时间）\``);
      continue;
    }
    if (!m) {
      const stamp = /\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2}/.test(line[0]);
      if (!stamp) reasons.push(`${id} 的"已核对"没带时间（写成 \`- B-${id} 已核对，无改动（10:12）\`）`);
      continue;
    }
    const seg = m[1];
    const judge = (seg.match(/\*\*判断\*\*\s*[：:]\s*([^\n]*)/) || [])[1] || '';
    const why = (seg.match(/\*\*为什么\*\*\s*[：:]\s*([^\n]*)/) || [])[1] || '';
    const changed = (seg.match(/\*\*我改了什么\*\*\s*[：:]\s*([^\n]*)/) || [])[1] || '';
    const substance = `${changed}${why}`.replace(/\s/g, '');
    if (/改|删/.test(judge.trim()) && !/^同意$/.test(judge.trim())) anyChange = true;
    if (!judge.trim()) reasons.push(`${id} 的批注没写判断`);
    else if (/^同意$/.test(judge.trim()) && substance.length < 4) reasons.push(`${id} 只写了"同意"，没写理由`);
  }

  // 反盖章：全部"无改动"时，B2 必须写一句为什么"不必改"（否则等于逐条盖章）
  if (items.length && !anyChange) {
    const b2 = (b.match(/^###[ \t]*B2[^\n]*\n([\s\S]*)$/m) || [])[1] || '';
    if (!/逐条核对|未脑补|没有可改/.test(b2) || b2.replace(/\s/g, '').length < 20) {
      reasons.push('全部标"已核对/无改动"时，B2 要写一句逐条核对的理由（例如"逐条核对后确认 AI 未脑补，理由是……"）');
    }
  }

  return { ok: reasons.length === 0, reasons, items: items.length };
}

/** 写草案：清掉旧批准，写进 A 区，B 区留给下面。缺文件就从模板建骨架。 */
export function writeDraft(root, iter, aBody) {
  const file = gatePath(root, iter);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (!text) {
    text = [
      `# 迭代 ${iter} · 判据闸门`, '',
      '## A · AI 起草', '', String(aBody || '').trim(), '',
      '## B · 学生审核', '',
      '### B1 逐条批注', '', '| 细项 | 我的判断（采纳 / 改 / 删） | 我改了什么、为什么 |',
      '|---|---|---|', '', '### B2 本轮我的判断', '',
      '- AI 最可能脑补的一处是：', '- 我特意加严的一条是：', '',
      '<!-- gate-approval: 由 /approve 命令写入，学生勿手动编辑 -->', '',
    ].join('\n');
  } else {
    const b = text.match(B_START);
    const head = text.slice(0, text.search(A_START));
    const bTail = b ? text.slice(b.index) : '\n## B · 学生审核\n';
    text = `${head}## A · AI 起草\n\n${String(aBody || '').trim()}\n\n${bTail}`;
  }
  // AI 写入一律剥掉批准行——签字权不在它
  text = stripApproval(text);
  fs.writeFileSync(file, text, 'utf8');
  return file;
}

/** 学生签字：写批准行（绑定当前 A 区摘要）。返回核验结果。 */
export function sign(root, iter, by = '学生') {
  const file = gatePath(root, iter);
  if (!fs.existsSync(file)) return { ok: false, reason: '闸门文件不存在' };
  let text = fs.readFileSync(file, 'utf8');
  const aCheck = checkA(text);
  if (!aCheck.ok) return { ok: false, reason: `A 区不合格：${aCheck.reasons.join('；')}` };
  const bCheck = checkB(text);
  if (!bCheck.ok) return { ok: false, reason: `B 区未审完：${bCheck.reasons.join('；')}` };
  text = stripApproval(text).trimEnd() + '\n\n' + approvalLine(digestA(text), by) + '\n';
  fs.writeFileSync(file, text, 'utf8');
  return verify(root, iter);
}

/** 判断一个相对路径是否属于"实现代码区"（批准前不许写）。
 *
 *  注意 tests/ **不在**拦截范围：ATDD 的规矩是先写测试、先看到红，
 *  而"看到红"正是学生判断判据写得对不对的依据。把测试也拦了，等于抽掉证据。
 *  被拦的是实现：src/ / app/ / server/ 下的代码文件。
 */
export function isCodePath(rel) {
  const p = String(rel || '').replace(/\\/g, '/').replace(/^\.\//, '');
  return /^(src|app|server|pages)\//i.test(p);
}
