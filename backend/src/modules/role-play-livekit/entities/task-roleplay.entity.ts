import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Roleplay } from './roleplay.entity';

@Entity()
@Index('idx_roleplay_task_roleplay', ['roleplayId'])
@Index('idx_roleplay_task_roleplay_order', ['roleplayId', 'taskOrder'])
export class RoleplayTask {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  taskOrder: number;

  @Column({ nullable: true, type: 'varchar' })
  title: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ nullable: true, type: 'varchar' })
  example: string;

  @Column({ nullable: true })
  roleplayId: number;

  @ManyToOne(() => Roleplay, (roleplay) => roleplay.tasks)
  @JoinColumn({ name: 'roleplayId' })
  roleplay: Roleplay;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
