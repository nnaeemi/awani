// Settings, read once at startup. If anything is missing or wrong the server
// refuses to start and lists every problem, so a bad deploy fails loudly
// instead of half-working.

export type MailMode = 'console' | 'smtp';

export interface SmtpSettings {
  host: string;
  port: number;
  /** true for port 465 (TLS from the start), false for 587 (STARTTLS, required). */
  secure: boolean;
  user: string;
  pass: string;
}

export type StripeMode = 'test' | 'live';

export interface StripeSettings {
  secretKey: string;
  webhookSecret: string;
  mode: StripeMode;
}

export interface Config {
  production: boolean;
  port: number;
  allowedOrigins: string[];
  mailMode: MailMode;
  contactTo: string;
  mailFrom: string;
  smtp: SmtpSettings | null;
  /** Where AWANI's order alerts go. Defaults to CONTACT_TO. */
  ordersTo: string;
  /** The public site, for Stripe's return links and image addresses. */
  siteUrl: string;
  stripe: StripeSettings;
}

export type ConfigResult = { ok: true; config: Config } | { ok: false; problems: string[] };

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
/** "Name <address>" or a bare address. */
const FROM = /^(?:[^<>\r\n]{1,80} )?<?([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)>?$/;

export function loadConfig(env: NodeJS.ProcessEnv): ConfigResult {
  const problems: string[] = [];
  const get = (key: string) => (env[key] ?? '').trim();

  const nodeEnv = get('NODE_ENV') || 'development';
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    problems.push(`NODE_ENV must be development, production or test (got "${nodeEnv}").`);
  }
  const production = nodeEnv === 'production';

  const portText = get('PORT') || '8790';
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push(`PORT must be a port number (got "${portText}").`);

  const allowedOrigins = get('ALLOWED_ORIGINS')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (allowedOrigins.length === 0) problems.push('ALLOWED_ORIGINS is required: the sites allowed to call the server.');
  for (const origin of allowedOrigins) {
    let url: URL | null = null;
    try {
      url = new URL(origin);
    } catch {
      problems.push(`ALLOWED_ORIGINS: "${origin}" is not a web address.`);
      continue;
    }
    if (url.origin !== origin) problems.push(`ALLOWED_ORIGINS: write "${url.origin}" (no path or trailing slash), not "${origin}".`);
    if (production && url.protocol !== 'https:') problems.push(`ALLOWED_ORIGINS: "${origin}" must use https in production.`);
  }

  const modeText = get('MAIL_MODE') || 'console';
  const mailMode = modeText as MailMode;
  if (modeText !== 'console' && modeText !== 'smtp') problems.push(`MAIL_MODE must be console or smtp (got "${modeText}").`);
  if (production && mailMode === 'console') problems.push('MAIL_MODE=console only prints emails. Production must use MAIL_MODE=smtp.');

  const contactTo = get('CONTACT_TO');
  if (!contactTo) problems.push('CONTACT_TO is required: the inbox that receives contact messages.');
  else if (!EMAIL.test(contactTo)) problems.push(`CONTACT_TO is not an email address (got "${contactTo}").`);

  const mailFrom = get('MAIL_FROM');
  if (!mailFrom) problems.push('MAIL_FROM is required, for example "AWANI <hello@awani.earth>".');
  else if (!FROM.test(mailFrom)) problems.push(`MAIL_FROM must look like "AWANI <hello@awani.earth>" (got "${mailFrom}").`);

  let smtp: SmtpSettings | null = null;
  if (mailMode === 'smtp') {
    const host = get('SMTP_HOST');
    const smtpPortText = get('SMTP_PORT') || '465';
    const smtpPort = Number(smtpPortText);
    const user = get('SMTP_USER');
    const pass = env.SMTP_PASS ?? '';
    if (!host) problems.push('SMTP_HOST is required when MAIL_MODE=smtp.');
    if (smtpPort !== 465 && smtpPort !== 587) problems.push(`SMTP_PORT must be 465 or 587 (got "${smtpPortText}"). Both are encrypted.`);
    if (!user) problems.push('SMTP_USER is required when MAIL_MODE=smtp.');
    if (!pass) problems.push('SMTP_PASS is required when MAIL_MODE=smtp.');
    smtp = { host, port: smtpPort, secure: smtpPort === 465, user, pass };
  }

  const ordersTo = get('ORDERS_TO') || contactTo;
  if (get('ORDERS_TO') && !EMAIL.test(ordersTo)) problems.push(`ORDERS_TO is not an email address (got "${ordersTo}").`);

  const siteUrl = (get('SITE_URL') || allowedOrigins[0] || '').replace(/\/$/, '');
  if (!siteUrl) problems.push('SITE_URL is required: the public address of the site, for example https://awani.earth.');
  else {
    try {
      const url = new URL(siteUrl);
      if (production && url.protocol !== 'https:') problems.push(`SITE_URL must use https in production (got "${siteUrl}").`);
    } catch {
      problems.push(`SITE_URL is not a web address (got "${siteUrl}").`);
    }
  }

  // Stripe. No fake checkout: without these the server does not start.
  const secretKey = get('STRIPE_SECRET_KEY');
  const webhookSecret = get('STRIPE_WEBHOOK_SECRET');
  let stripeMode: StripeMode = 'test';
  if (!secretKey) problems.push('STRIPE_SECRET_KEY is required (a test key starts with sk_test_).');
  else if (/^(sk|rk)_test_/.test(secretKey)) stripeMode = 'test';
  else if (/^(sk|rk)_live_/.test(secretKey)) stripeMode = 'live';
  else problems.push('STRIPE_SECRET_KEY does not look like a Stripe secret key (sk_test_... or sk_live_...).');
  if (secretKey.startsWith('pk_')) problems.push('STRIPE_SECRET_KEY is a publishable key (pk_). Use the secret key.');
  if (stripeMode === 'live' && !production) problems.push('Live Stripe keys only run with NODE_ENV=production. Use a test key on this computer.');
  if (!webhookSecret) problems.push('STRIPE_WEBHOOK_SECRET is required (starts with whsec_). Locally, "stripe listen" prints one.');
  else if (!webhookSecret.startsWith('whsec_')) problems.push('STRIPE_WEBHOOK_SECRET should start with whsec_.');

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    config: {
      production,
      port,
      allowedOrigins,
      mailMode,
      contactTo,
      mailFrom,
      smtp,
      ordersTo,
      siteUrl,
      stripe: { secretKey, webhookSecret, mode: stripeMode },
    },
  };
}
