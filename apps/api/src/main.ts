import 'reflect-metadata';
import { createApp } from './app.factory';
import { loadConfig } from './config/configuration';

async function bootstrap() {
  const config = loadConfig();
  const app = await createApp(config);
  await app.listen(config.port);
  console.log(`API BARODA à l'écoute sur le port ${config.port}`);
}

bootstrap();
