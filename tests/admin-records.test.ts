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
const admin = { 'x-user-id': 'ADM', 'x-role': 'admin' };

const reserve = async (userId: string, seatId: string, start: number, end: number) =>
  app.inject({
    method: 'POST',
    url: '/reservations',
    headers: student(userId),
    payload: { seatId, slotStart: start, slotEnd: end },
  });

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

describe('迭代 5 · 管理员查看记录与违约记录只读', () => {
  it('AC-5.3 管理员可查看预约与违约记录，改/删违约记录被拒且记录不变 @ac AC-5.3', async () => {
    // 造数据：A 约 S1（09:30–11:30）后超时未签到 → 1 条违约；B 约 S2（10:00–12:00）仍 reserved
    const ra = await reserve('A', 'S1', slot1Start, slot1End);
    expect(ra.statusCode).toBe(201);
    const rb = await reserve('B', 'S2', slot2Start, slot2End);
    expect(rb.statusCode).toBe(201);

    nowMs = at(9, 46); // A 的预约超过 09:30+15 分钟，记为违约

    // 管理员查看全部预约记录
    const all = await app.inject({ method: 'GET', url: '/admin/reservations', headers: admin });
    expect(all.statusCode).toBe(200);
    const rows = all.json() as Array<{ id: number; studentId: string; status: string }>;
    expect(rows.length).toBe(2);
    const aRow = rows.find((r) => r.studentId === 'A');
    expect(aRow?.status).toBe('violated_released');
    const bRow = rows.find((r) => r.studentId === 'B');
    expect(bRow?.status).toBe('reserved');

    // 管理员查看违约记录与各学生违约次数
    const vio = await app.inject({ method: 'GET', url: '/admin/violations', headers: admin });
    expect(vio.statusCode).toBe(200);
    const vbody = vio.json() as {
      items: Array<{ id: number; studentId: string; status: string }>;
      counts: Array<{ studentId: string; violationCount: number }>;
    };
    expect(vbody.items.length).toBe(1);
    expect(vbody.items[0].studentId).toBe('A');
    expect(vbody.items[0].status).toBe('violated_released');
    expect(vbody.counts.find((c) => c.studentId === 'A')?.violationCount).toBe(1);
    expect(vbody.counts.find((c) => c.studentId === 'B')?.violationCount).toBe(0);

    const violationId = vbody.items[0].id;

    // 尝试修改违约记录 → 被拒
    const patch = await app.inject({
      method: 'PATCH',
      url: `/admin/violations/${violationId}`,
      headers: admin,
      payload: { status: 'reserved' },
    });
    expect(patch.statusCode).toBe(403);
    expect(patch.json().message).toBe('违约记录不可修改或删除');

    // 尝试删除违约记录 → 被拒
    const del = await app.inject({
      method: 'DELETE',
      url: `/admin/violations/${violationId}`,
      headers: admin,
    });
    expect(del.statusCode).toBe(403);
    expect(del.json().message).toBe('违约记录不可修改或删除');

    // 记录不变：违约列表仍 1 条、状态仍 violated_released、A 的违约次数仍 1
    const vioAfter = await app.inject({ method: 'GET', url: '/admin/violations', headers: admin });
    const v2 = vioAfter.json() as typeof vbody;
    expect(v2.items.length).toBe(1);
    expect(v2.items[0].id).toBe(violationId);
    expect(v2.items[0].status).toBe('violated_released');
    expect(v2.counts.find((c) => c.studentId === 'A')?.violationCount).toBe(1);

    const allAfter = await app.inject({ method: 'GET', url: '/admin/reservations', headers: admin });
    const rows2 = allAfter.json() as typeof rows;
    expect(rows2.find((r) => r.id === violationId)?.status).toBe('violated_released');

    // 学生调管理员记录接口仍被拒（避免本轮新接口开权限口子）
    const stuTry = await app.inject({ method: 'GET', url: '/admin/violations', headers: student('A') });
    expect(stuTry.statusCode).toBe(403);
  });
});
