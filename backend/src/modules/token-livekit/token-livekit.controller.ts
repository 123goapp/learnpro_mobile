import { FreetalkHistoryType } from '@modules/freetalk/const/freetalk.const';
import { FreetalkService } from '@modules/freetalk/services/freetalk.service';
import { UserService } from '@modules/user/services/user.service';
import { BadRequestException, Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  generateToken,
  generateTokenDemo,
  generateTokenLearnPath,
  generateTokenRoleplay,
  generateTokenTranslate,
} from '@share/utils/aes-function';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Profile } from '@modules/profile/entities/profile.entity';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserGuard } from 'src/common/guards/self-user.guard';
import { FreeUsageGuard } from 'src/common/guards/free-usage.guard';
import { LivekitDTO, TokenLivekitTranslate } from './dto/token-livekit.dto';

/**
 * 2026-06-12 (tối ưu LiveTranslate #3): ngôn ngữ Tutor user setup ở Learning
 * settings = `profile.responseLanguage` — FREE-FORM "Tên (NativeScript)",
 * vd "Chinese (中文简体)", "Arabic (العربية)" (~50 ngôn ngữ FE picker).
 *
 * Y HỆT cơ chế Freetalk (agent-context.service + agent-freetalk dùng
 * `responseLanguage` THẲNG, LLM hiểu mọi ngôn ngữ — KHÔNG cần map code):
 * truyền nguyên chuỗi free-form làm `targetLanguage`; agent-livetranslate
 * dùng `LANGS.get(tgt, tgt)` → fallback chính chuỗi đó vào prompt dịch.
 */
function resolveTutorTargetLang(responseLanguage?: string | null): string | undefined {
  const v = String(responseLanguage ?? '').trim();
  return v || undefined;
}
/**
 * Build a human-readable default name for an auto-created Freetalk
 * conversation. iOS hides any row with `name == null` from the
 * history list ("Gần đây"), so we always seed a label here. Format
 * keeps it short + locale-friendly Vietnamese: "Trò chuyện HH:mm
 * DD/MM" (the agent's actual topic title can replace this later in
 * a phase-2 LLM-generated summary step).
 */
function buildDefaultFreetalkName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const dd = pad(now.getDate());
  const mo = pad(now.getMonth() + 1);
  return `Trò chuyện ${hh}:${mm} ${dd}/${mo}`;
}

/**
 * Default label for an auto-created TRANSLATE conversation. Same null-name
 * concern as Freetalk (iOS hides nameless history rows), so we always seed
 * one. Kept distinct ("Phiên dịch …") so a translate session is recognisable
 * if it surfaces in any shared history list.
 */
function buildDefaultTranslateName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const dd = pad(now.getDate());
  const mo = pad(now.getMonth() + 1);
  return `Phiên dịch ${hh}:${mm} ${dd}/${mo}`;
}

@Controller('token-livekit')
@ApiBearerAuth()
// Bảo mật 2026-06-21 (P1 — chặn trộm usage AI):
//  - SelfUserGuard: `data.userId` (body) PHẢI khớp `req.user.sub` → chặn IDOR mint token
//    + dispatch agent voice HỘ user khác (trước đây chỉ AuthGuard nên đổi userId là mint hộ).
//  - FreeUsageGuard: user FREE hết hạn mức ngày → 403 TRƯỚC khi mint (server là nguồn-sự-thật,
//    không còn để FE tự chặn). 5 route đều tiêu quota nên gác chung ở class-level.
@UseGuards(AuthGuard, SelfUserGuard, FreeUsageGuard)
@ApiTags('Token LiveKit')
export class TokenLiveKitController {
  constructor(
    private readonly userService: UserService,
    private readonly freetalkService: FreetalkService,
    @InjectRepository(Profile) private readonly profileRepository: Repository<Profile>,
  ) {}

