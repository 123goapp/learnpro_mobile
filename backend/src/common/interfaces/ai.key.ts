import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AIKeyTypeEnum } from './ai.interface';

@Entity()
export class AIKey {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', nullable: true })
  key?: string;

  @Column({
    type: 'enum',
    enum: AIKeyTypeEnum,
    nullable: true,
    default: AIKeyTypeEnum.OPENAI,
  })
  type?: AIKeyTypeEnum;

  @Column({ type: 'boolean', default: false })
  status: boolean;

  @Column({ type: 'int', default: 0, nullable: true })
  typeLimit?: number;

  @Column({ type: 'int', default: 0 })
  success: number;

  @Column({ type: 'int', default: 0 })
  fail: number;

  @CreateDateColumn({ type: 'timestamptz' })
  readonly createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  readonly updatedAt!: Date;
}
