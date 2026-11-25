import { createApp } from './bootstrap.js';
import { loadConfig } from './config/env.js';
import { createLogger } from './common/logging/logger.js';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL, !config.isProduction && process.stdout.isTTY);

const app = await createApp(config, logger);
await app.listen(config.PORT, '0.0.0.0');
logger.info({ port: config.PORT, env: config.APP_ENV }, 'Cozomia API listening');
