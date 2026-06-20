import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SupportConversation } from '../entities/support-conversation.entity';
import { SupportMessage, SupportSenderType } from '../entities/support-message.entity';
import {
  QueryAdminConversationsDto,
  SupportConversationStatus,
  SupportUserType,
} from '../dtos/query-admin-conversations.dto';
import { MarkSupportSeenDto } from '../dtos/mark-support-seen.dto';

// Trạng thái suy ra từ message chain + adminLastSeenAt + adminClosedAt — KHÔNG có
// cột status riêng (FE-impact iOS=0, DB additive). 'closed' từ flag adminClosedAt;
// các trạng thái khác từ chuỗi message.
export type DerivedSupportStatus =
  | 'new'
  | 'in_progress'
  | 'reopened'
  | 'answered'
  | 'closed'
  | 'empty';

export interface SupportConversationRow {
  conversationId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  userType: 'free' | 'trial' | 'prem';
  status: DerivedSupportStatus;
  lastSenderType: SupportSenderType | null;
  lastMessageAt: Date | null;
  lastMessagePreview: string | null;
  adminUnreadCount: number;
  // Gộp 1 cột "Độ trễ" (theo chốt #2): pendingResponseSec = user đang chờ;
  // lastResponseSec = SLA tham chiếu khi đã trả lời. FE render 1 cột nhưng cần cả 2 trạng thái.
  pendingResponseSec: number | null;
  lastResponseSec: number | null;
}

const SLA_WARN_MIN = Number(process.env.SUPPORT_SLA_WARN_MIN || 30); // chốt #4: giữ 30 phút

@Injectable()
export class AdminSupportChatService {
  constructor(
    @InjectRepository(SupportConversation)
    private readonly conversationRepo: Repository<SupportConversation>,
    @InjectRepository(SupportMessage)
    private readonly messageRepo: Repository<SupportMessage>,
    private readonly dataSource: DataSource,
  ) {}

  // ------ STATUS LOGIC (suy diễn, KHÔNG cột status riêng) ------
  // Áp dụng lên 1 conversation đã JOIN sẵn các tín hiệu cần thiết.
  // Thứ tự ưu tiên: closed > answered > (in_progress | reopened | new) > empty.
  // 'closed' chỉ giữ khi adminClosedAt >= lastMessageAt; user gửi msg mới sau đó
  // làm lastMessageAt > adminClosedAt → tự re-open theo nhánh user-sent bên dưới.
  static deriveStatus(input: {
    lastMessageAt: Date | null;
    lastSenderType: SupportSenderType | null;
    hasAdminMessage: boolean;
    adminLastSeenAt: Date | null;
    adminClosedAt: Date | null;
  }): DerivedSupportStatus {
    if (!input.lastMessageAt || !input.lastSenderType) return 'empty';

    // Admin đã đóng và chưa có msg mới nào sau đó → 'closed'.
    if (
      input.adminClosedAt != null &&
      new Date(input.adminClosedAt).getTime() >= new Date(input.lastMessageAt).getTime()
    ) {
      return 'closed';
    }

    if (input.lastSenderType === SupportSenderType.ADMIN) return 'answered';

    // Last sender = USER → 3 nhánh: new / in_progress / reopened
    const seen =
      input.adminLastSeenAt != null &&
      new Date(input.adminLastSeenAt).getTime() >= new Date(input.lastMessageAt).getTime();
    if (seen) return 'in_progress';
    return input.hasAdminMessage ? 'reopened' : 'new';
  }

  // ------ DANH SÁCH INBOX ------
  async list(query: QueryAdminConversationsDto) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 30;
    const offset = (page - 1) * limit;

    const { fromTs, toTs } = this.parseDateRange(query.dateFrom, query.dateTo);

