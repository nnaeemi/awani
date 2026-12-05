import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import type { MailMessage, Mailer } from '../src/mailer.js';

const SITE = 'http://localhost:3000';
const good = { name: 'Ana Quispe', email: 'ana@example.com', message: 'Hello, is the kimono lined?' };

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

function config(overrides: Record<string, string> = {}): Config {
  const r = loadConfig({
    NODE_ENV: 'test',
    ALLOWED_ORIGINS: SITE,
    CONTACT_TO: 'inbox@example.com',
    MAIL_FROM: 'AWANI <hello@example.com>',
    ...overrides,
  });
  if (!r.ok) throw new Error(r.problems.join('\n'));
  return r.config;
}

async function start(opts: { mailer?: Mailer; max?: number; cfg?: Config } = {}) {
  const sent: MailMessage[] = [];
  const events: string[] = [];
  const mailer: Mailer = opts.mailer ?? { send: async (m) => void sent.push(m) };
  const app = createApp({
    config: opts.cfg ?? config(),
    mailer,
    log: (e) => void events.push(e),
    contactLimit: { max: opts.max ?? 100, windowMs: 60_000 },
  });
  const server = app.listen(0);
  servers.push(server);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: SITE, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { base, post, sent, events };
}

describe('server', () => {
  it('answers the health check', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('sends security headers and hides the framework', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/health`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });

  it('adds HSTS in production', async () => {
    const cfg = config({ NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://awani.earth', MAIL_MODE: 'smtp', SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p' });
    const { base } = await start({ cfg });
    const res = await fetch(`${base}/health`);
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
  });

  it('sends a contact message to the inbox', async () => {
    const { post, sent, events } = await start();
    const res = await post(good);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'inbox@example.com', replyTo: 'ana@example.com' });
    expect(events).toEqual(['contact_sent']);
  });

  it('answers the browser preflight for allowed sites only', async () => {
    const { base } = await start();
    const ok = await fetch(`${base}/contact`, { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST' } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(SITE);
    const bad = await fetch(`${base}/contact`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
    expect(bad.status).toBe(403);
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('refuses other sites and sends nothing', async () => {
    const { post, sent } = await start();
    const res = await post(good, { Origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('returns field errors for bad input', async () => {
    const { post, sent } = await start();
    const res = await post({ name: '', email: 'x', message: '' });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('invalid');
    expect(Object.keys(body.fields).sort()).toEqual(['email', 'message', 'name']);
    expect(sent).toHaveLength(0);
  });

  it('quietly drops spam bots', async () => {
    const { post, sent, events } = await start();
    const res = await post({ ...good, website: 'spam' });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(events).toEqual(['contact_spam_dropped']);
  });

  it('refuses oversized requests', async () => {
    const { post, sent } = await start();
    const res = await post({ ...good, message: 'x'.repeat(20_000) });
    expect(res.status).toBe(413);
    expect(sent).toHaveLength(0);
  });

  it('refuses broken JSON and other content types', async () => {
    const { post } = await start();
    expect((await post('{not json')).status).toBe(400);
    expect((await post('name=a', { 'Content-Type': 'application/x-www-form-urlencoded' })).status).toBe(415);
  });

  it('limits messages per visitor', async () => {
    const { post, sent } = await start({ max: 5 });
    for (let i = 0; i < 5; i++) expect((await post(good)).status).toBe(200);
    const sixth = await post(good);
    expect(sixth.status).toBe(429);
    expect(sent).toHaveLength(5);
  });

  it('reports a failed send instead of pretending it worked', async () => {
    const failing: Mailer = { send: async () => { throw new Error('connection refused'); } };
    const { post, events } = await start({ mailer: failing });
    const res = await post(good);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'send_failed' });
    expect(events).toEqual(['contact_send_failed']);
  });

  it('answers unknown paths with 404', async () => {
    const { base } = await start();
    expect((await fetch(`${base}/nope`)).status).toBe(404);
  });
});
