// Shared by Neema's order scripts: Stripe key checks and argument parsing.

import { loadConfig } from '../src/config.js';
import { stripePayments, type Payments } from '../src/payments.js';

export function parseArgs(argv: string[]) {
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=', 2);
      if (v !== undefined) flags.set(k, v);
      else if (argv[i + 1] && !argv[i + 1].startsWith('--')) flags.set(k, argv[++i]);
      else flags.set(k, true);
    } else positional.push(a);
  }
  const str = (k: string) => (typeof flags.get(k) === 'string' ? (flags.get(k) as string) : undefined);
  return { flags, positional, str, has: (k: string) => flags.has(k) };
}

/** Stripe from server/.env. Live keys need --live, so they are never used by accident. */
export function stripeFromEnv(live: boolean): { payments: Payments; mode: 'test' | 'live' } {
  const key = (process.env.STRIPE_SECRET_KEY ?? '').trim();
  const mode = /^(sk|rk)_test_/.test(key) ? 'test' : /^(sk|rk)_live_/.test(key) ? 'live' : null;
  if (!mode) fail('Set STRIPE_SECRET_KEY in server/.env (a test key starts with sk_test_).');
  if (mode === 'live' && !live) fail('That is a live Stripe key. Add --live to use real orders. Nothing was done.');
  if (mode === 'test' && live) fail('--live was given, but STRIPE_SECRET_KEY is a test key.');
  return { payments: stripePayments({ secretKey: key, webhookSecret: 'whsec_unused', mode: mode! }), mode: mode! };
}

/** Email settings from server/.env, checked the same way as the server. */
export function mailConfigFromEnv() {
  const r = loadConfig({
    ...process.env,
    // These scripts run on Neema's computer and only need the email settings.
    NODE_ENV: 'development',
    ALLOWED_ORIGINS: 'http://localhost:3000',
    STRIPE_SECRET_KEY: 'sk_test_unused',
    STRIPE_WEBHOOK_SECRET: 'whsec_unused',
  });
  if (!r.ok) fail(`Fix these settings in server/.env:\n  - ${r.problems.join('\n  - ')}`);
  return r.config;
}

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
