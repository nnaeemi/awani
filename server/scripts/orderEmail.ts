// Sends one customer an update about their order. Shows the email first;
// only sends with --send. Stripe remembers what was sent.
//
//   npm run orders:email -- cs_... --stage production
//   npm run orders:email -- cs_... --stage production --send
//   npm run orders:email -- cs_... --stage shipped --carrier usps --tracking 9400... --send
//
// Carriers: usps, ups, fedex, dhl, canadapost. Add --again to resend, and
// --live for real orders (needs a live key). The order ID (cs_...) is in the
// CSV export's "Order" column.

import { planOrderEmail, type Stage } from '../src/admin.js';
import { createMailer } from '../src/mailer.js';
import { orderFromSession } from '../src/orders.js';
import { fail, mailConfigFromEnv, parseArgs, stripeFromEnv } from './common.js';

const args = parseArgs(process.argv.slice(2));
const sessionId = args.positional[0] ?? '';
if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) fail('Give the order ID first, for example: npm run orders:email -- cs_test_... --stage shipped');
const stage = args.str('stage') as Stage | undefined;
if (stage !== 'production' && stage !== 'shipped') fail('Add --stage production or --stage shipped.');

const { payments } = stripeFromEnv(args.has('live'));
const config = mailConfigFromEnv();
const order = orderFromSession(await payments.getCheckoutSession(sessionId));
const plan = planOrderEmail(order, stage, {
  tracking: args.str('tracking'),
  carrier: args.str('carrier'),
  again: args.has('again'),
  from: config.mailFrom,
  replyTo: config.contactTo,
});
if (!plan.ok) fail(plan.reason);

const { mail } = plan;
console.log(`To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
if (!args.has('send')) {
  console.log('Not sent. Add --send to send it.');
  process.exit(0);
}
await createMailer(config).send(mail);
if (config.mailMode === 'smtp') {
  if (order.paymentIntentId) await payments.markPayment(order.paymentIntentId, plan.mark);
  console.log('Sent, and noted on the order in Stripe.');
} else {
  console.log('MAIL_MODE=console: printed above, not sent, and not marked as sent.');
}
