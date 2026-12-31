import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

let app: Awaited<ReturnType<typeof createApp>>;
const NOW = new Date(2026, 11, 31, 9, 0, 0);
const slotStart = new Date(2026, 11, 31, 9, 30, 0).getTime();
const slotEnd = new Date(2026, 11, 31, 11, 30, 0).getTime();

const student = (id: string) => ({ 'x-user-id': id, 'x-role': 'student' });

beforeEach(async () => {
  app = await createApp(':memory:', { now: () => NOW, seats: ['S1', 'S2', 'S3', 'S4'] });
});

afterEach(async () => {
  await app.close();
});

describe('迭代 1 · 座位预约', () => {
  it('AC-1.1 预约成功后座位该时段已占、当日次数加 1 @ac AC-1.1', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: student('A'),
      payload: { seatId: 'S1', slotStart, slotEnd },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.status).toBe('reserved');

    const avail = await app.inject({
      method: 'GET',
      url: `/seats/S1/availability?slotStart=${slotStart}&slotEnd=${slotEnd}`,
      headers: student('A'),
    });
    expect(avail.statusCode).toBe(200);
    expect(avail.json().available).toBe(false);

    const summary = await app.inject({
      method: 'GET',
      url: '/me/summary',
      headers: student('A'),
    });
    expect(summary.json().todayReservationCount).toBe(1);
  });

  it('AC-1.2 两人同时抢同一座位同一时段只有一个成功 @ac AC-1.2', async () => {
    const [ra, rb] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/reservations',
        headers: student('A'),
        payload: { seatId: 'S1', slotStart, slotEnd },
      }),
      app.inject({
        method: 'POST',
        url: '/reservations',
        headers: student('B'),
        payload: { seatId: 'S1', slotStart, slotEnd },
      }),
    ]);
    const codes = [ra.statusCode, rb.statusCode].sort((x, y) => x - y);
    expect(codes).toEqual([201, 409]);

    const rejected = ra.statusCode === 409 ? ra : rb;
    expect(rejected.json().message).toBe('该座位该时段已被预约');

    const la = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    const lb = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('B') });
    expect(la.json().length + lb.json().length).toBe(1);
  });

  it('AC-1.3 当日第 4 次预约被拒且无新增 @ac AC-1.3', async () => {
    for (const seatId of ['S1', 'S2', 'S3']) {
      const r = await app.inject({
        method: 'POST',
        url: '/reservations',
        headers: student('A'),
        payload: { seatId, slotStart, slotEnd },
      });
      expect(r.statusCode).toBe(201);
    }

    const fourth = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: student('A'),
      payload: { seatId: 'S4', slotStart, slotEnd },
    });
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json().message).toBe('今日预约次数已达上限（3 次）');

    const list = await app.inject({ method: 'GET', url: '/me/reservations', headers: student('A') });
    expect(list.json().length).toBe(3);
  });
});
