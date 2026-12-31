import { describe, expect, it } from 'vitest';
import { isViolationLimitReached } from '../../src/domain/violation-limit';

describe('违约上限判定（纯逻辑）', () => {
  it('违约 0 次：未达上限', () => {
    expect(isViolationLimitReached(0, 2)).toBe(false);
  });

  it('违约 1 次：仍未达上限（第 1 次违约后仍可预约）', () => {
    expect(isViolationLimitReached(1, 2)).toBe(false);
  });

  it('违约恰好 2 次：达到上限（边界含等于）', () => {
    expect(isViolationLimitReached(2, 2)).toBe(true);
  });

  it('违约超过上限：仍视为已限制', () => {
    expect(isViolationLimitReached(3, 2)).toBe(true);
  });
});
