import { Column, Entity, PrimaryColumn } from 'typeorm';

/** 座位：状态 active 可约 / disabled 停用（停用后学生预约被拒）。 */
@Entity('seats')
export class Seat {
  @PrimaryColumn({ type: 'text' })
  id!: string;

  @Column({ type: 'text', default: 'active' })
  status!: 'active' | 'disabled';
}
