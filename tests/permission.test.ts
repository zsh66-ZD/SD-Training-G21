import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

let app: Awaited<ReturnType<typeof createApp>>;
let nowMs: number;

const at = (h: number, m: number, s = 0) => new Date(2026, 11, 31, h, m, s).getTime();
const slotStart = at(9, 30);
const slotEnd = at(11, 30);
const student = (id: string) => ({ 'x-user-id': id, 'x-role': 'student' });
const admin = { 'x-user-id': 'ADM', 'x-role': 'admin' };

const listSeats = async () =>
  app.inject({ method: 'GET', url: '/seats', headers: student('A') });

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

describe('迭代 4 · 越权与代操作拒绝', () => {
  it('AC-4.2 学生调管理接口 403、管理员代学生预约或签到被拒且数据不变 @ac AC-4.2', async () => {
    const seatsBefore = (await listSeats()).json();

    // 学生 A 调新增/停用座位接口 → 403 无权限
    const sCreate = await app.inject({
      method: 'POST',
      url: '/admin/seats',
      headers: student('A'),
      payload: { id: 'S9' },
    });
    expect(sCreate.statusCode).toBe(403);
    expect(sCreate.json().message).toBe('无权限');

    const sDisable = await app.inject({
      method: 'POST',
      url: '/admin/seats/S1/disable',
      headers: student('A'),
    });
    expect(sDisable.statusCode).toBe(403);
    expect(sDisable.json().message).toBe('无权限');

    // 座位数据未变
    expect((await listSeats()).json()).toEqual(seatsBefore);

    // 管理员替 A 提交预约 → 403 管理员不能代学生操作
    const aReserve = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: admin,
      payload: { seatId: 'S1', slotStart, slotEnd },
    });
    expect(aReserve.statusCode).toBe(403);
    expect(aReserve.json().message).toBe('管理员不能代学生操作');

    // 先由 A 自己约一条，再让管理员替 A 签到
    const own = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: student('A'),
      payload: { seatId: 'S1', slotStart, slotEnd },
    });
    expect(own.statusCode).toBe(201);
    const id = own.json().id as number;

    nowMs = at(9, 35);
    const aCheckin = await app.inject({
      method: 'POST',
      url: `/reservations/${id}/checkin`,
      headers: admin,
    });
    expect(aCheckin.statusCode).toBe(403);
    expect(aCheckin.json().message).toBe('管理员不能代学生操作');

    // 数据未变：A 仍只有 1 条预约且状态仍是 reserved
    const mine = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(mine.json().length).toBe(1);
    expect(mine.json()[0].status).toBe('reserved');
    expect(mine.json()[0].checkedInAt).toBeNull();
  });

  it('AC-5.1 学生 A 查看/取消/签到 B 的预约被拒 403 且 B 的预约不变 @ac AC-5.1', async () => {
    const rb = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: student('B'),
      payload: { seatId: 'S1', slotStart, slotEnd },
    });
    expect(rb.statusCode).toBe(201);
    const id = rb.json().id as number;

    nowMs = at(9, 35); // B 已可签到，排除「未到时间」干扰

    const view = await app.inject({
      method: 'GET',
      url: `/reservations/${id}`,
      headers: student('A'),
    });
    expect(view.statusCode).toBe(403);
    expect(view.json().message).toBe('无权限');

    const cancel = await app.inject({
      method: 'POST',
      url: `/reservations/${id}/cancel`,
      headers: student('A'),
    });
    expect(cancel.statusCode).toBe(403);
    expect(cancel.json().message).toBe('无权限');

    const checkin = await app.inject({
      method: 'POST',
      url: `/reservations/${id}/checkin`,
      headers: student('A'),
    });
    expect(checkin.statusCode).toBe(403);
    expect(checkin.json().message).toBe('无权限');

    // B 的预约状态与数据不变
    const blist = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('B') });
    expect(blist.json().length).toBe(1);
    expect(blist.json()[0].status).toBe('reserved');
    expect(blist.json()[0].checkedInAt).toBeNull();

    // B 本人查看自己的预约仍可 200
    const own = await app.inject({
      method: 'GET',
      url: `/reservations/${id}`,
      headers: student('B'),
    });
    expect(own.statusCode).toBe(200);
  });
});
