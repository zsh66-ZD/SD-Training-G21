/** coding 轨迹：客观事件流（不是自述），带哈希链防事后改。
 *
 *  为什么需要它：现有 agent-notes.md 是"我让 agent 做了什么"的主观自述，
 *  教师看不到实际发生了什么；学生写报告时也只能凭记忆。
 *  这里记的是**事件本身**——谁（人/agent）在什么时间做了什么动作、跑了什么命令、
 *  人纠偏了什么——由工具自动采集，不靠回忆。
 *
 *  两个用途：
 *    1. 教师学情分析：纠偏次数、验证次数、人主动度、工具分布、每轮节奏
 *    2. 学生写报告：从事件流提炼"取舍与反思"的原始证据
 *
 *  与盘问记录的区别：盘问记对话（grill），这里记 coding 过程中人与 agent 的动作。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const pad = (n) => String(n).padStart(2, '0');

export function tracePath(root, iter) {
  return path.join(root, 'docs', 'trace', `iter-${pad(Number(iter))}.jsonl`);
}

/** 轮次解析：显式设置优先，其次读 `.trace-iter`，都没有就记 0。
 *
 *  为什么要有这个文件：各 agent 的进程是分开的——
 *  学生在终端跑 `approve.mjs 2` 或 `ac-coverage --iter 2`，Pi 扩展不知道。
 *  写一个 `.trace-iter` 当"共享变量"，谁先确定了轮次，后面的记录就跟它走。
 *
 *  ⚠️ 读不出来返回 0 是**有意**的：记到第 0 轮只是归类错，记不上才是真丢。
 */
