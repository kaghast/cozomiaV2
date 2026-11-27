import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { type Server, type ServerOptions } from 'socket.io';
import { AppModule } from './app.module.js';
import { type AppConfig } from './config/env.js';
import { ProblemDetailsFilter } from './common/http/problem.filter.js';
import { PinoNestLogger } from './common/logging/logger.js';
import { RedisService } from './common/redis/redis.module.js';

import { API_PREFIX_PATH as API_PREFIX } from './common/storage/paths.js';

export { API_PREFIX };

/** Builds the fully configured HTTP application (used by main.ts and integration tests). */
export async function createApp(config: AppConfig, logger: Logger): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config, logger), {
    logger: new PinoNestLogger(logger),
    bufferLogs: false,
    // Raw body kept for webhook signature checks (WhatsApp X-Hub-Signature-256).
    rawBody: true,
  });

  app.set('trust proxy', config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming.length <= 64 ? incoming : crypto.randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url?.startsWith(`/${API_PREFIX}/health`) ?? false },
      // Keep access logs lean: no headers (cookies/tokens), no query strings (may carry tokens).
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, path: req.url.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ status: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['content-type', 'authorization', 'x-csrf-token', 'x-client', 'x-request-id', 'accept-language', 'idempotency-key', 'x-chat-token'],
    // content-disposition: file name + inline/attachment for authenticated downloads (fetch + blob).
    exposedHeaders: ['x-request-id', 'content-disposition'],
    maxAge: 600,
  });
  app.useWebSocketAdapter(new CorsIoAdapter(app, config.corsOrigins, app.get(RedisService)));
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new ProblemDetailsFilter(logger));
  app.enableShutdownHooks();

  if (config.OPENAPI_ENABLED) {
    SwaggerModule.setup('api/docs', app, buildOpenApiDocument(app), { jsonDocumentUrl: 'api/docs/openapi.json' });
  }
  return app;
}

export function buildOpenApiDocument(app: INestApplication) {
  const doc = new DocumentBuilder()
    .setTitle('Cozomia API')
    .setDescription('Cozomia platform API v1. Errors use RFC 9457 problem+json with a stable `code`.')
    .setVersion('1.0.0')
    .addBearerAuth()
    .addCookieAuth('cz_at')
    .build();
  return SwaggerModule.createDocument(app, doc);
}

/** Socket.IO with the same origin allow-list as HTTP (cookies are sent cross-site to api.*). */
class CorsIoAdapter extends IoAdapter {
  constructor(
    app: INestApplication,
    private readonly origins: string[],
    private readonly redis: RedisService,
  ) {
    super(app);
  }

  override createIOServer(port: number | undefined, options?: ServerOptions): Server {
    const server = super.createIOServer(port, {
      ...(options as ServerOptions),
      cors: { origin: this.origins, credentials: true },
      // Small payloads only; chat text and events, never uploads.
      maxHttpBufferSize: 64 * 1024,
    } as ServerOptions) as Server;
    // Redis adapter: rooms and emits span every api replica (chat, inbox, notifications).
    if (this.redis.client) server.adapter(createAdapter(this.redis.duplicate(), this.redis.duplicate()));
    return server;
  }
}
