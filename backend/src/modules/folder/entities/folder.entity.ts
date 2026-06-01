import { Column, Entity, Index, OneToMany } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { FolderItem } from './folder-item.entity';

@Entity('folders')
@Index('idx_folders_user', ['userId'])
@Index('idx_folders_user_name', ['userId', 'name'])
export class Folder extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'int', default: 0 })
  words: number;

  @Column({ type: 'int', default: 0 })
  sentences: number;

  @OneToMany(() => FolderItem, (item) => item.folder, { cascade: true })
  items?: FolderItem[];
}