  @Post('generate')
  @ApiOperation({
    summary: 'Generate LiveKit token',
    description: 'Generate LiveKit access token for a user (used in realtime / audio / video)',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async generateTokenLiveKit(@Body() data: LivekitDTO) {
    if (!data?.userId) {
      throw new BadRequestException('userId is required');
    }
    const user = (await this.userService.findProfile(data.userId)).data;

    if (!user) {
      throw new BadRequestException('User not found');
    }

    // Freetalk fresh-entry: iOS does NOT pre-create a FreetalkHistory
    // before requesting a token. When `lessonId` is missing or 0, we
    // bootstrap a conversation here so the Python agent worker has a
    // real `conversationId` to fetch context against. Re-entry (resume)
    // still works — iOS passes the existing FreetalkHistory.id as
    // `lessonId` and we forward it unchanged.
    //
    // The default `name` matters: iOS `FreeTalkService.swift:41` does
    // `compactMap { guard let name = item.name }`, filtering out any
    // conversation with a null name. Without a default, the auto-
    // created row never appears in the "Gần đây" history list.
    // Phase 2 will replace this with an LLM-generated topic title
    // derived from the first user turn.
    let conversationId = data.lessonId;
    if (!conversationId || conversationId <= 0) {
      const created = await this.freetalkService.createConversation({
        userId: data.userId,
        type: FreetalkHistoryType.FREETALK,
        name: buildDefaultFreetalkName(),
      });
      conversationId = created?.data?.id;
      if (!conversationId) {
        throw new BadRequestException(
          'Failed to bootstrap Freetalk conversation',
        );
      }
    }

    const token = await generateToken({
      identity: data.userId,
      lessonId: conversationId,
      name: user.name,
      room: `room_${user.id}_${randomUUID()}`,
      language: user.nativeLanguage,
      level: user?.level || 1,
      paymentStatus: user.paymentStatus,
      conversationType: FreetalkHistoryType.FREETALK,
    });

    // Return the conversation id alongside the token so iOS can use
    // it for subsequent calls (hint / messages / exit-time). Adding
    // fields is forward-compatible with the current iOS Codable which
    // only decodes `token`.
    const premiumTrial = await this.userService.getPremiumTrialState(data.userId);
    const freeDailyLimit = await this.userService.getFreeDailyLimitState(data.userId);
    return { token, conversationId, premiumTrial, freeDailyLimit };
  }

  @Post('generate-learn-path')
  @ApiOperation({
    summary: 'Generate LiveKit token for learn path',
    description:
      'Generate LiveKit access token for a user in learn path (used in realtime / audio / video)',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async generateTokenLiveKitLearnPath(@Body() data: LivekitDTO) {
    if (!data?.userId) {
      throw new BadRequestException('userId is required');
    }
    const user = (await this.userService.findProfile(data.userId)).data;

    if (!user) {
      throw new BadRequestException('User not found');
    }

    const roomName = `learn_pro_room_${user.id}_${randomUUID()}`;

    const token = await generateTokenLearnPath({
      identity: data.userId,
      name: user.name,
      room: roomName,
      lessonId: data.lessonId,
    });

    const premiumTrial = await this.userService.getPremiumTrialState(data.userId);
    const freeDailyLimit = await this.userService.getFreeDailyLimitState(data.userId);
    return { token, roomName, premiumTrial, freeDailyLimit };
  }

  @Post('generate-role-play')
  @ApiOperation({
    summary: 'Generate LiveKit token for role play',
    description:
      'Generate LiveKit access token for a user in role play (used in realtime / audio / video)',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async generateTokenLiveKitRoleplay(@Body() data: LivekitDTO) {
    if (!data?.userId) {
      throw new BadRequestException('userId is required');
    }
    const profile = (await this.userService.findProfile(data.userId)).data;

    if (!profile) {
      throw new BadRequestException('profile not found');
    }

    const token = await generateTokenRoleplay({
      identity: data.userId,
      name: profile.name,
      room: `roleplay_room_${profile.id}_${randomUUID()}`,
      lessonId: data.lessonId,
      language: profile.nativeLanguage,
      level: profile?.level || 1,
      paymentStatus: profile.paymentStatus,
    });

    // Free-daily + premium-trial gate (mirror generate / learn-path / demo) so the
    // FE can block RolePlay entry when the FREE daily quota is used up or the trial
    // expired. RolePlay time DOES count toward the quota, so it must be gated too.
    const premiumTrial = await this.userService.getPremiumTrialState(data.userId);
    const freeDailyLimit = await this.userService.getFreeDailyLimitState(data.userId);
    return { token, premiumTrial, freeDailyLimit };
  }

  @Post('generate-demo')
  @ApiOperation({
    summary: 'Generate LiveKit token for demo',
    description:
      'Generate LiveKit access token for a user in demo (used in realtime / audio / video)',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async generateTokenLivekiteDemo(@Body() data: LivekitDTO) {
    if (!data?.userId) {
      throw new BadRequestException('userId is required');
    }
    const profile = (await this.userService.findProfile(data.userId)).data;

    if (!profile) {
      throw new BadRequestException('User not found');
    }

    const token = await generateTokenDemo({
      identity: data.userId,
      name: profile.name,
      level: profile.level,
      nativeLanguage: profile.nativeLanguage,
      room: `demo_room_${data.userId}_${randomUUID()}`,
    });

    const premiumTrial = await this.userService.getPremiumTrialState(data.userId);
    const freeDailyLimit = await this.userService.getFreeDailyLimitState(data.userId);
    return { token, premiumTrial, freeDailyLimit };
  }

  @Post('generate-translate')
  @ApiOperation({
    summary: 'Generate LiveKit token for translate live',
    description:
      'Generate LiveKit access token for a user in translate live (used in realtime / audio / video)',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async generateTokenLivekitTranslate(@Body() data: TokenLivekitTranslate) {
    if (!data?.userId) {
      throw new BadRequestException('userId is required');
    }
    const user = (await this.userService.findOne(data.userId)).data;

    if (!user) {
      throw new BadRequestException('User not found');
    }

    // Bootstrap a TRANSLATE FreetalkHistory so the Python `agent-livetranslate`
    // worker has a real `conversationId` to persist each turn against. Mirrors
    // the Freetalk fresh-entry flow: re-entry (resume) reuses the existing id
    // when iOS passes it as `lessonId`; otherwise we create one. iOS Codable
    // only decodes `token`, so the extra `conversationId` field is additive
    // (FE-impact 0).
    let conversationId = data.lessonId;
    if (!conversationId || conversationId <= 0) {
      const created = await this.freetalkService.createConversation({
        userId: data.userId,
        type: FreetalkHistoryType.TRANSLATE,
        name: buildDefaultTranslateName(),
      });
      conversationId = created?.data?.id;
      if (!conversationId) {
        throw new BadRequestException('Failed to bootstrap Translate conversation');
      }
    }

    // Tối ưu #3: nếu user đã setup ngôn ngữ Tutor (profile.responseLanguage,
    // EN/ES/FR/DE/TH) → DỊCH THEO ngôn ngữ Tutor (ưu tiên hơn targetLanguage FE
    // gửi). Chưa setup → giữ targetLanguage FE (vd tiếng mẹ đẻ user chọn).
    const profile = await this.profileRepository
      .findOne({ where: { userId: user.id }, select: ['id', 'responseLanguage'] })
      .catch(() => null);
    const tutorLang = resolveTutorTargetLang(profile?.responseLanguage);
    const targetLanguage = tutorLang ?? data.targetLanguage;

    const token = await generateTokenTranslate({
      identity: user.id.toString(),
      sourceLanguage: data.sourceLanguage,
      targetLanguage,
      room: `translate_room_${user.id}_${randomUUID()}`,
      conversationType: FreetalkHistoryType.TRANSLATE,
      conversationId,
    });

    // Free-daily + premium-trial gate (additive — mirror the other token endpoints).
    // Does NOT touch the locked TRANSLATE agent/dispatch/bootstrap (§1.7); only adds
    // fields to the response so the FE can gate LiveTranslate entry too.
    const premiumTrial = await this.userService.getPremiumTrialState(user.id.toString());
    const freeDailyLimit = await this.userService.getFreeDailyLimitState(user.id.toString());
    return { token, conversationId, premiumTrial, freeDailyLimit };
  }
}
