import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const stripe = { STRIPE_SECRET_KEY: 'sk_test_abc', STRIPE_WEBHOOK_SECRET: 'whsec_abc' };

const dev = {
  ...stripe,
  NODE_ENV: 'development',
  ALLOWED_ORIGINS: 'http://localhost:3000',
  CONTACT_TO: 'inbox@example.com',
  MAIL_FROM: 'AWANI <hello@example.com>',
};

const prod = {
  ...stripe,
  NODE_ENV: 'production',
  ALLOWED_ORIGINS: 'https://awani.earth',
  CONTACT_TO: 'inbox@example.com',
  MAIL_FROM: 'AWANI <hello@example.com>',
  MAIL_MODE: 'smtp',
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '465',
  SMTP_USER: 'user',
  SMTP_PASS: 'secret',
};

function problems(env: Record<string, string>) {
  const r = loadConfig(env);
  return r.ok ? [] : r.problems;
}

describe('settings', () => {
  it('accepts a local setup that prints emails', () => {
    const r = loadConfig(dev);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.config.mailMode).toBe('console');
      expect(r.config.port).toBe(8790);
      expect(r.config.smtp).toBeNull();
    }
  });

  it('accepts a complete production setup', () => {
    const r = loadConfig(prod);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config.smtp).toMatchObject({ secure: true, port: 465 });
  });

  it('lists every missing setting at once', () => {
    const p = problems({});
    expect(p.join('\n')).toMatch(/ALLOWED_ORIGINS/);
    expect(p.join('\n')).toMatch(/CONTACT_TO/);
    expect(p.join('\n')).toMatch(/MAIL_FROM/);
  });

  it('refuses print-only email in production', () => {
    expect(problems({ ...prod, MAIL_MODE: 'console' }).join()).toMatch(/Production must use MAIL_MODE=smtp/);
  });

  it('refuses plain http sites in production', () => {
    expect(problems({ ...prod, ALLOWED_ORIGINS: 'http://awani.earth' }).join()).toMatch(/https/);
  });

  it('refuses origins with a path or trailing slash', () => {
    expect(problems({ ...dev, ALLOWED_ORIGINS: 'http://localhost:3000/' }).join()).toMatch(/no path or trailing slash/);
  });

  it('needs every SMTP setting when sending for real', () => {
    const p = problems({ ...prod, SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }).join('\n');
    expect(p).toMatch(/SMTP_HOST/);
    expect(p).toMatch(/SMTP_USER/);
    expect(p).toMatch(/SMTP_PASS/);
  });

  it('only allows encrypted SMTP ports', () => {
    expect(problems({ ...prod, SMTP_PORT: '25' }).join()).toMatch(/465 or 587/);
    const r = loadConfig({ ...prod, SMTP_PORT: '587' });
    expect(r.ok && r.config.smtp?.secure).toBe(false);
  });

  it('checks the addresses', () => {
    expect(problems({ ...dev, CONTACT_TO: 'not-an-email' }).join()).toMatch(/CONTACT_TO/);
    expect(problems({ ...dev, MAIL_FROM: 'AWANI' }).join()).toMatch(/MAIL_FROM/);
  });

  it('needs Stripe settings and never fakes a checkout', () => {
    const p = problems({ ...dev, STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' }).join('\n');
    expect(p).toMatch(/STRIPE_SECRET_KEY is required/);
    expect(p).toMatch(/STRIPE_WEBHOOK_SECRET is required/);
  });

  it('refuses publishable keys and odd values', () => {
    expect(problems({ ...dev, STRIPE_SECRET_KEY: 'pk_test_abc' }).join()).toMatch(/publishable key/);
    expect(problems({ ...dev, STRIPE_WEBHOOK_SECRET: 'abc' }).join()).toMatch(/whsec_/);
  });

  it('only runs live keys in production', () => {
    expect(problems({ ...dev, STRIPE_SECRET_KEY: 'sk_live_abc' }).join()).toMatch(/Live Stripe keys only run with NODE_ENV=production/);
    const r = loadConfig({ ...prod, STRIPE_SECRET_KEY: 'sk_live_abc' });
    expect(r.ok && r.config.stripe.mode).toBe('live');
  });

  it('knows test mode from the key', () => {
    const r = loadConfig(dev);
    expect(r.ok && r.config.stripe.mode).toBe('test');
  });

  it('sends order alerts to the contact inbox unless told otherwise', () => {
    const a = loadConfig(dev);
    expect(a.ok && a.config.ordersTo).toBe('inbox@example.com');
    const b = loadConfig({ ...dev, ORDERS_TO: 'orders@example.com' });
    expect(b.ok && b.config.ordersTo).toBe('orders@example.com');
  });

  it('uses the first allowed site as the site address, and needs https in production', () => {
    const a = loadConfig(dev);
    expect(a.ok && a.config.siteUrl).toBe('http://localhost:3000');
    expect(problems({ ...prod, SITE_URL: 'http://awani.earth' }).join()).toMatch(/SITE_URL must use https/);
  });
});