    // CTE msg_stats: tổng hợp tín hiệu của từng conversation từ support_messages.
    //  - last_admin_at  : timestamp ADMIN gần nhất
    //  - last_user_at   : timestamp USER gần nhất
    //  - has_admin_msg  : đã từng có admin trả lời chưa
    //  - last_sender    : ai gửi msg cuối cùng
    // pending: msg USER ĐẦU tiên sau ADMIN cuối → thời điểm user bắt đầu chờ.
    // last_user_before_admin: msg USER CUỐI cụm trước ADMIN cuối (chốt #3 — msg cuối cụm).
    const sql = `
      WITH msg_stats AS (
        SELECT m.conversation_id AS conv_id,
          MAX(m.created_at) FILTER (WHERE m.sender_type = 'ADMIN') AS last_admin_at,
          MAX(m.created_at) FILTER (WHERE m.sender_type = 'USER')  AS last_user_at,
          BOOL_OR(m.sender_type = 'ADMIN') AS has_admin_msg
        FROM support_messages m
        WHERE m.deleted_at IS NULL
        GROUP BY m.conversation_id
      ),
      pending AS (
        SELECT m.conversation_id AS conv_id,
          MIN(m.created_at) AS pending_started_at
        FROM support_messages m
        JOIN msg_stats s ON s.conv_id = m.conversation_id
        WHERE m.deleted_at IS NULL
          AND m.sender_type = 'USER'
          AND m.created_at > COALESCE(s.last_admin_at, '-infinity'::timestamptz)
        GROUP BY m.conversation_id
      ),
      last_user_before_admin AS (
        SELECT m.conversation_id AS conv_id,
          MAX(m.created_at) AS user_at
        FROM support_messages m
        JOIN msg_stats s ON s.conv_id = m.conversation_id
        WHERE m.deleted_at IS NULL
          AND m.sender_type = 'USER'
          AND s.last_admin_at IS NOT NULL
          AND m.created_at < s.last_admin_at
        GROUP BY m.conversation_id
      )
      SELECT
        c.id AS conversation_id,
        c.user_id AS user_id,
        c.last_message_at AS last_message_at,
        c.last_message_preview AS last_message_preview,
        c.admin_unread_count AS admin_unread_count,
        c.admin_last_seen_at AS admin_last_seen_at,
        c.admin_closed_at AS admin_closed_at,
        -- Co boolean: sender cuoi co phai ADMIN? So sanh timestamp PHAI lam o
        -- Postgres (node-postgres tra timestamptz = Date object, JS === luon false).
        -- KHONG so last_admin_at voi c.last_message_at: cot denormalized
        -- last_message_at bi CAT precision (vd .21) con created_at cua message la
        -- microsecond (vd .210372) -> so bang/lon-bang voi no deu sai (bug T2c 2026-06-19).
        -- So 2 timestamp MESSAGE cung nguon (last_admin_at vs last_user_at, full
        -- precision): ADMIN la sender cuoi khi tin ADMIN moi hon tin USER.
        (s.last_admin_at IS NOT NULL AND (s.last_user_at IS NULL OR s.last_admin_at > s.last_user_at)) AS is_admin_last,
        s.last_admin_at,
        s.last_user_at,
        s.has_admin_msg,
        p.pending_started_at,
        lub.user_at AS last_user_before_admin_at,
        -- Tên hiển thị:
        --  • Tài khoản ĐÃ XOÁ (không còn row users — hội thoại mồ côi vì
        --    support_conversations KHÔNG có FK→users) → nhãn rõ ràng, KHÔNG để
        --    admin tưởng lỗi.
        --  • Còn lại: profiles.name (survey gán) → users.name → users.email →
        --    8 ký tự UUID (rất hiếm: acc sống mà chưa có tên). NULLIF+TRIM bỏ
        --    chuỗi rỗng/whitespace (profiles.name NOT NULL default '' →
        --    COALESCE thường KHÔNG bỏ qua → đúng bug 8-ký-tự cũ).
        -- Tái dùng JOIN users u sẵn có (u.id = c.user_id), KHÔNG thêm join thừa.
        CASE
          WHEN u.id IS NULL THEN '(Tài khoản đã xoá)'
          ELSE COALESCE(
            NULLIF(TRIM(pr.name), ''),
            NULLIF(TRIM(u.name), ''),
            NULLIF(TRIM(u.email), ''),
            LEFT(c.user_id::text, 8)
          )
        END AS username,
        u.avatar_url AS avatar_url,
        CASE
          WHEN u.payment_status = 'PAID' THEN 'prem'
          WHEN COALESCE(u.premium_trial_active, false) = true
               AND COALESCE(u.premium_trial_used, false) = false THEN 'trial'
          ELSE 'free'
        END AS user_type,
        COUNT(*) OVER () AS total
      FROM support_conversations c
      LEFT JOIN msg_stats s              ON s.conv_id = c.id
      LEFT JOIN pending p                ON p.conv_id = c.id
      LEFT JOIN last_user_before_admin lub ON lub.conv_id = c.id
      LEFT JOIN users u                  ON u.id = c.user_id
      LEFT JOIN profiles pr              ON pr.user_id = c.user_id
      WHERE c.deleted_at IS NULL
        AND ($1::timestamptz IS NULL OR c.created_at >= $1)
        AND ($2::timestamptz IS NULL OR c.created_at <  $2)
        AND ($3::text IS NULL OR (
              lower(COALESCE(pr.name, '')) LIKE '%' || $3 || '%'
              OR c.user_id::text LIKE '%' || $3 || '%'
            ))
        AND (
          $4::text = 'all'
          OR (
            $4::text = 'prem' AND u.payment_status = 'PAID'
          )
          OR (
            $4::text = 'trial' AND COALESCE(u.premium_trial_active, false) = true
              AND COALESCE(u.premium_trial_used, false) = false
              AND u.payment_status IS DISTINCT FROM 'PAID'
          )
          OR (
            $4::text = 'free' AND u.payment_status IS DISTINCT FROM 'PAID'
              AND NOT (COALESCE(u.premium_trial_active, false) = true
                       AND COALESCE(u.premium_trial_used, false) = false)
          )
        )
        AND c.last_message_at IS NOT NULL  -- ẩn empty mặc định
      ORDER BY
        -- Pending lên đầu, chờ lâu nhất trước; answered xếp sau theo lastMessageAt mới nhất.
        CASE
          WHEN s.last_admin_at IS NOT NULL AND (s.last_user_at IS NULL OR s.last_admin_at > s.last_user_at) THEN 1
          ELSE 0
        END,
        p.pending_started_at ASC NULLS LAST,
        c.last_message_at DESC NULLS LAST
      LIMIT $5 OFFSET $6
    `;

