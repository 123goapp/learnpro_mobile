import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { useContainer } from 'class-validator';
import * as express from 'express';
import basicAuth from 'express-basic-auth';
import { TrimPipe } from 'src/share/pipe/trim-text.pipe';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { appConfig, databaseConfig } from './configs/configs.constants';
import validationOptions from '@share/validators/validation-options';
import { AppLoggerMiddleware } from './share/utils/middleware/logger.middleware';
import { RequestLoggerInterceptor } from './common/interceptors/request-logger.interceptor';
import { OwnershipShadowInterceptor } from './common/interceptors/ownership-shadow.interceptor';
import { HttpMetricsInterceptor } from './observability/metrics/http-metrics.interceptor';
import { initTracing } from './observability/tracing/tracing';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import { redis } from './common/redis.client';
import { Gauge, Histogram } from 'prom-client';

const dbConnectivityGauge = new Gauge({
  name: 'db_connectivity_status',
  help: 'Database connectivity status (1 up, 0 down)',
});

const redisConnectivityGauge = new Gauge({
  name: 'redis_connectivity_status',
  help: 'Redis connectivity status (1 up, 0 down)',
});

const dbQueryDuration = new Histogram({
  name: 'db_query_duration_seconds',
  help: 'Database query duration in seconds',
  labelNames: ['operation'],
  buckets: [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2],
});

const redisCommandDuration = new Histogram({
  name: 'redis_command_duration_seconds',
  help: 'Redis command duration in seconds',
  labelNames: ['command'],
  buckets: [0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2],
});

async function reportDependencyMetrics(dataSource: DataSource) {
  const dbStart = process.hrtime.bigint();
  try {
    await dataSource.query('SELECT 1');
    dbConnectivityGauge.set(1);
  } catch {
    dbConnectivityGauge.set(0);
  } finally {
    const dbSec = Number(process.hrtime.bigint() - dbStart) / 1e9;
    dbQueryDuration.observe({ operation: 'health_check' }, dbSec);
  }

  const redisStart = process.hrtime.bigint();
  try {
    await redis.ping();
    redisConnectivityGauge.set(1);
  } catch {
    redisConnectivityGauge.set(0);
  } finally {
    const redisSec = Number(process.hrtime.bigint() - redisStart) / 1e9;
    redisCommandDuration.observe({ command: 'PING' }, redisSec);
  }
}

