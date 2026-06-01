import { Injectable, OnModuleInit } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

const WRAPPED = Symbol('debug_method_wrapped');
type AnyFn = (...args: unknown[]) => unknown;

@Injectable()
export class DebugLogService implements OnModuleInit {
  private readonly logger = new WinstonLoggerService();

  constructor(private readonly discovery: DiscoveryService) {}

  onModuleInit() {
    const providers = this.discovery.getProviders();
    const controllers = this.discovery.getControllers();

    [...providers, ...controllers].forEach((wrapper) => {
      const instance = wrapper.instance as Record<string, AnyFn> | undefined;
      const metatype = wrapper.metatype as { name?: string } | undefined;
      const className = metatype?.name;

      if (!instance || !className) return;
      if (!this.shouldWrapClass(className)) return;

      Object.getOwnPropertyNames(instance).forEach((methodName) => {
        const original = instance[methodName];
        if (typeof original !== 'function') return;
        if (original[WRAPPED]) return;
        if (methodName === 'constructor') return;

        const wrapped = this.wrapMethod(className, methodName, original);
        this.copyMetadata(original, wrapped);
        wrapped[WRAPPED] = true;
        instance[methodName] = wrapped;
      });
    });
  }

  private shouldWrapClass(className: string) {
    if (className === 'WinstonLoggerService') return false;
    if (className === 'DebugLogService') return false;
    if (className.endsWith('Service')) return true;
    if (className.endsWith('Controller')) return true;
    return false;
  }

  private isThenable(value: unknown): value is Promise<unknown> {
    return !!value && typeof (value as { then?: unknown }).then === 'function';
  }

  private wrapMethod(className: string, methodName: string, original: AnyFn) {
    return (...args: unknown[]) => {
      const startedAt = Date.now();
      this.logger.debug(`[AOP] -> ${className}.${methodName} args=${this.safeStringify(args)}`);
      try {
        const result = original(...args);
        if (this.isThenable(result)) {
          return result
            .then((res: unknown) => {
              const ms = Date.now() - startedAt;
              this.logger.debug(`[AOP] <- ${className}.${methodName} (${ms}ms)`);
              return res;
            })
            .catch((err: unknown) => {
              const ms = Date.now() - startedAt;
              this.logger.error(
                `[AOP] !! ${className}.${methodName} (${ms}ms)`,
                err instanceof Error ? (err.stack ?? err.message) : String(err),
              );
              throw err;
            });
        }
        const ms = Date.now() - startedAt;
        this.logger.debug(`[AOP] <- ${className}.${methodName} (${ms}ms)`);
        return result;
      } catch (err: unknown) {
        const ms = Date.now() - startedAt;
        this.logger.error(
          `[AOP] !! ${className}.${methodName} (${ms}ms)`,
          err instanceof Error ? (err.stack ?? err.message) : String(err),
        );
        throw err;
      }
    };
  }

  private copyMetadata(source: AnyFn, target: AnyFn) {
    if (typeof Reflect === 'undefined' || typeof Reflect.getOwnMetadataKeys !== 'function') {
      return;
    }
    const keys = Reflect.getOwnMetadataKeys(source);
    keys.forEach((key) => {
      const value = Reflect.getOwnMetadata(key, source);
      Reflect.defineMetadata(key, value, target);
    });
  }

  private safeStringify(value: unknown, maxLen = 5000) {
    try {
      const str = JSON.stringify(value);
      if (str.length > maxLen) return `${str.slice(0, maxLen)}...<truncated>`;
      return str;
    } catch {
      return '<non-serializable>';
    }
  }
}
