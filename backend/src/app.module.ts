import { AnalysisModule } from '@modules/analysis/analysis.module';
import { AzurePronunciationModule } from '@modules/azure-pronunciation/azure-pronunciation.module';
import { ChatRoleplayLivekitModule } from '@modules/chat-roleplay-livekit/chat-roleplay-livekit.module';
import { CoinModule } from '@modules/coin/coin.module';
import { EvaluationModule } from '@modules/evaluation/evaluation.module';
import { FolderModule } from '@modules/folder/folder.module';
import { FreetalkModule } from '@modules/freetalk/freetalk.module';
import { HistoryModule } from '@modules/history/history.module';
import { LearningModule } from '@modules/learning/learning.module';
import { LessonsModule } from '@modules/lessons/lessons.module';
import { OpenAIModule } from '@modules/openai/openai.module';
import { RankModule } from '@modules/rank/rank.module';
import { RoleplayLivekitModule } from '@modules/role-play-livekit/role-play-livekit.module';
import { SpeaksModule } from '@modules/speaks/speaks.module';
import { StepModule } from '@modules/step/step.module';
import { StreakModule } from '@modules/streak/streak.module';
import { TokenLiveKitModule } from '@modules/token-livekit/token-livekit.module';
import { TokenUsageModule } from '@modules/token-usage/token-usage.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { SessionRevocationInterceptor } from './common/interceptors/session-revocation.interceptor';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppAttestModule } from './modules/app-attest/app-attest.module';
import { AppAttestGuard } from './modules/app-attest/guards/app-attest.guard';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { DataSource, DataSourceOptions } from 'typeorm';
import { CacheModule } from './common/cache/cache.module';
import { DebugLogModule } from './common/logging/debug-log.module';
import { validateEnv } from './configs/env.validation';
import { AppController } from './controller/app.controller';
import { TypeOrmConfigService } from './database/typeorm-config.service';
import { FirebaseModule } from './firebase/firebase.module';
import { AuthModule } from './modules/auth/auth.module';
import { CharacterModule } from './modules/character/character.module';
import { DeviceModule } from './modules/device/device.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { PaymentModule } from './modules/payment/payment.module';
import { ProfileModule } from './modules/profile/profile.module';
import { ReportModule } from './modules/report/report.module';
import { SessionModule } from './modules/session/session.module';
import { SurveyModule } from './modules/survey/survey.module';
import { UserModule } from './modules/user/user.module';
import { RedisModule } from './redis/redis.module';
import { DetectiveLanguageModule } from '@modules/detective-language/detective-languag.module';
import { TrackingServerModule } from '@modules/traking-server/tracking-server.module';
import { SupportChatModule } from '@modules/support-chat/support-chat.module';
import { HealthModule } from './health/health.module';
import { AgentContextModule } from '@modules/agent-context/agent-context.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60,
        limit: 120,
      },
    ]),
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    PrometheusModule.register({
      path: '/metrics',
    }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const privateKey = Buffer.from(configService.get<string>('JWT_PRIVATE_KEY') || '', 'base64')
          .toString('utf-8')
          .replace(/\\n/g, '\n');
        const publicKey = Buffer.from(configService.get<string>('JWT_PUBLIC_KEY') || '', 'base64')
          .toString('utf-8')
          .replace(/\\n/g, '\n');

        return {
          privateKey,
          publicKey,
          signOptions: { algorithm: 'RS256' },
          verifyOptions: { algorithms: ['RS256'] },
        };
      },
    }),
    TypeOrmModule.forRootAsync({
      useClass: TypeOrmConfigService,
      dataSourceFactory: async (options: DataSourceOptions) => {
        return new DataSource(options).initialize();
      },
    }),
    RedisModule,
    DebugLogModule,
    CacheModule,
    FirebaseModule,
    AuthModule,
    UserModule,
    DeviceModule,
    CharacterModule,
    ProfileModule,
    SurveyModule,
    FeedbackModule,
    ReportModule,
    SessionModule,
    PaymentModule,
    LearningModule,
    HistoryModule,
    RoleplayLivekitModule,
    TokenLiveKitModule,
    TokenUsageModule,
    ChatRoleplayLivekitModule,
    AzurePronunciationModule,
    EvaluationModule,
    LessonsModule,
    OpenAIModule,
    CoinModule,
    StreakModule,
    RankModule,
    SpeaksModule,
    StepModule,
    AnalysisModule,
    FolderModule,
    FreetalkModule,
    DetectiveLanguageModule,
    TrackingServerModule,
    SupportChatModule,
    HealthModule,
    AgentContextModule,
    AppAttestModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // 2026-06-23: App Attest guard GLOBAL (mục 3) — MONITOR mặc định (chỉ log; enforce qua env
    // APP_ATTEST_ENFORCE). Chưa cấu hình Team/Bundle ID → no-op (fail-open).
    {
      provide: APP_GUARD,
      useClass: AppAttestGuard,
    },
    // Mục 4b 2026-06-21: session-revocation (SHADOW mặc định) — revoke access token qua session Redis.
    {
      provide: APP_INTERCEPTOR,
      useClass: SessionRevocationInterceptor,
    },
  ],
})
export class AppModule {}
