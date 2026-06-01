import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LearningLevel } from './level.entity';
import { LearningLesson } from './lesson.entity';

@Entity()
export class LearningUnit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  title: string; // e.g., "Taking Photos of Pets and Animals"

  @Column({ type: 'int' })
  totalLessons: number; // e.g., 8

  @ManyToOne(() => LearningLevel, (level) => level.units, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'levelId' })
  level: LearningLevel;

  @Column({ type: 'int', nullable: true })
  order: number;

  @Column({ nullable: true })
  levelId: number; // Foreign key to Level entity

  @OneToMany(() => LearningLesson, (lesson) => lesson.unit, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  lessons: LearningLesson[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