export function resolveIter(root, hint = null) {
  if (Number.isInteger(hint) && hint > 0) return hint;
  try {
    const n = Number(String(fs.readFileSync(path.join(root, '.trace-iter'), 'utf8')).trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** 写 `.trace-iter`。失败不影响任何主流程（记日志不该中断开发）。 */
export function setTraceIter(root, iter) {
  try {
    fs.writeFileSync(path.join(root, '.trace-iter'), String(Number(iter)) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}

/** 稳定序列化：键排序，保证同一事件算出同一个 hash。 */
function stable(o) {
  if (o === null || typeof o !== 'object') return JSON.stringify(o);
  if (Array.isArray(o)) return `[${o.map(stable).join(',')}]`;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
}

/** 脱敏：轨迹进仓库，不能把 key 一起交上去。 */
export function scrub(text) {
  return String(text ?? '')
    .replace(/(sk-[A-Za-z0-9_-]{12,})/g, 'sk-***')
    .replace(/((?:api[_-]?key|token|secret|password)\s*[=:]\s*)["']?[^\s"',}]{8,}/gi, '$1***')
    .replace(/(ghp_[A-Za-z0-9]{20,})/g, 'ghp_***')
    .replace(/(github_pat_[A-Za-z0-9_]{20,})/g, 'github_pat_***');
}

const GENESIS = '0000000000000000';

/** 追加一条事件。返回带 hash 的完整事件；文件不存在则创建。 */
export function appendTrace(root, iter, event) {
  const file = tracePath(root, iter);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const prior = fs.existsSync(file)
    ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
  const prev = prior.length ? prior[prior.length - 1].h : GENESIS;

  const e = {
    t: event.t || new Date().toISOString(),
    iter: Number(iter),
    who: event.who || 'system',
    kind: event.kind || 'event',
  };
  for (const [k, v] of Object.entries(event)) {
    if (['t', 'iter', 'who', 'kind', 'h'].includes(k)) continue;
    e[k] = typeof v === 'string' ? scrub(v) : v;
  }
  e.h = sha(prev + stable(e));
  fs.appendFileSync(file, JSON.stringify(e) + '\n', 'utf8');
  return e;
}

/** 读回并校验哈希链。返回 { ok, events, brokenAt }。 */
export function readTrace(root, iter) {
  const file = tracePath(root, iter);
  if (!fs.existsSync(file)) return { ok: false, events: [], brokenAt: null, missing: true };
  const events = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  let prev = GENESIS;
  for (let i = 0; i < events.length; i++) {
    const e = { ...events[i] };
    delete e.h;
    const expect = sha(prev + stable(e));
    if (expect !== events[i].h) return { ok: false, events, brokenAt: i };
    prev = events[i].h;
  }
  return { ok: true, events, brokenAt: null };
}

/** 从整门课的事件里算学情指标。不判分——只给教师一个可看的入口。 */
export function analyzeTrace(events) {
  const n = (f) => events.filter(f).length;
  const humans = events.filter((e) => e.who === 'human');
  const agents = events.filter((e) => e.who === 'agent');

  // 纠偏：显式 correction 事件，或人说了带否定/改错信号的话
  const CORRECT = /(不对|错了|不是这个|改成|重来|别|为什么要|不该|我说的|你搞错|不是我要)/;
  const corrections = humans.filter((e) => e.kind === 'correction' || CORRECT.test(e.text || ''));

  const verifies = events.filter((e) => e.kind === 'verify');
  const reds = verifies.filter((e) => /red|fail|失败|红/i.test(String(e.result || '')));
  const greens = verifies.filter((e) => /green|pass|通过|绿/i.test(String(e.result || '')));

  const tools = agents.filter((e) => e.kind === 'tool');
  const byTool = {};
  for (const e of tools) byTool[e.tool || '?'] = (byTool[e.tool || '?'] || 0) + 1;

  const perIter = {};
  for (const e of events) {
    const k = e.iter ?? 0;
    perIter[k] = perIter[k] || { events: 0, human: 0, agent: 0, corrections: 0, verifies: 0 };
    perIter[k].events++;
    if (e.who === 'human') perIter[k].human++;
    if (e.who === 'agent') perIter[k].agent++;
    if (corrections.includes(e)) perIter[k].corrections++;
    if (e.kind === 'verify') perIter[k].verifies++;
  }

  return {
    total: events.length,
    humanTurns: humans.length,
    agentTurns: agents.length,
    corrections: corrections.length,
    verifies: verifies.length,
    reds: reds.length,
    greens: greens.length,
    toolCalls: tools.length,
    byTool,
    // 人主动度：人的消息里有多少是"实质指令"，多少只是"继续/好的"
    passive: humans.filter((e) => /^(继续|好的|嗯|ok|okay|go|是|对)$/i.test(String(e.text || '').trim())).length,
    perIter,
  };
}

/** 从事件流提炼报告素材：只列证据，不替学生写反思。 */
export function reportMaterial(events) {
  const humans = events.filter((e) => e.who === 'human' && e.kind !== 'event');
  const corrections = humans.filter((e) =>
    e.kind === 'correction' || /(不对|错了|不是这个|改成|重来|不该|为什么要|你搞错)/.test(e.text || ''));
  const verifies = events.filter((e) => e.kind === 'verify');
  const greens = verifies.filter((e) => /green|pass|通过|绿/i.test(String(e.result || '')));

  const asks = humans.filter((e) => e.kind === 'instruction');
  const lines = [];
  lines.push('## 从轨迹里提炼的证据（学生据此改写，不要照抄）', '');
  lines.push('### 我明确要求改的地方（取舍素材）', '');
  if (!corrections.length) lines.push('（轨迹里没有纠偏记录——要么确实一次做对，要么记录不全，自己判断）');
  else corrections.forEach((e) => lines.push(`- 第 ${e.iter} 轮 · ${e.t.slice(11, 16)}：${e.text || e.note || '（无文本）'}`));
  lines.push('');
  lines.push('### 我主动给出的指令（参与度素材）', '');
  if (!asks.length) lines.push('（没有主动指令记录）');
  else asks.forEach((e) => lines.push(`- 第 ${e.iter} 轮 · ${e.t.slice(11, 16)}：${e.text || ''}`));
  lines.push('');
  lines.push('### 跑过的验证（工作量素材）', '');
  if (!verifies.length) lines.push('（没有验证记录——ATDD 要求先红后绿，这一项空着要解释）');
  else verifies.forEach((e) => lines.push(`- 第 ${e.iter} 轮 · ${e.result || '?'}：${e.cmd || '（未记命令）'}`));
  lines.push('');
  lines.push('### 全绿的关键节点', '');
  if (!greens.length) lines.push('（无）');
  else greens.forEach((e) => lines.push(`- 第 ${e.iter} 轮 · ${e.t.slice(11, 16)}：${e.cmd || ''}`));
  return lines.join('\n');
}
