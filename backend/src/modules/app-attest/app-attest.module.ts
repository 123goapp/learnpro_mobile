import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppAttestKey } from './entities/app-attest-key.entity';
import { AppAttestService } from './services/app-attest.service';
import { AppAttestController } from './controllers/app-attest.controller';
import { AppAttestGuard } from './guards/app-attest.guard';

/**
 * 2026-06-23 — App Attest (mục 3 security audit). RedisModule + JwtModule (AuthGuard) đều @Global;
 * WinstonLoggerService instantiate trực tiếp. AppAttestGuard đăng ký APP_GUARD ở app.module (monitor).
 */
@Module({
  imports: [TypeOrmModule.forFeature([AppAttestKey])],
  controllers: [AppAttestController],
  providers: [AppAttestService, AppAttestGuard],
  exports: [AppAttestService, AppAttestGuard],
})
export class AppAttestModule {}
