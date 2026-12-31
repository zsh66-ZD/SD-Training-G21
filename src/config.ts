/** 边界值集中配置：改边界只改这里，不动验收判据。数值均为暂定，校准触发见 PRD 边界来源表。 */
export const config = {
  limits: {
    /** 每人每日成功预约上限（AC-1.3，N=3 暂定） */
    DAILY_RESERVATION_LIMIT: 3,
    /** 预约开始后可签到时长的分钟数（AC-2.1/2.2，N=15 暂定） */
    CHECKIN_WINDOW_MINUTES: 15,
    /** 累计违约达到该次数后限制预约（AC-5.2，N=2 暂定） */
    MAX_VIOLATIONS: 2,
  },
} as const;

export type Limits = typeof config.limits;
