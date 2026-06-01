import { Controller, Get, InternalServerErrorException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from 'src/share/constants/common.constants';
import { DataSource } from 'typeorm';

@Controller()
@ApiTags('Root')
export class AppController {
  constructor(private dataSource: DataSource) {}

  @Public()
  @Get()
  async ping(): Promise<{ status: string; time: string; db: string }> {
    try {
      await this.dataSource.query('SELECT 1');
      return {
        status: 'ok',
        time: new Date().toISOString(),
        db: 'connected',
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'DB connection failed';
      throw new InternalServerErrorException({
        status: 'error',
        time: new Date().toISOString(),
        db: 'disconnected',
        error: message,
      });
    }
  }
}
