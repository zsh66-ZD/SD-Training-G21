/**
 * 违约上限判定（AC-5.2）：累计违约次数「达到或超过」上限即限制预约。
 * 边界含等于：N=2 时第 2 次违约后就被限制，第 1 次违约后仍可预约。
 */
export function isViolationLimitReached(violationCount: number, maxViolations: number): boolean {
  return violationCount >= maxViolations;
}
