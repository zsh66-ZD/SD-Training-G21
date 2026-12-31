import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 预约：一条记录对应「某学生 · 某座位 · 某时段」。
 * activeKey = `${seatId}|${slotStart}|${slotEnd}`，仅有效预约非空；取消/释放时置 null。
 * 唯一索引保证同一座位同一时段最多一条有效预约（并发抢座的库级兜底）。
 */
@Entity('reservations')
@Index(['activeKey'], { unique: true })
export class Reservation {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'text' })
  seatId!: string;

  @Column({ type: 'text' })
  studentId!: string;

  @Column({ type: 'integer' })
  slotStart!: number;

  @Column({ type: 'integer' })
  slotEnd!: number;

  /** reserved 已预约 / checked_in 已签到 / cancelled 已取消 / violated_released 违约已释放 / completed 已结束 */
  @Column({ type: 'text', default: 'reserved' })
  status!: string;

  @Column({ type: 'text', nullable: true })
  activeKey!: string | null;

  /** 预约创建时的本地自然日 YYYY-MM-DD，用于每日次数统计 */
  @Column({ type: 'text' })
  createdDay!: string;

  @Column({ type: 'integer', nullable: true })
  checkedInAt!: number | null;

  @Column({ type: 'integer' })
  createdAt!: number;
}
