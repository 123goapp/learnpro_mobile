import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { CoinService } from '@modules/coin/services/coin.service';
import { UserType } from '@modules/history/entities/history-progress-learning-lesson.entity';
import { UserProgressLessonHistoryService } from '@modules/history/services/progress-lesson.service';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { UserService } from '@modules/user/services/user.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class HintLearningService {
  constructor(
    private readonly openAiService: OpenAIService,
    private readonly userProgressLessonHistoryService: UserProgressLessonHistoryService,
    private readonly coinService: CoinService,
    private readonly userService: UserService,
  ) {}

  async hintLearning(userId: string, lessonId: number) {
    const historiesLearning =
      await this.userProgressLessonHistoryService.getLearningLessonHistoryByUserLessonBlock({
        userId,
        lessonId,
      });

    const lastMessageAI = historiesLearning.filter((message) => message.userType === UserType.AI)[
      historiesLearning.filter((message) => message.userType === UserType.AI).length - 1
    ];

    const promtpHint = this.buildSuggestPrompt(lastMessageAI.text);
    // Bug 2026-06-05 (hint trừ 20): the iOS client ALSO deducts via
    // POST /coins/spend (spend_hint, -10) after receiving the hint. Deducting
    // here too double-charged (-20). FE /coins/spend is the single source of
    // truth → do NOT deduct here.
    return this.openAiService.callPrompt(promtpHint);
  }

  // Bug 2026-06-11 [Demo Learning hint]: FE (LearningTrialViewModel) tự dịch
  // hintText sang nativeLanguage cho DÒNG DƯỚI (TranslateService). Nên backend
  // CHỈ cần trả 1 CÂU GỢI Ý TIẾNG ANH (dòng trên) — KHÔNG phải hướng dẫn bằng
  // tiếng mẹ đẻ như buildSuggestPrompt (gây "Bắt đầu bằng cụm từ...").
  async hintDemo(_userId: string, aiMessage: string) {
    const prompt = this.buildEnglishAnswerHintPrompt(aiMessage);
    return this.openAiService.callPrompt(prompt);
  }

  /** Gợi ý 1 câu trả lời TIẾNG ANH ngắn cho lượt nói của AI (Demo Learning). */
  private buildEnglishAnswerHintPrompt(aiMessage: string): string {
    return `You are a friendly English tutor helping a beginner learner.
The AI tutor just said: "${aiMessage}".
Suggest ONE short, natural ENGLISH sentence the learner could say in reply.
RULES:
- Output ONLY the suggested English sentence in plain text.
- No quotes, no labels, no numbering, no explanation, no translation, no markdown, no emoji.
- Keep it simple and under 15 words.`;
  }

  private buildSuggestPrompt(content: string, motherTongue?: string | 'English'): string {
    return `
            Bạn là một trợ giảng ngôn ngữ. Hãy hướng dẫn cách trả lời câu hỏi sau bằng tiếng Anh: "${content}".
            Toàn bộ hướng dẫn phải bằng **${motherTongue}**.
            **QUY TẮC:**
            * **KHÔNG** viết sẵn câu trả lời hoàn chỉnh. Chỉ hướng dẫn cách làm.
            * Giữ nguyên các thuật ngữ tiếng Anh chuyên môn.
            * Văn phong học thuật, ngắn gọn, trình bày bằng Markdown.
            * Không giải thích về prompt, không dùng emoji.
            * Trả lời ngắn gọn, luôn luôn bắt buộc phải dưới 15 từ
        `;
  }
}
