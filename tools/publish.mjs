#!/usr/bin/env node
/** 每轮末 / 中途完成部分 AC 时，一键提交并推送本轮产物。
 *
 *  用法（学生仓库根目录）：
 *    node tools/publish.mjs 2                          # 迭代 2 完成，推全部产物
 *    node tools/publish.mjs 2 --message "AC-2.1 闭环"   # 中途完成部分 AC，自定义说明
 *    node tools/publish.mjs                            # 不带轮次，同步当前改动
 *
 *  做什么：git add -A → git commit（会过 pre-commit 门禁，并触发 post-commit 自动推送）
 *          → git push -u origin <当前分支>（幂等，确保推上去）
 *
 *  不做什么：不开 PR、不碰 main、不改判据、不绕过门禁。
 *  配好课程 CI 后，push 到 main 或手动开指向 main 的 PR 时自动跑 gate/plan/verify 三闸。
 *
 *  与 post-commit 钩子的分工：钩子兜底"忘了 push"，本脚本给显式入口（带轮次信息、
 *  能当场看到推送结果、首次自动设 upstream）。两者同时存在不冲突，重复 push 是幂等的。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const iter = args.find((a) => /^\d+$/.test(a));
const mIdx = args.indexOf('--message');
const custom = mIdx > -1 ? args[mIdx + 1] : null;

const root = process.cwd();
if (!fs.existsSync(path.join(root, '.git'))) {
  console.error('✗ 不在 git 仓库根目录；先 cd 到学生仓库再跑。');
  process.exit(1);
}

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

let branch;
try {
  branch = git('rev-parse', '--abbrev-ref', 'HEAD');
} catch {
  console.error('✗ 读不到当前分支；先完成一次初始提交。');
  process.exit(1);
}
if (!branch || branch === 'HEAD') {
  console.error('✗ 当前不在任何分支上。');
  process.exit(1);
}

const msg = custom || (iter ? `iter-${String(iter).padStart(2, '0')}: 完成第 ${iter} 轮产物` : 'chore: 同步本轮产物');
const status = git('status', '--porcelain');

if (status) {
  try {
    git('add', '-A');
    console.log(`→ 提交：${msg}`);
    console.log(git('commit', '-m', msg));
  } catch (e) {
    const detail = (e.stderr || e.stdout || e.message || '').toString().trim();
    console.error('✗ 提交被拦（通常是 pre-commit 门禁）：\n' + detail);
    console.error('  先按提示补齐闸门签字或计划一致性，再重跑本命令。');
    process.exit(1);
  }
} else {
  console.log('ℹ 没有新的本地改动，检查是否需要补推远端。');
}

if (!git('remote', 'get-url', 'origin')) {
  console.error('✗ 没有 origin 远端；先在 GitHub 建仓并 git remote add origin <地址>。');
  process.exit(1);
}

try {
  console.log(`→ 推送 origin/${branch}`);
  const out = git('push', '-u', 'origin', branch);
  if (out) console.log(out);
} catch (e) {
  const detail = (e.stderr || e.stdout || e.message || '').toString().trim();
  console.error('✗ 推送失败（网络/权限，或远端有别人先推的提交）；commit 已保留在本地：\n' + detail);
  console.error('  若提示 non-fast-forward / fetch first：先 git pull --rebase，再重跑 node tools/publish.mjs；不会重复提交。');
  process.exit(1);
}

const ci = fs.existsSync(path.join(root, '.github', 'workflows', 'ci.yml'))
  ? '已配课程 CI：push 到 main 或手动开指向 main 的 PR 时自动跑 gate / plan / verify。'
  : '未配课程 CI：教师直接看分支 diff；要开 CI 见 SD-Training-小组仓库创建与初始化手册.md。';
console.log(`✓ 已推送 ${branch}。${ci}`);
