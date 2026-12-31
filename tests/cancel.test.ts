import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

let app: Awaited<ReturnType<typeof createApp>>;
let nowMs: number;

const at = (h: number, m: number, s = 0) => new Date(2026, 11, 31, h, m, s).getTime();
const slotStart = at(9, 30);
const slotEnd = at(11, 30);
const student = (id: string) => ({ 'x-user-id': id, 'x-role': 'student' });

const reserve = async (userId: string, seatId = 'S1') =>
  app.inject({
    method: 'POST',
    url: '/reservations',
    headers: student(userId),
    payload: { seatId, slotStart, slotEnd },
  });

const cancel = async (id: number, userId: string) =>
  app.inject({ method: 'POST', url: `/reservations/${id}/cancel`, headers: student(userId) });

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

describe('迭代 3 · 取消预约', () => {
  it('AC-3.1 未签到前取消：状态变已取消、座位立即释放、他人可约、原预约再签到被拒 @ac AC-3.1', async () => {
    const r = await reserve('A');
    expect(r.statusCode).toBe(201);
    const id = r.json().id as number;

    const c = await cancel(id, 'A');
    expect(c.statusCode).toBe(200);
    expect(c.json().status).toBe('cancelled');

    const avail = await app.inject({
      method: 'GET',
      url: `/seats/S1/availability?slotStart=${slotStart}&slotEnd=${slotEnd}`,
      headers: student('B'),
    });
    expect(avail.json().available).toBe(true);

    const rb = await reserve('B');
    expect(rb.statusCode).toBe(201);

    const again = await app.inject({
      method: 'POST',
      url: `/reservations/${id}/checkin`,
      headers: student('A'),
    });
    expect(again.statusCode).toBe(409);

    const list = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(list.json()[0].status).toBe('cancelled');
  });

  it('AC-3.2 已签到的预约取消被拒且状态不变 @ac AC-3.2', async () => {
    const r = await reserve('A');
    expect(r.statusCode).toBe(201);
    const id = r.json().id as number;

    nowMs = at(9, 35);
    const ci = await app.inject({
      method: 'POST',
      url: `/reservations/${id}/checkin`,
      headers: student('A'),
    });
    expect(ci.statusCode).toBe(200);

    const c = await cancel(id, 'A');
    expect(c.statusCode).toBe(409);
    expect(c.json().message).toBe('已签到不能取消');

    const list = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(list.json()[0].status).toBe('checked_in');
  });
});
