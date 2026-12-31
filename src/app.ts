import 'reflect-metadata';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { DataSource, type Repository } from 'typeorm';
import { z } from 'zod';
import { config } from './config';
import { checkinState } from './domain/checkin-window';
import { isViolationLimitReached } from './domain/violation-limit';
import { Seat } from './entities/seat';
import { Reservation } from './entities/reservation';

export interface AppOptions {
  now?: () => Date;
  seats?: string[];
}

/** 预约状态里仍占着座位的几种（可冲突、可计入可用性） */
const ACTIVE_STATUSES = ['reserved', 'checked_in'];

const CreateReservationSchema = z
  .object({
    seatId: z.string().min(1),
    slotStart: z.number().int(),
    slotEnd: z.number().int(),
  })
  .refine((v) => v.slotEnd > v.slotStart, { message: 'slotEnd 必须大于 slotStart' });

const CreateSeatSchema = z.object({ id: z.string().min(1) });

/** 本地自然日 YYYY-MM-DD，用于每日预约次数统计 */
function localDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function activeKeyOf(seatId: string, slotStart: number, slotEnd: number): string {
  return `${seatId}|${slotStart}|${slotEnd}`;
}

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: string; driverError?: { code?: string } })?.code
    ?? (e as { driverError?: { code?: string } })?.driverError?.code
    ?? '';
  return String(code).startsWith('SQLITE_CONSTRAINT');
}

function headerValue(req: FastifyRequest, name: string): string | undefined {
  const raw = req.headers[name];
  return Array.isArray(raw) ? raw[0] : raw;
}

/** 入口身份与角色校验：只允许学生本人调用学生接口 */
function requireStudent(req: FastifyRequest, reply: FastifyReply): { userId: string } | null {
  const userId = headerValue(req, 'x-user-id');
  const role = headerValue(req, 'x-role');
  if (!userId || !role) {
    reply.code(401).send({ message: '未登录' });
    return null;
  }
  if (role !== 'student') {
    reply.code(403).send({ message: role === 'admin' ? '管理员不能代学生操作' : '无权限' });
    return null;
  }
  return { userId };
}

/** 管理员入口校验：只允许管理员调用管理接口，学生调用一律 403 */
function requireAdmin(req: FastifyRequest, reply: FastifyReply): { userId: string } | null {
  const userId = headerValue(req, 'x-user-id');
  const role = headerValue(req, 'x-role');
  if (!userId || !role) {
    reply.code(401).send({ message: '未登录' });
    return null;
  }
  if (role !== 'admin') {
    reply.code(403).send({ message: '无权限' });
    return null;
  }
  return { userId };
}

/** 任意已登录角色（学生或管理员）可读的入口，仅用于座位列表这类公共只读数据 */
function requireLogin(req: FastifyRequest, reply: FastifyReply): { userId: string; role: string } | null {
  const userId = headerValue(req, 'x-user-id');
  const role = headerValue(req, 'x-role');
  if (!userId || !role) {
    reply.code(401).send({ message: '未登录' });
    return null;
  }
  return { userId, role };
}

function toSeatDto(s: Seat) {
  return { id: s.id, status: s.status };
}

function toDto(r: Reservation) {
  return {
    id: r.id,
    seatId: r.seatId,
    studentId: r.studentId,
    slotStart: r.slotStart,
    slotEnd: r.slotEnd,
    status: r.status,
    checkedInAt: r.checkedInAt,
    createdAt: r.createdAt,
  };
}

