// Neema's production and packing list: paid AWANI orders from Stripe as a
// spreadsheet (CSV). Book sales on the same Stripe account are left out.
//
//   npm run orders:export                       # all AWANI orders (test mode with a test key)
//   npm run orders:export -- --since 2027-01-01
//   npm run orders:export -- --live             # real orders, needs a live key
//
// The file goes in server/exports/, which is never committed: it holds
// customers' names, emails and addresses.

import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ordersCsv } from '../src/admin.js';
import { ORDER_SOURCE } from '../src/checkout.js';
import { orderFromSession } from '../src/orders.js';
import { fail, parseArgs, stripeFromEnv } from './common.js';

const args = parseArgs(process.argv.slice(2));
const { payments, mode } = stripeFromEnv(args.has('live'));

const sinceText = args.str('since');
let since: number | undefined;
if (sinceText) {
  const d = new Date(`${sinceText}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) fail('Use --since YYYY-MM-DD, for example --since 2027-01-01.');
  since = Math.floor(d.getTime() / 1000);
}

const sessions = (await payments.listCompletedSessions(since)).filter((s) => s.metadata.source === ORDER_SOURCE);
const orders = [];
for (const s of sessions) orders.push(orderFromSession(await payments.getCheckoutSession(s.id)));
orders.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

const dir = fileURLToPath(new URL('../exports/', import.meta.url));
mkdirSync(dir, { recursive: true });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Managua' }).format(new Date());
const file = args.str('out') ?? `${dir}awani-orders-${mode}-${today}.csv`;
writeFileSync(file, ordersCsv(orders), { mode: 0o600 });

const pieces = orders.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.quantity, 0), 0);
console.log(`${orders.length} AWANI order(s), ${pieces} piece(s), Stripe ${mode} mode${sinceText ? ` since ${sinceText}` : ''}.`);
console.log(`Saved: ${file}`);
