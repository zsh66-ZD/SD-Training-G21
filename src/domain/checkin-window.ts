export type CheckinState = 'before_start' | 'in_window' | 'expired';

/** 签到截止时刻 = 时段开始时间 + 窗口分钟数（右闭：恰好等于截止时刻仍可签到） */
export function checkinDeadline(slotStart: number, windowMinutes: number): number {
  return slotStart + windowMinutes * 60 * 1000;
}

/**
 * 判断某一时刻能否签到：
 *  - nowMs < slotStart               → before_start（未到签到时间）
 *  - slotStart <= nowMs <= deadline  → in_window（可签到，含第 15 分钟整）
 *  - nowMs > deadline                → expired（超时，应被释放并记违约）
 */
export function checkinState(nowMs: number, slotStart: number, windowMinutes: number): CheckinState {
  if (nowMs < slotStart) return 'before_start';
  if (nowMs > checkinDeadline(slotStart, windowMinutes)) return 'expired';
  return 'in_window';
}
