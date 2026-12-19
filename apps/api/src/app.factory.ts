import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppConfig } from './config/configuration';
import { RedisIoAdapter } from './redis/redis-io.adapter';

export async function createApp(config: AppConfig): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    logger: config.nodeEnv === 'test' ? false : ['log', 'warn', 'error'],
  });
  app.set('trust proxy', 1); // derrière Nginx : l'adresse IP réelle sert à la limitation de débit
  app.use(helmet());
  app.useBodyParser('json', { limit: '20kb' });
  // Aucune route n'accepte de fichier, de photo, de vidéo ou de message vocal : seul le JSON est lu.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const type = req.headers['content-type'];
    if (type && !/^application\/json\b/i.test(type)) {
      res.status(415).json({ statusCode: 415, message: 'BARODA n’accepte aucun envoi de fichier ou de média.' });
      return;
    }
    next();
  });
  app.setGlobalPrefix('v1');
  if (config.adminOrigin) {
    app.enableCors({ origin: config.adminOrigin, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'], maxAge: 600 });
  }
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useWebSocketAdapter(new RedisIoAdapter(app, config.redisUrl));
  app.enableShutdownHooks();
  return app;
}
