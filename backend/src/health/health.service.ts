import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { redis } from 'src/common/redis.client';

@Injectable()
export class HealthService {
  constructor(private readonly dataSource: DataSource) {}

  private memoryUsage() {
    const m = process.memoryUsage();
    return {
      rssMb: Math.round((m.rss / 1024 / 1024) * 100) / 100,
      heapUsedMb: Math.round((m.heapUsed / 1024 / 1024) * 100) / 100,
      heapTotalMb: Math.round((m.heapTotal / 1024 / 1024) * 100) / 100,
      externalMb: Math.round((m.external / 1024 / 1024) * 100) / 100,
    };
  }

  async live() {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async ready() {
    const started = Date.now();
    let db = 'disconnected';
    let redisStatus = 'disconnected';

    try {
      await this.dataSource.query('SELECT 1');
      db = 'connected';
    } catch {
      db = 'disconnected';
    }

    try {
      const pong = await redis.ping();
      redisStatus = pong === 'PONG' ? 'connected' : 'disconnected';
    } catch {
      redisStatus = 'disconnected';
    }

    return {
      status: db === 'connected' && redisStatus === 'connected' ? 'ok' : 'degraded',
      durationMs: Date.now() - started,
      db,
      redis: redisStatus,
      timestamp: new Date().toISOString(),
    };
  }

  async fullHealth() {
    const [live, ready] = await Promise.all([this.live(), this.ready()]);

    return {
      status: ready.status === 'ok' ? 'ok' : 'degraded',
      app: live,
      dependencies: {
        db: ready.db,
        redis: ready.redis,
      },
      memory: this.memoryUsage(),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
