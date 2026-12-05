// Starts the AWANI server. Refuses to start if any setting is wrong.

import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createMailer } from './mailer.js';

const result = loadConfig(process.env);
if (!result.ok) {
  console.error('The AWANI server cannot start. Fix these settings:');
  for (const problem of result.problems) console.error(`  - ${problem}`);
  process.exit(1);
}

const { config } = result;
const app = createApp({ config, mailer: createMailer(config) });

const server = app.listen(config.port, () => {
  console.log(
    `AWANI server on port ${config.port} (${config.production ? 'production' : 'development'}, email: ${config.mailMode}).`,
  );
  if (config.mailMode === 'console') console.log('Emails are printed here, not sent.');
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
