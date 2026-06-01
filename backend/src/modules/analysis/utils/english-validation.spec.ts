import {
  inferFolderItemType,
  isEnglishText,
  isEnglishWord,
  normalizeSentence,
  normalizeWord,
} from './english-validation';
import { FolderItemType } from '../../../common/enums/folder-item-type.enum';

describe('english-validation', () => {
  it('validates English word', () => {
    expect(isEnglishWord('apple')).toBe(true);
    expect(isEnglishWord('apple-juice')).toBe(true);
    expect(isEnglishWord('xin chào')).toBe(false);
    expect(isEnglishWord('123')).toBe(false);
  });

  it('validates English text', () => {
    expect(isEnglishText('I go to school every day.')).toBe(true);
    expect(isEnglishText('Xin chào')).toBe(false);
    expect(isEnglishText('😀😀')).toBe(false);
  });

  it('infers type by whitespace', () => {
    expect(inferFolderItemType('hello')).toBe(FolderItemType.WORD);
    expect(inferFolderItemType('hello world')).toBe(FolderItemType.SENTENCE);
  });

  it('normalizes text', () => {
    expect(normalizeWord(' Apple ')).toBe('apple');
    expect(normalizeSentence('Hello   world ')).toBe('Hello world');
  });
});