export async function createApp(database = ':memory:', options: AppOptions = {}): Promise<FastifyInstance> {
  const now = options.now ?? (() => new Date());
  const app = Fastify({ logger: false });
  const ds = new DataSource({
    type: 'better-sqlite3',
    database,
    entities: [Seat, Reservation],
    synchronize: true,
  });
  await ds.initialize();
  const seatRepo: Repository<Seat> = ds.getRepository(Seat);
  const resRepo: Repository<Reservation> = ds.getRepository(Reservation);
  for (const id of options.seats ?? []) {
    await seatRepo.save(seatRepo.create({ id, status: 'active' }));
  }
  app.addHook('onClose', async () => {
    if (ds.isInitialized) await ds.destroy();
  });

  /**
   * 惰性判定超时未签到（AC-2.2）：每次查询/预约/签到前，把「仍是 reserved 且已超过
   * 开始时间 + 签到窗口」的预约批量落成 violated_released 并让出 activeKey。
   * 不做常驻定时任务：按当前时间判定，结果与到期时刻一致，只是落库推迟到下一次操作。
   */
  const releaseExpired = async (nowMs: number): Promise<void> => {
    const cutoff = nowMs - config.limits.CHECKIN_WINDOW_MINUTES * 60 * 1000;
    await resRepo
      .createQueryBuilder()
      .update(Reservation)
      .set({ status: 'violated_released', activeKey: null })
      .where('status = :status', { status: 'reserved' })
      .andWhere('slotStart < :cutoff', { cutoff })
      .execute();
  };

  /** 某座位在 [slotStart, slotEnd) 是否已有有效预约（时段有重叠即算占用） */
  const hasActiveOverlap = async (seatId: string, slotStart: number, slotEnd: number): Promise<boolean> => {
    const hit = await resRepo
      .createQueryBuilder('r')
      .where('r.seatId = :seatId', { seatId })
      .andWhere('r.status IN (:...statuses)', { statuses: ACTIVE_STATUSES })
      .andWhere('r.slotStart < :slotEnd', { slotEnd })
      .andWhere('r.slotEnd > :slotStart', { slotStart })
      .getOne();
    return hit !== null;
  };

  // ── 提交预约（AC-1.1 / AC-1.2 / AC-1.3）────────────
  app.post('/reservations', async (req, reply) => {
    const auth = requireStudent(req, reply);
    if (!auth) return reply;

    // 惰性释放：进任何学生操作前先按当前时间结算超时未签到的预约
    await releaseExpired(now().getTime());

    const parsed = CreateReservationSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: '参数不合法' });
    const { seatId, slotStart, slotEnd } = parsed.data;

    const seat = await seatRepo.findOneBy({ id: seatId });
    if (!seat) return reply.code(404).send({ message: '座位不存在' });
    if (seat.status !== 'active') return reply.code(409).send({ message: '该座位已停用' });

    const today = localDay(now());
    const usedToday = await resRepo.countBy({ studentId: auth.userId, createdDay: today });
    if (usedToday >= config.limits.DAILY_RESERVATION_LIMIT) {
      return reply.code(409).send({ message: `今日预约次数已达上限（${config.limits.DAILY_RESERVATION_LIMIT} 次）` });
    }

    // 违约上限（AC-5.2）：累计违约达上限后不再允许新预约（边界含等于）
    const violationCount = await resRepo.countBy({ studentId: auth.userId, status: 'violated_released' });
    if (isViolationLimitReached(violationCount, config.limits.MAX_VIOLATIONS)) {
      return reply.code(409).send({ message: '违约次数已达上限' });
    }

    if (await hasActiveOverlap(seatId, slotStart, slotEnd)) {
      return reply.code(409).send({ message: '该座位该时段已被预约' });
    }

    try {
      const saved = await resRepo.save(
        resRepo.create({
          seatId,
          studentId: auth.userId,
          slotStart,
          slotEnd,
          status: 'reserved',
          activeKey: activeKeyOf(seatId, slotStart, slotEnd),
          createdDay: today,
          checkedInAt: null,
          createdAt: now().getTime(),
        }),
      );
      return reply.code(201).send(toDto(saved));
    } catch (e) {
      // 并发下两人同时通过上面检查：由唯一索引兜底，只留一条有效预约
      if (isUniqueViolation(e)) return reply.code(409).send({ message: '该座位该时段已被预约' });
      throw e;
    }
  });

  // ── 座位时段可用性 ────────────────────────────────
  app.get('/seats/:id/availability', async (req, reply) => {
    const auth = requireStudent(req, reply);
    if (!auth) return reply;

    await releaseExpired(now().getTime());

    const { id } = req.params as { id: string };
    const q = req.query as Record<string, string | undefined>;
    const slotStart = Number(q.slotStart);
    const slotEnd = Number(q.slotEnd);
    if (!Number.isFinite(slotStart) || !Number.isFinite(slotEnd) || slotEnd <= slotStart) {
      return reply.code(400).send({ message: '参数不合法' });
    }

    const seat = await seatRepo.findOneBy({ id });
    if (!seat) return reply.code(404).send({ message: '座位不存在' });

    const available = seat.status === 'active' && !(await hasActiveOverlap(id, slotStart, slotEnd));
    return reply.code(200).send({ available });
  });

  // ── 我的预约列表 ──────────────────────────────────
  app.get('/me/reservations', async (req, reply) => {
    const auth = requireStudent(req, reply);
    if (!auth) return reply;

    await releaseExpired(now().getTime());

    const mine = await resRepo.find({
      where: { studentId: auth.userId },
      order: { id: 'ASC' },
    });
    return reply.code(200).send(mine.map(toDto));
  });

  // ── 签到（AC-2.1 / AC-2.2 / AC-2.3）────────────────
  app.post('/reservations/:id/checkin', async (req, reply) => {
    const auth = requireStudent(req, reply);
    if (!auth) return reply;

    const nowMs = now().getTime();
    await releaseExpired(nowMs);

    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ message: '参数不合法' });

    const r = await resRepo.findOneBy({ id });
    if (!r) return reply.code(404).send({ message: '预约不存在' });
    if (r.studentId !== auth.userId) return reply.code(403).send({ message: '无权限' });

    if (r.status === 'violated_released') return reply.code(409).send({ message: '已超时释放' });
    if (r.status !== 'reserved') return reply.code(409).send({ message: '该预约已失效' });

    const state = checkinState(nowMs, r.slotStart, config.limits.CHECKIN_WINDOW_MINUTES);
    if (state === 'before_start') return reply.code(409).send({ message: '未到签到时间' });
    if (state === 'expired') return reply.code(409).send({ message: '已超时释放' });

    r.status = 'checked_in';
    r.checkedInAt = nowMs;
    await resRepo.save(r);
    return reply.code(200).send(toDto(r));
  });

  // ── 取消预约（AC-3.1 / AC-3.2）─────────────────────
  app.post('/reservations/:id/cancel', async (req, reply) => {
    const auth = requireStudent(req, reply);
    if (!auth) return reply;

    await releaseExpired(now().getTime());

    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ message: '参数不合法' });

    const r = await resRepo.findOneBy({ id });
    if (!r) return reply.code(404).send({ message: '预约不存在' });
    if (r.studentId !== auth.userId) return reply.code(403).send({ message: '无权限' });

    // 已签到不能取消（AC-3.2）：到时段结束自动释放，不走取消
    if (r.status === 'checked_in') return reply.code(409).send({ message: '已签到不能取消' });
    if (r.status !== 'reserved') return reply.code(409).send({ message: '该预约已失效' });

    // 未签到前取消（AC-3.1）：置 cancelled 并让出 activeKey，座位立即恢复可约
    r.status = 'cancelled';
    r.activeKey = null;
    await resRepo.save(r);
    return reply.code(200).send(toDto(r));
  });

  // ── 查看单条预约（AC-5.1：仅预约人本人可看）──────────
  app.get('/reservations/:id', async (req, reply) => {
    const auth = requireStudent(req, reply);
    if (!auth) return reply;

    await releaseExpired(now().getTime());

    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ message: '参数不合法' });

    const r = await resRepo.findOneBy({ id });
    if (!r) return reply.code(404).send({ message: '预约不存在' });
    if (r.studentId !== auth.userId) return reply.code(403).send({ message: '无权限' });
    return reply.code(200).send(toDto(r));
  });

  // ── 座位列表（管理员新增后可见；学生与管理员都可读）──
  app.get('/seats', async (req, reply) => {
    const auth = requireLogin(req, reply);
    if (!auth) return reply;

    const list = await seatRepo.find({ order: { id: 'ASC' } });
    return reply.code(200).send(list.map(toSeatDto));
  });

  // ── 管理员新增座位（AC-4.1 / AC-4.2）──────────────
  app.post('/admin/seats', async (req, reply) => {
    const auth = requireAdmin(req, reply);
    if (!auth) return reply;

    const parsed = CreateSeatSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: '参数不合法' });
    const { id } = parsed.data;

    // 重复 id 不覆盖原座位（防止把已停用的座位重新变回 active 绕过停用）
    const existing = await seatRepo.findOneBy({ id });
    if (existing) return reply.code(409).send({ message: '座位已存在' });

    const saved = await seatRepo.save(seatRepo.create({ id, status: 'active' }));
    return reply.code(201).send(toSeatDto(saved));
  });

  // ── 管理员停用座位（AC-4.1 / AC-4.2）──────────────
  app.post('/admin/seats/:id/disable', async (req, reply) => {
    const auth = requireAdmin(req, reply);
    if (!auth) return reply;

    const { id } = req.params as { id: string };
    const seat = await seatRepo.findOneBy({ id });
    if (!seat) return reply.code(404).send({ message: '座位不存在' });

    seat.status = 'disabled';
    await seatRepo.save(seat);
    return reply.code(200).send(toSeatDto(seat));
  });

  // ── 管理员查看预约与违约记录（AC-5.3）──────────────
  app.get('/admin/reservations', async (req, reply) => {
    const auth = requireAdmin(req, reply);
    if (!auth) return reply;

    await releaseExpired(now().getTime());
    const rows = await resRepo.find({ order: { id: 'ASC' } });
    return reply.code(200).send(rows.map(toDto));
  });

  app.get('/admin/violations', async (req, reply) => {
    const auth = requireAdmin(req, reply);
    if (!auth) return reply;

    await releaseExpired(now().getTime());
    const rows = await resRepo.find({ order: { id: 'ASC' } });
    // 违约记录只来自系统判定的 violated_released；counts 覆盖所有有预约记录的学生（含 0 次）
    const violations = rows.filter((r) => r.status === 'violated_released');
    const students = [...new Set(rows.map((r) => r.studentId))].sort();
    const counts = students.map((studentId) => ({
      studentId,
      violationCount: violations.filter((v) => v.studentId === studentId).length,
    }));
    return reply.code(200).send({ items: violations.map(toDto), counts });
  });

  // 违约记录只读：管理员不能修改或删除（AC-5.3）
  app.patch('/admin/violations/:id', async (req, reply) => {
    const auth = requireAdmin(req, reply);
    if (!auth) return reply;
    return reply.code(403).send({ message: '违约记录不可修改或删除' });
  });

  app.delete('/admin/violations/:id', async (req, reply) => {
    const auth = requireAdmin(req, reply);
    if (!auth) return reply;
    return reply.code(403).send({ message: '违约记录不可修改或删除' });
  });

  // ── 我的当日统计 ──────────────────────────────────
  app.get('/me/summary', async (req, reply) => {
    const auth = requireStudent(req, reply);
    if (!auth) return reply;

    await releaseExpired(now().getTime());

    const today = localDay(now());
    const todayReservationCount = await resRepo.countBy({ studentId: auth.userId, createdDay: today });
    const violationCount = await resRepo.countBy({ studentId: auth.userId, status: 'violated_released' });
    return reply.code(200).send({ todayReservationCount, violationCount });
  });

  return app;
}
