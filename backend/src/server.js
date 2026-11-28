import { config } from './config.js';
import { createApp } from './app.js';
import { startExpiryJob } from './jobs/expiry.js';

const app = createApp();
app.listen(config.port, () => {
  console.log(`TRUCKhna API listening on http://localhost:${config.port} (${config.isProd ? 'production' : 'development'})`);
  console.log(`Chargily gateway: ${config.chargily.secretKey ? `enabled (${config.chargily.mode}, ${config.chargily.apiBase})` : 'disabled (no CHARGILY_SECRET_KEY)'}`);
});
startExpiryJob();
