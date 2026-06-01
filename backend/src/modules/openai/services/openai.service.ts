import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import type {
  ChatCompletionChunk,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionCreateParamsStreaming,
} from 'openai/resources/chat/completions';

const DEFAULT_MODEL = 'gpt-5.4-nano-2026-03-17';
const MAX_RETRIES = 3;

@Injectable()
export class OpenAIService {
  private readonly openai: OpenAI;

  constructor(private readonly logger: WinstonLoggerService) {
    this.openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }

  async callPrompt(
    prompt: string,
    options?: {
      model?: string;
      system?: string;
      temperature?: number;
      max_completion_tokens?: number;
      response_format?: ChatCompletionCreateParamsNonStreaming['response_format'];
    },
  ): Promise<string> {
    const finalModel = options?.model || process.env.MODEL_MML_OPENAI || DEFAULT_MODEL;

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        const messages = [];
        if (options?.system !== undefined) {
          messages.push({ role: 'system', content: options.system });
        }
        messages.push({ role: 'user', content: prompt });

        const request: ChatCompletionCreateParamsNonStreaming = {
          model: finalModel,
          messages,
        };
        if (options?.temperature !== undefined) {
          request.temperature = options.temperature;
        }
        if (options?.max_completion_tokens !== undefined) {
          request.max_completion_tokens = options.max_completion_tokens;
        }
        if (options?.response_format !== undefined) {
          request.response_format = options.response_format;
        }

        const response = await this.openai.chat.completions.create({
          ...request,
        });

        this.logger.log(`Response call GPT: ${JSON.stringify(response)}`);

        const content = response?.choices?.[0]?.message?.content?.trim();
        if (!content) {
          throw new Error('OpenAI empty response');
        }
        return content;
      } catch (err) {
        lastError = err;
        if (attempt >= MAX_RETRIES) break;
        const delayMs = 250 * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    throw lastError instanceof Error ? lastError : new Error('OpenAI call failed after retries');
  }

  async streamPrompt(
    prompt: string,
    options?: {
      model?: string;
      system?: string;
      temperature?: number;
      max_completion_tokens?: number;
      response_format?: ChatCompletionCreateParamsNonStreaming['response_format'];
      onToken?: (token: string) => void;
    },
  ): Promise<string> {
    const finalModel = options?.model || process.env.MODEL_MML_OPENAI || DEFAULT_MODEL;

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        const messages = [];
        if (options?.system !== undefined) {
          messages.push({ role: 'system', content: options.system });
        }
        messages.push({ role: 'user', content: prompt });

        const request: ChatCompletionCreateParamsStreaming = {
          model: finalModel,
          messages,
          stream: true,
        };
        if (options?.temperature !== undefined) {
          request.temperature = options.temperature;
        }
        if (options?.max_completion_tokens !== undefined) {
          request.max_completion_tokens = options.max_completion_tokens;
        }
        if (options?.response_format !== undefined) {
          request.response_format = options.response_format;
        }

        const response = await this.openai.chat.completions.create(request);

        let content = '';
        for await (const chunk of response as AsyncIterable<ChatCompletionChunk>) {
          const token = chunk?.choices?.[0]?.delta?.content;
          if (!token) continue;
          content += token;
          options?.onToken?.(token);
        }

        const trimmed = content.trim();
        if (!trimmed) {
          throw new Error('OpenAI empty response');
        }
        return trimmed;
      } catch (err) {
        lastError = err;
        if (attempt >= MAX_RETRIES) break;
        const delayMs = 250 * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    throw lastError instanceof Error ? lastError : new Error('OpenAI call failed after retries');
  }
}
