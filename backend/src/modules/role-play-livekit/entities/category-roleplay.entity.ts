import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Roleplay } from './roleplay.entity';

@Entity()
@Index('idx_category_roleplay_name', ['name'])
@Index('idx_category_roleplay_tag', ['tag'])
export class CategoryRoleplay {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  name: string;

  @Column({ nullable: true })
  icon: string;

  //Scaling field
  @Column({ nullable: true })
  tag: string;

  @OneToMany(() => Roleplay, (roleplay) => roleplay.categoryRoleplay)
  roleplays: Roleplay;

  @CreateDateColumn({ type: 'timestamptz' })
  readonly createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  readonly updatedAt!: Date;
}