    const userTypeParam = query.userType ?? SupportUserType.ALL;
    const qLower = query.q ? query.q.toLowerCase() : null;
    const rows: any[] = await this.dataSource.query(sql, [
      fromTs,
      toTs,
      qLower,
      userTypeParam,
      limit,
      offset,
    ]);

    const total = rows[0]?.total ? Number(rows[0].total) : 0;

    let mapped: SupportConversationRow[] = rows.map((r) => {
      // Đọc cờ boolean từ SQL — KHÔNG so sánh Date object bằng `===` ở JS
      // (node-postgres trả timestamptz = Date instance, 2 instance khác
      // reference luôn !== nhau dù cùng thời điểm → bug "lastSenderType luôn USER",
      // status không bao giờ ra 'answered').
      const isAdminLast = r.is_admin_last === true;
      const lastSender: SupportSenderType | null = isAdminLast
        ? SupportSenderType.ADMIN
        : r.last_user_at
          ? SupportSenderType.USER
          : null;

      const status = AdminSupportChatService.deriveStatus({
        lastMessageAt: r.last_message_at,
        lastSenderType: lastSender,
        hasAdminMessage: Boolean(r.has_admin_msg),
        adminLastSeenAt: r.admin_last_seen_at,
        adminClosedAt: r.admin_closed_at,
      });

      const isPending = status === 'new' || status === 'in_progress' || status === 'reopened';
      const hasLatency = status === 'answered' || status === 'closed';

      return {
        conversationId: r.conversation_id,
        userId: r.user_id,
        username: r.username,
        avatarUrl: r.avatar_url ?? null,
        userType: r.user_type,
        status,
        lastSenderType: lastSender ?? SupportSenderType.USER,
        lastMessageAt: r.last_message_at,
        lastMessagePreview: r.last_message_preview ?? null,
        adminUnreadCount: Number(r.admin_unread_count ?? 0),
        pendingResponseSec:
          isPending && r.pending_started_at
            ? Math.max(0, Math.round((Date.now() - new Date(r.pending_started_at).getTime()) / 1000))
            : null,
        lastResponseSec:
          hasLatency && r.last_admin_at && r.last_user_before_admin_at
            ? Math.max(
                0,
                Math.round(
                  (new Date(r.last_admin_at).getTime() -
                    new Date(r.last_user_before_admin_at).getTime()) /
                    1000,
                ),
              )
            : null,
      } satisfies SupportConversationRow;
    });

