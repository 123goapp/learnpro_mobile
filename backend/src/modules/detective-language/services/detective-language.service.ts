import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { loadModule } from 'cld3-asm';

export interface LanguageDetectResult {
  language: string;
  probability: number;
  isReliable: boolean;
}
@Injectable()
export class DetectiveLanguageService implements OnModuleInit, OnModuleDestroy {
  private identifier: any;

  async onModuleInit() {
    const cldFactory = await loadModule({ timeout: 5000 });

    // minBytes = 0, maxBytes = 1000
    // đủ cho message/user input ngắn, tránh xử lý text quá dài không cần thiết
    this.identifier = cldFactory.create(0, 1000);
  }

  onModuleDestroy() {
    this.identifier?.dispose?.();
  }

  detect(text: string): LanguageDetectResult {
    const cleanText = text?.trim();

    if (!cleanText || cleanText.length < 3) {
      return {
        language: 'und',
        probability: 0,
        isReliable: false,
      };
    }

    const result = this.identifier.findLanguage(cleanText);

    return {
      language: result.language || 'und', // en, vi, th...
      probability: result.probability ?? 0,
      isReliable: Boolean(result.is_reliable),
    };
  }

  detectSafe(text: string): LanguageDetectResult {
    const result = this.detect(text);

    if (!result.isReliable || result.probability < 0.7) {
      return {
        language: 'und',
        probability: result.probability,
        isReliable: false,
      };
    }

    return result;
  }
}
