import { describe, expect, it } from 'vitest';
import { checkinState } from '../../src/domain/checkin-window';

const start = 1_000_000;
const WINDOW_MIN = 15;
const WINDOW_MS = WINDOW_MIN * 60 * 1000;

describe('签到时间窗判定（纯逻辑）', () => {
  it('早于开始时间 1 毫秒：不能签到', () => {
    expect(checkinState(start - 1, start, WINDOW_MIN)).toBe('before_start');
  });

  it('刚开始那一刻：可以签到', () => {
    expect(checkinState(start, start, WINDOW_MIN)).toBe('in_window');
  });

  it('开始后第 15 分钟整：仍可签到（窗口含右端点）', () => {
    expect(checkinState(start + WINDOW_MS, start, WINDOW_MIN)).toBe('in_window');
  });

  it('超过开始时间 + 15 分钟 1 毫秒：已超时', () => {
    expect(checkinState(start + WINDOW_MS + 1, start, WINDOW_MIN)).toBe('expired');
  });
});