    // Lọc status SAU khi map (status suy diễn, không filter được trong WHERE).
    const statusFilter = query.status ?? SupportConversationStatus.ALL;
    if (statusFilter !== SupportConversationStatus.ALL) {
      mapped = mapped.filter((r) => r.status === statusFilter);
    }

    return {
      success: true,
      message: 'FETCH_SUCCESS',
      data: {
        items: mapped,
        meta: {
          page,
          limit,
          totalItems: total,
          slaWarnSec: SLA_WARN_MIN * 60,
        },
      },
    };
  }

  // ------ MARK SEEN (admin đã đọc) ------
  async markSeen(dto: MarkSupportSeenDto) {
    const conv = await this.conversationRepo.findOne({ where: { id: dto.conversationId } });
    if (!conv) throw new NotFoundException('Conversation not found');
    conv.adminLastSeenAt = new Date();
    conv.adminUnreadCount = 0;
    await this.conversationRepo.save(conv);
    return { success: true, message: 'UPDATE_SUCCESS', data: { conversationId: conv.id } };
  }

  // ------ CLOSE (admin chủ động đóng) ------
  // User gửi msg mới sau adminClosedAt sẽ tự re-open theo so sánh thời gian ở
  // deriveStatus — không cần xoá flag.
  async close(conversationId: string) {
    const conv = await this.conversationRepo.findOne({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Conversation not found');
    conv.adminClosedAt = new Date();
    await this.conversationRepo.save(conv);
    return {
      success: true,
      message: 'UPDATE_SUCCESS',
      data: { conversationId: conv.id, adminClosedAt: conv.adminClosedAt },
    };
  }

  // ------ REOPEN (admin chủ động mở lại — hiếm dùng, fallback nếu user vẫn cần
  // hỗ trợ mà chưa gửi msg). Set adminClosedAt = null để derive lại theo chuỗi msg.
  async reopen(conversationId: string) {
    const conv = await this.conversationRepo.findOne({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Conversation not found');
    conv.adminClosedAt = null;
    await this.conversationRepo.save(conv);
    return { success: true, message: 'UPDATE_SUCCESS', data: { conversationId: conv.id } };
  }

  // ------ HELPERS ------
  private parseDateRange(from?: string, to?: string): { fromTs: Date | null; toTs: Date | null } {
    const parse = (s?: string): Date | null => {
      if (!s) return null;
      const d = new Date(`${s}T00:00:00.000Z`);
      if (Number.isNaN(d.getTime())) throw new BadRequestException('Invalid date');
      return d;
    };
    const fromTs = parse(from);
    let toTs: Date | null = null;
    if (to) {
      const d = parse(to);
      if (d) {
        // Exclusive upper bound = ngày to + 1 ngày để bao trọn 23:59
        toTs = new Date(d.getTime() + 24 * 60 * 60 * 1000);
      }
    }
    if (fromTs && toTs && fromTs >= toTs) {
      throw new BadRequestException('dateFrom must be before dateTo');
    }
    return { fromTs, toTs };
  }
}
