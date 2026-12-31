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
    seats: ['S1', 'S2'],
  });
});

afterEach(async () => {
  await app.close();
});

describe('迭代 4 · 管理员维护座位', () => {
  it('AC-4.1 管理员新增座位后列表可见、停用座位后学生预约被拒 @ac AC-4.1', async () => {
    // 新增座位 S9
    const created = await app.inject({
      method: 'POST',
      url: '/admin/seats',
      headers: admin,
      payload: { id: 'S9' },
    });
    expect(created.statusCode).toBe(201);

    const afterCreate = await listSeats();
    expect(afterCreate.statusCode).toBe(200);
    const idsAfterCreate = (afterCreate.json() as Array<{ id: string }>).map((s) => s.id);
    expect(idsAfterCreate).toContain('S9');

    // 停用座位 S2
    const disabled = await app.inject({
      method: 'POST',
      url: '/admin/seats/S2/disable',
      headers: admin,
    });
    expect(disabled.statusCode).toBe(200);
    expect(disabled.json().status).toBe('disabled');

    // 学生预约已停用座位被拒，提示「该座位已停用」
    const r = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: student('A'),
      payload: { seatId: 'S2', slotStart, slotEnd },
    });
    expect(r.statusCode).toBe(409);
    expect(r.json().message).toBe('该座位已停用');

    // 新增的 S9 可正常被学生预约
    const r9 = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers: student('A'),
      payload: { seatId: 'S9', slotStart, slotEnd },
    });
    expect(r9.statusCode).toBe(201);
  });
});