async function bootstrap() {
  initTracing();
  const appLogger = new WinstonLoggerService();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: appLogger,
  });

  // // Sử dụng Winston logger
  // const logger = app.get(WINSTON_MODULE_NEST_PROVIDER);
  // app.useLogger(logger);

  // // Đăng ký Global Exception Filter
  // app.useGlobalFilters(new GlobalExceptionFilter(logger));

  app.use(
    ['/api', '/api-json'], // Swagger UI and Swagger spec
    basicAuth({
      challenge: true,
      users: {
        admin: appConfig.passSwagger, // 🔐 Set your Swagger login here
      },
    }),
  );
  app.enableShutdownHooks();
  app.enableCors({
    origin: true, // Hoặc cụ thể: ['http://localhost:3000', 'https://your-app.com'] để secure hơn
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS', // Bao gồm OPTIONS explicit
    allowedHeaders: [
      'Content-Type',
      'Authorization', // Nếu @ApiSecured() dùng header này
      'X-Requested-With', // Common cho AJAX
      // Thêm custom headers nếu endpoint cần (từ ảnh trước: test, type, token, timestamps, key)
      'test',
      'type',
      'token',
      'timestamps',
      'key',
    ],
    exposedHeaders: ['Content-Range'], // Nếu cần expose headers cho client
    credentials: true, // Nếu dùng cookies/session
    maxAge: 86400, // Cache preflight 86400 giây (1 ngày) – browser reuse, không gửi OPTIONS lặp lại
    preflightContinue: false, // Để NestJS handle OPTIONS tự động
  });

  // Log CORS config để debug (tùy chọn)
  // P4 2026-06-21: hạ 10mb→1mb (request JSON thường <50kb; prompt đã @MaxLength) — chống cost-amplification.
  app.use(express.json({ limit: '1mb' }));

  //Nếu server/tường lửa/nginx đóng kết nối sau mỗi request, mỗi request phải re-open TCP và TLS:
  app.use((req, res, next) => {
    res.setHeader('Connection', 'keep-alive');
    next();
  });

  // ========== 5. CACHE-CONTROL CHO TỪNG ENDPOINT ==========
  app.use((req, res, next) => {
    if (req.path.startsWith('now/v1/api')) {
      // Swagger/API docs - cache 5 phút
      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    } else if (req.path.includes('/chat')) {
      // ✅ QUAN TRỌNG: Chat endpoints - NO CACHE
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache'); // HTTP/1.0 backward compat
      res.setHeader('Expires', '0');
    }
    next();
  });

  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  app.setGlobalPrefix(appConfig.apiPrefix);
  app.useGlobalPipes(new TrimPipe());
  app.useGlobalPipes(new ValidationPipe(validationOptions));
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
  app.useGlobalInterceptors(new HttpMetricsInterceptor());
  app.useGlobalInterceptors(new RequestLoggerInterceptor());
  // P2 2026-06-21 SHADOW (quan sát, KHÔNG chặn): log `[IDOR-SHADOW]` khi userId client gửi ≠ token sub
  // → bắt luồng cross-user bất ngờ của FE trước khi bật enforce diện rộng. Đã verify FE: kỳ vọng 0 log.
  app.useGlobalInterceptors(new OwnershipShadowInterceptor());
  const httpLogger = new AppLoggerMiddleware();
  app.use(httpLogger.use.bind(httpLogger));
  const correlationIdMiddleware = new CorrelationIdMiddleware();
  app.use(correlationIdMiddleware.use.bind(correlationIdMiddleware));

  // Swagger configuration – Chỉ dev
  // const config = new DocumentBuilder()
  //   .setTitle('API Document')
  //   .setDescription('The demo project API description')
  //   .setVersion('1.0')
  //   .addBearerAuth()
  //   .build();
  // const document = SwaggerModule.createDocument(app, config);
  // SwaggerModule.setup('api', app, document, {
  //   swaggerOptions: {
  //     persistAuthorization: appConfig.authSwagger
  //   },
  // });
  const config = new DocumentBuilder()
    .setTitle('API Docs')
    .setDescription('API Swagger JSON')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        in: 'header',
      },
      'bearer',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'guard',
        description: 'Set to admin to bypass key validation',
      },
      'guard',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'key',
        description: 'Signed access key',
      },
      'key',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'timestamps',
        description: 'Signed timestamp',
      },
      'timestamps',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);

  // Add common headers to all endpoints so Swagger UI shows inputs per API
  const commonHeaders = [
    {
      name: 'Authorization',
      in: 'header',
      required: false,
      schema: { type: 'string' },
      description: 'Bearer <access_token>',
    },
    {
      name: 'guard',
      in: 'header',
      required: false,
      schema: { type: 'string' },
      description: 'Set to admin to bypass key validation',
    },
    {
      name: 'key',
      in: 'header',
      required: false,
      schema: { type: 'string' },
      description: 'Signed access key',
    },
    {
      name: 'timestamps',
      in: 'header',
      required: false,
      schema: { type: 'string' },
      description: 'Signed timestamp',
    },
    {
      name: 'x-native-language',
      in: 'header',
      required: false,
      schema: { type: 'string' },
      description: 'Native language (default: en)',
    },
  ];

  const paths = document.paths as Record<string, Record<string, unknown>>;
  Object.values(paths).forEach((pathItem) => {
    Object.values(pathItem).forEach((operation) => {
      if (!operation || typeof operation !== 'object') return;
      const opRecord = operation as Record<string, unknown>;
      const params = Array.isArray(opRecord.parameters) ? opRecord.parameters : [];
      commonHeaders.forEach((header) => {
        const exists = params.some(
          (p) =>
            p &&
            typeof p === 'object' &&
            (p as Record<string, unknown>).in === 'header' &&
            (p as Record<string, unknown>).name === header.name,
        );
        if (!exists) {
          params.push(header);
        }
      });
      opRecord.parameters = params;
      opRecord.security = opRecord.security ?? [
        { bearer: [] },
        { guard: [] },
        { key: [] },
        { timestamps: [] },
      ];
    });
  });

  global.swaggerDocument = document;
  SwaggerModule.setup('api', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      tryItOutEnabled: true,
      displayRequestDuration: true,
    },
  });
  const dataSource = app.get(DataSource);

  if (!dataSource.isInitialized) {
    await dataSource.initialize();
  }

  await reportDependencyMetrics(dataSource);
  setInterval(() => {
    reportDependencyMetrics(dataSource).catch(() => undefined);
  }, 60000);

  app.set('trust proxy', true);
  // NOTE: explicit '0.0.0.0' + parseInt — without these, app.listen("3000") binds nothing
  // on certain Linux kernels (no listener on /proc/net/tcp). See linaoi-v3 deploy notes.
  const portNum = parseInt(String(appConfig.port), 10);
  try {
    await app.listen(portNum, '0.0.0.0');
    appLogger.log(`Listening on 0.0.0.0:${portNum}`);
  } catch (err) {
    appLogger.error(`Failed to bind: ${(err as Error).message}`, (err as Error).stack ?? '');
    process.exit(1);
  }
  appLogger.log(`Database connected: ${databaseConfig.database}`);
}
bootstrap();
