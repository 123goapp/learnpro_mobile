import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { DebugLogService } from './debug-log.service';

@Module({
  imports: [DiscoveryModule],
  providers: [DebugLogService],
})
export class DebugLogModule {}
