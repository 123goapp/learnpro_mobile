import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { FolderItemType } from '../../../common/enums/folder-item-type.enum';
import { Folder } from './folder.entity';

@Entity('folder_items')
@Index('idx_folder_items_folder', ['folderId'])
@Index('idx_folder_items_user', ['userId'])
@Index('idx_folder_items_folder_type', ['folderId', 'type'])
@Index('idx_folder_items_folder_norm', ['folderId', 'normalizedText'])
@Index('idx_folder_items_unique', ['folderId', 'type', 'normalizedText'], { unique: true })
export class FolderItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'folder_id', type: 'uuid' })
  folderId: string;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ type: 'enum', enum: FolderItemType, enumName: 'folder_item_type_enum' })
  type: FolderItemType;

  @Column({ name: 'original_text', type: 'text' })
  originalText: string;

  @Column({ name: 'normalized_text', type: 'text' })
  normalizedText: string;

  @Column({ type: 'text', nullable: true })
  meaning?: string | null;

  @Column({ type: 'text', nullable: true })
  example?: string | null;

  @Column({ type: 'varchar', nullable: true })
  ipa?: string | null;

  @ManyToOne(() => Folder, (folder) => folder.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'folder_id' })
  folder?: Folder;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt?: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
