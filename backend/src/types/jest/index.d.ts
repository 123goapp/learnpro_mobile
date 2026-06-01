/* Minimal Jest globals for typechecking without @types/jest */
declare const describe: (name: string, fn: () => void) => void;
declare const it: (name: string, fn: () => void | Promise<void>) => void;
declare const test: (name: string, fn: () => void | Promise<void>) => void;
declare const beforeAll: (fn: () => void | Promise<void>) => void;
declare const beforeEach: (fn: () => void | Promise<void>) => void;
declare const afterAll: (fn: () => void | Promise<void>) => void;
declare const afterEach: (fn: () => void | Promise<void>) => void;

type JestMock<TArgs extends unknown[] = unknown[], TReturn = unknown> = {
  (...args: TArgs): TReturn;
  mockResolvedValue(value: Awaited<TReturn>): JestMock<TArgs, TReturn>;
  mockResolvedValueOnce(value: Awaited<TReturn>): JestMock<TArgs, TReturn>;
  mockRejectedValue(value: unknown): JestMock<TArgs, TReturn>;
  mockReturnValue(value: TReturn): JestMock<TArgs, TReturn>;
  mockReturnValueOnce(value: TReturn): JestMock<TArgs, TReturn>;
  mockReturnThis(): JestMock<TArgs, TReturn>;
  mockImplementation(fn: (...args: TArgs) => TReturn): JestMock<TArgs, TReturn>;
  mockImplementationOnce(fn: (...args: TArgs) => TReturn): JestMock<TArgs, TReturn>;
};

type JestMatchers = {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeDefined(): void;
  toBeGreaterThan(expected: number): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toBeNull(): void;
  toBeUndefined(): void;
  toContain(expected: unknown): void;
  toHaveLength(expected: number): void;
  toMatch(expected: RegExp | string): void;
  toThrow(expected?: unknown): void;
  toBeCloseTo(expected: number, precision?: number): void;
  toBeInstanceOf(expected: new (...args: never[]) => unknown): void;
  toHaveBeenCalled(): void;
  toHaveBeenCalledWith(...args: unknown[]): void;
};

declare interface JestExpect {
  <T = unknown>(
    value: T,
  ): {
    not: JestMatchers;
    rejects: JestMatchers;
  } & JestMatchers;
}

declare namespace Express {
  namespace Multer {
    interface File {
      buffer: Buffer;
      originalname: string;
      path?: string;
      size?: number;
    }
  }
}

declare const expect: JestExpect;

declare const jest: {
  fn: <T extends (...args: any[]) => any>(
    implementation?: T,
  ) => JestMock<Parameters<T>, ReturnType<T>>;
  spyOn: <T, K extends keyof T>(obj: T, method: K) => any;
  clearAllMocks(): void;
};
