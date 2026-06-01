import { FolderItemType } from '../../../common/enums/folder-item-type.enum';
import { BadRequestException } from '@nestjs/common';
const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}]/u;

export function isEnglishWord(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 64) return false;

  // Cho phép chữ cái, dấu gạch nối và dấu nháy đơn ở giữa từ
  // Không bắt đầu hoặc kết thúc bằng dấu đặc biệt
  const wordRegex = /^[A-Za-z]+(?:['-]?[A-Za-z]+)*$/;
  return wordRegex.test(trimmed);
}

export function isEnglishText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // 1. Loại bỏ emoji nếu cần thiết (tùy vào logic EMOJI_REGEX của bạn)
  if (typeof EMOJI_REGEX !== 'undefined' && EMOJI_REGEX.test(trimmed)) return false;

  // 2. Kiểm tra xem có chứa ký tự từ các bảng chữ cái khác không (Ví dụ: Nhật, Trung, Hàn, Ả Rập)
  // Unicode range cho Latin (bao gồm cả dấu câu tiếng Anh) thường là \u0000-\u007F
  const nonLatinRegex = /[^\x20-\x7E\s]/;
  if (nonLatinRegex.test(trimmed)) return false;

  // 3. Tính toán tỉ lệ chữ cái trên tổng số ký tự (không tính khoảng trắng)
  const letters = (trimmed.match(/[A-Za-z]/g) || []).length;
  const totalCharsNoSpace = trimmed.replace(/\s/g, '').length;

  if (totalCharsNoSpace === 0) return false;

  // Tỉ lệ 50% là hợp lý để tránh các chuỗi chỉ toàn ký tự đặc biệt "!!!@@#$%"
  // Nhưng với câu cực ngắn như "Hi!", "Go!", ta nên nới lỏng hoặc check số lượng letters > 0
  return letters > 0 && letters / totalCharsNoSpace >= 0.5;
}

export function inferFolderItemType(text: string): FolderItemType {
  const normalized = text.trim();

  if (!normalized) {
    return FolderItemType.WORD;
  }

  const words = normalized.split(/\s+/).filter(Boolean);

  const hasSentenceEnding = /[.!?。！？]$/.test(normalized);

  if (hasSentenceEnding || words.length > 1) {
    return FolderItemType.SENTENCE;
  }

  return FolderItemType.WORD;
}

export function normalizeWord(text: string): string {
  return text.trim().toLowerCase();
}

export function normalizeSentence(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+[.!?]*/g) ?? [];
  return matches
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 20);
}

export function assertEnglishWord(text: string): void {
  if (!isEnglishWord(text)) {
    throw new BadRequestException('Text must be a valid English word');
  }
}
