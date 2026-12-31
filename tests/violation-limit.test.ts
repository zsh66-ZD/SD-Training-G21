import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

let app: Awaited<ReturnType<typeof createApp>>;
let nowMs: number;

const at = (h: number, m: number, s = 0) => new Date(2026, 11, 31, h, m, s).getTime();
const slot1Start = at(9, 30);
const slot1End = at(11, 30);
const slot2Start = at(10, 0);
const slot2End = at(12, 0);
const student = (id: string) => ({ 'x-user-id': id, 'x-role': 'student' });

const reserve = async (seatId: string, start: number, end: number) =>
  app.inject({
    method: 'POST',
    url: '/reservations',
    headers: student('A'),
    payload: { seatId, slotStart: start, slotEnd: end },
  });

const summary = async () =>
  app.inject({ method: 'GET', url: '/me/summary', headers: student('A') });

beforeEach(async () => {
  nowMs = at(9, 0);
  app = await createApp(':memory:', {
    now: () => new Date(nowMs),
    seats: ['S1', 'S2', 'S3'],
  });
});

afterEach(async () => {
  await app.close();
});

describe('迭代 3 · 违约上限约束', () => {
  it('AC-5.2 第 1 次违约后仍可预约，累计 2 次后新预约被拒且无新增 @ac AC-5.2', async () => {
    // 第 1 次预约 → 超时未签到 → 记 1 次违约
    const r1 = await reserve('S1', slot1Start, slot1End);
    expect(r1.statusCode).toBe(201);

    nowMs = at(9, 46); // 超过 09:30 + 15 分钟
    const s1 = await summary();
    expect(s1.json().violationCount).toBe(1);

    // 第 1 次违约后仍可正常预约（边界：未达上限不拦）
    const r2 = await reserve('S2', slot2Start, slot2End);
    expect(r2.statusCode).toBe(201);

    // 第 2 条也超时未签到 → 累计 2 次违约
    nowMs = at(10, 16); // 超过 10:00 + 15 分钟
    const s2 = await summary();
    expect(s2.json().violationCount).toBe(2);

    // 第 3 次提交新预约 → 被拒，提示违约达上限，且列表无新增
    const blocked = await reserve('S3', slot2Start, slot2End);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().message).toBe('违约次数已达上限');

    const list = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(list.json().length).toBe(2);
  });
});
