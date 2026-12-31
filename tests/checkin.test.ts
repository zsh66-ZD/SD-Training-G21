import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

let app: Awaited<ReturnType<typeof createApp>>;
let nowMs: number;

const at = (h: number, m: number, s = 0) => new Date(2026, 11, 31, h, m, s).getTime();
const slotStart = at(9, 30);
const slotEnd = at(11, 30);
const student = (id: string) => ({ 'x-user-id': id, 'x-role': 'student' });

const reserve = async (id: string) =>
  app.inject({
    method: 'POST',
    url: '/reservations',
    headers: student(id),
    payload: { seatId: 'S1', slotStart, slotEnd },
  });

const checkin = async (id: number, userId: string) =>
  app.inject({ method: 'POST', url: `/reservations/${id}/checkin`, headers: student(userId) });

beforeEach(async () => {
  nowMs = at(9, 0);
  app = await createApp(':memory:', { now: () => new Date(nowMs), seats: ['S1', 'S2'] });
});

afterEach(async () => {
  await app.close();
});

describe('迭代 2 · 签到与超时释放', () => {
  it('AC-2.1 时段开始后 15 分钟内（含第 15 分钟整）签到成功 @ac AC-2.1', async () => {
    const r = await reserve('A');
    expect(r.statusCode).toBe(201);
    const id = r.json().id as number;

    nowMs = at(9, 45); // 开始后第 15 分钟整，边界含
    const res = await checkin(id, 'A');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('checked_in');
    expect(body.checkedInAt).toBe(at(9, 45));

    const list = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(list.json()[0].status).toBe('checked_in');
  });

  it('AC-2.2 超时未签到：下一次操作判定释放、座位恢复可约、记一次违约、再签到被拒 @ac AC-2.2', async () => {
    const r = await reserve('A');
    expect(r.statusCode).toBe(201);
    const id = r.json().id as number;

    nowMs = at(9, 45, 1); // 超过开始时间 + 15 分钟 1 秒

    // B 查这个座位该时段是否可约：一次「查询」触发惰性判定释放
    const avail = await app.inject({
      method: 'GET',
      url: `/seats/S1/availability?slotStart=${slotStart}&slotEnd=${slotEnd}`,
      headers: student('B'),
    });
    expect(avail.statusCode).toBe(200);
    expect(avail.json().available).toBe(true);

    const list = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(list.json()[0].status).toBe('violated_released');

    const summary = await app.inject({ method: 'GET', url: '/me/summary', headers: student('A') });
    expect(summary.json().violationCount).toBe(1);

    // A 此时再来签到：被拒并提示「已超时释放」
    const again = await checkin(id, 'A');
    expect(again.statusCode).toBe(409);
    expect(again.json().message).toBe('已超时释放');

    // 释放出来的座位别人能约到
    const rebook = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: student('B'),
      payload: { seatId: 'S1', slotStart, slotEnd },
    });
    expect(rebook.statusCode).toBe(201);
  });

  it('AC-2.3 早于时段开始时间签到被拒且状态不变 @ac AC-2.3', async () => {
    const r = await reserve('A');
    expect(r.statusCode).toBe(201);
    const id = r.json().id as number;

    nowMs = at(9, 29, 59);
    const res = await checkin(id, 'A');
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toBe('未到签到时间');

    const list = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(list.json()[0].status).toBe('reserved');
  });
});
