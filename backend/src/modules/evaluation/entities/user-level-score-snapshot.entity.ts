import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Snapshot điểm TỔNG Home (per-level) tại RANH GIỚI PHIÊN học (lúc user xem màn
 * Kết quả). Dùng để tính delta "↑N / ↓N" ĐÚNG = tổng hiện tại − tổng phiên trước.
 *
 * 2026-06-14 (Mục 1 audit): thay proxy SAI trước đây (lấy trend.delta của 1 lesson
 * khi recompute → hiện ↓10 dù tổng thật tăng +37). Mỗi (user, level) giữ:
 *   - total_score: tổng Home per-level tại lần cập nhật snapshot gần nhất.
 *   - total_delta: total_score mới − total_score cũ (null lần đầu, chưa có phiên trước).
 * Chỉ ghi khi tổng THỰC SỰ đổi → xem lại màn Kết quả nhiều lần KHÔNG reset delta về 0.
 */
@Entity('user_level_score_snapshot')
export class UserLevelScoreSnapshot {
  @PrimaryColumn({ name: 'user_id', type: 'varchar' })
  userId: string;

  @PrimaryColumn({ name: 'level', type: 'int' })
  level: number;

  @Column({ name: 'total_score', type: 'double precision', default: 0 })
  totalScore: number;

  @Column({ name: 'total_delta', type: 'double precision', nullable: true })
  totalDelta: number | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
