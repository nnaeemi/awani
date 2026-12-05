// Starts the AWANI server. Refuses to start if any setting is wrong.

import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { CATALOG_ITEMS } from './catalog.generated.js';
import { createMailer } from './mailer.js';
import { stripePayments } from './payments.js';

const result = loadConfig(process.env);
if (!result.ok) {
  console.error('The AWANI server cannot start. Fix these settings:');
  for (const problem of result.problems) console.error(`  - ${problem}`);
  process.exit(1);
}

const { config } = result;
const missingPrices = CATALOG_ITEMS.filter((i) => !i.prices[config.stripe.mode]).map((i) => i.sku);
if (missingPrices.length > 0) {
  const message = `No Stripe ${config.stripe.mode} prices for: ${missingPrices.join(', ')}. Run "npm run sync-catalog -- --apply".`;
  if (config.production) {
    console.error(`The AWANI server cannot start. ${message}`);
    process.exit(1);
  }
  console.warn(`Checkout is not ready. ${message}`);
}
const app = createApp({ config, mailer: createMailer(config), payments: stripePayments(config.stripe) });

const server = app.listen(config.port, () => {
  console.log(
    `AWANI server on port ${config.port} (${config.production ? 'production' : 'development'}, email: ${config.mailMode}, Stripe: ${config.stripe.mode}).`,
  );
  if (config.mailMode === 'console') console.log('Emails are printed here, not sent.');
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
